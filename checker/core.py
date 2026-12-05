"""Claim-level grounding check of an answer against a reference text.

The answer is split into claims. Each claim is matched to the reference
sentence that shares the most content words with it, and then judged on that
evidence: supported, partial, contradicted or unsupported. The module performs
no file or console I/O, so it can also run unchanged inside a browser runtime.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass
from typing import List, Optional, Tuple

SUPPORTED_MIN = 0.7  # coverage at or above this can count as supported
CONTRADICTION_MIN = 0.5  # coverage needed before a mismatch is a contradiction
PARTIAL_MIN = 0.4  # coverage below this is unsupported
OFF_TOPIC_MAX = 0.15  # every claim below this means the answer is off topic

MAX_CHARS = {"reference": 20000, "answer": 5000}  # longest accepted text, in characters
MIN_WORDS = 3  # shortest accepted text: one short sentence
MIN_ENGLISH_SHARE = 0.8  # share of letters that must be plain a-z
MIN_LETTER_SHARE = 0.5  # share of non-space characters that must be letters

STOPWORDS = frozenset(
    "a an the is are was were be been to of in on at for with within and or by "
    "as if it its this that may can will our we you your their has have from any".split()
)
NEGATORS = frozenset({"not", "no", "never", "cannot"})
OBLIGATION_WORDS = ("must", "required", "only")
UNITS = frozenset({"minute", "hour", "day", "week", "month", "year", "percent"})

_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'])|;|\n+")
_NON_PREFIX = re.compile(r"\bnon-(?=[a-z])")
_CONTRACTION = re.compile(r"\b[a-z]+n't\b")
_WORD = re.compile(r"[a-z]+")
_PLAIN_WORD = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?")
_MARKUP = re.compile(r"</?[A-Za-z][^<>]*>")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_NUMBER = re.compile(
    r"(\d+(?:\.\d+)?)"  # first number
    r"(?:\s*(?:-|to)\s*(\d+(?:\.\d+)?))?"  # optional range end
    r"(?:\s*-\s*|\s+)?"  # separator before the unit
    r"(?:business\s+)?"  # "5 business days" counts as days
    r"([a-z]+|%)?"  # optional unit word
)

Number = Tuple[float, float, Optional[str]]  # low, high, unit


@dataclass
class ClaimVerdict:
    text: str
    verdict: str  # supported | partial | contradicted | unsupported
    reason: str  # matched | unverified_detail | number_mismatch | negation_mismatch | no_evidence
    coverage: float
    evidence: Optional[str]


@dataclass
class Result:
    claims: List[ClaimVerdict]
    overall: str  # grounded | partially_grounded | not_grounded | off_topic
    omissions: List[str]

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class _Sentence:
    text: str
    tokens: frozenset
    numbers: List[Number]
    negated: bool
    key_fact: bool  # carries a number or an obligation: worth flagging if never covered


def split_sentences(text: str) -> List[str]:
    """Split on sentence ends before a capital or digit, on semicolons and on newlines."""
    return [part.strip() for part in _SPLIT.split(text) if part and part.strip()]


def _stem(word: str) -> str:
    """Strip a common suffix, keeping at least three characters."""
    if word.endswith("es") and len(word) - 2 >= 3 and word[:-2].endswith(("s", "x", "z", "ch", "sh")):
        return word[:-2]
    for suffix in ("ing", "ed", "ly"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            return word[: -len(suffix)]
    if word.endswith("s") and not word.endswith("ss") and len(word) - 1 >= 3:
        return word[:-1]
    return word


def _extract_numbers(text: str) -> List[Number]:
    numbers: List[Number] = []
    for match in _NUMBER.finditer(text):
        low = float(match.group(1))
        high = float(match.group(2)) if match.group(2) else low
        word = match.group(3)
        unit = None
        if word == "%":
            unit = "percent"
        elif word and _stem(word) in UNITS:
            unit = _stem(word)
        numbers.append((min(low, high), max(low, high), unit))
    return numbers


def _analyse(text: str) -> _Sentence:
    lowered = text.lower().replace("’", "'")
    negated = bool(_NON_PREFIX.search(lowered)) or bool(_CONTRACTION.search(lowered))
    lowered = _CONTRACTION.sub(" ", _NON_PREFIX.sub("", lowered))
    words = _WORD.findall(lowered)
    negated = negated or any(word in NEGATORS for word in words)
    tokens = frozenset(
        _stem(word)
        for word in words
        if len(word) > 1 and word not in STOPWORDS and word not in NEGATORS
    )
    numbers = _extract_numbers(lowered)
    obligation = any(word in OBLIGATION_WORDS for word in words) or "non-" in text.lower()
    return _Sentence(text, tokens, numbers, negated, bool(numbers) or obligation)


def _coverage(claim: _Sentence, evidence: _Sentence) -> float:
    if not claim.tokens:
        return 0.0
    return len(claim.tokens & evidence.tokens) / len(claim.tokens)


def _units_agree(left: Optional[str], right: Optional[str]) -> bool:
    return left is None or right is None or left == right


def _number_status(claim: _Sentence, evidence: _Sentence) -> Tuple[bool, bool]:
    """Return (mismatch, unverifiable) for the numbers in a claim."""
    mismatch = unverifiable = False
    for low, high, unit in claim.numbers:
        confirmed = any(
            _units_agree(unit, e_unit) and e_low <= low and high <= e_high
            for e_low, e_high, e_unit in evidence.numbers
        )
        if confirmed:
            continue
        if unit is not None and any(e_unit == unit for _, _, e_unit in evidence.numbers):
            mismatch = True
        else:
            unverifiable = True
    return mismatch, unverifiable


def _judge(claim: _Sentence, evidence: _Sentence, coverage: float) -> Tuple[str, str]:
    mismatch, unverifiable = _number_status(claim, evidence)
    if coverage >= CONTRADICTION_MIN:
        if mismatch:
            return "contradicted", "number_mismatch"
        if claim.negated != evidence.negated:
            return "contradicted", "negation_mismatch"
    if coverage >= SUPPORTED_MIN and not (mismatch or unverifiable):
        return "supported", "matched"
    if coverage >= PARTIAL_MIN:
        return "partial", "unverified_detail"
    return "unsupported", "no_evidence"


def _overall(verdicts: List[str], coverages: List[float]) -> str:
    if all(value < OFF_TOPIC_MAX for value in coverages):
        return "off_topic"
    if all(verdict == "supported" for verdict in verdicts):
        return "grounded"
    if not any(verdict in ("supported", "partial") for verdict in verdicts):
        return "not_grounded"
    return "partially_grounded"


def _text_problems(text: str, limit: int) -> List[str]:
    """Describe why one text is not plain English prose; empty when it is acceptable."""
    if not text.strip():
        return ["is empty. Enter some text."]
    problems: List[str] = []
    if len(text) > limit:
        problems.append(f"is too long ({len(text)} characters; the limit is {limit}).")
    if _CONTROL.search(text):
        problems.append("contains control characters. Paste plain text only.")
    if _MARKUP.search(text):
        problems.append("contains HTML or markup tags. Paste plain text only.")

    letters = [char for char in text if char.isalpha()]
    non_space = sum(1 for char in text if not char.isspace())
    plain = sum(1 for char in letters if char.isascii())
    if letters and plain / len(letters) < MIN_ENGLISH_SHARE:
        problems.append("is not mainly English. The checker only understands English text.")
    elif len(_PLAIN_WORD.findall(text)) < MIN_WORDS:
        problems.append(f"needs at least one full sentence of {MIN_WORDS} or more words.")
    elif len(letters) / non_space < MIN_LETTER_SHARE:
        problems.append("is mostly numbers or symbols. Enter sentences.")
    return problems


def find_problems(reference: str, answer: str) -> List[dict]:
    """List every way the two texts fall outside the accepted format.

    Each item is {"field": "reference" or "answer", "message": str}. The list is
    empty when both texts are acceptable.
    """
    found = []
    for field, text in (("reference", reference), ("answer", answer)):
        for message in _text_problems(text, MAX_CHARS[field]):
            found.append({"field": field, "message": message})
    return found


def check(reference: str, answer: str) -> Result:
    """Judge every claim in `answer` against `reference`.

    Raises ValueError, naming each problem, when either text is not plain
    English prose (see `find_problems`).
    """
    problems = find_problems(reference, answer)
    if problems:
        raise ValueError("; ".join(f"{p['field']} {p['message']}" for p in problems))

    reference_sentences = [_analyse(text) for text in split_sentences(reference)]
    claims = [_analyse(text) for text in split_sentences(answer)]

    verdicts: List[ClaimVerdict] = []
    best_scores: List[float] = []
    covered = set()
    for claim in claims:
        scores = [_coverage(claim, sentence) for sentence in reference_sentences]
        best = max(range(len(scores)), key=lambda index: (scores[index], -index))
        evidence = reference_sentences[best]
        verdict, reason = _judge(claim, evidence, scores[best])
        best_scores.append(scores[best])
        if scores[best] >= PARTIAL_MIN:
            covered.add(best)
        verdicts.append(
            ClaimVerdict(
                text=claim.text,
                verdict=verdict,
                reason=reason,
                coverage=round(scores[best], 2),
                evidence=evidence.text if scores[best] > 0 else None,
            )
        )

    omissions = [
        sentence.text
        for index, sentence in enumerate(reference_sentences)
        if sentence.key_fact and index not in covered
    ]
    overall = _overall([v.verdict for v in verdicts], best_scores)
    return Result(claims=verdicts, overall=overall, omissions=omissions)
