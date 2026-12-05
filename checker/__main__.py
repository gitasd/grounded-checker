"""Command line interface.

    python -m checker                                   run the bundled cases
    python -m checker --reference FILE --answer FILE    check your own text
    add --json for machine-readable output
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import List

from .core import Result, check

ROOT = Path(__file__).resolve().parent.parent
CASES_DIR = ROOT / "cases"


def load_cases() -> tuple:
    """Return (reference text, list of case dicts) from the bundled cases folder."""
    reference = (CASES_DIR / "policy.txt").read_text(encoding="utf-8-sig")
    cases = json.loads((CASES_DIR / "cases.json").read_text(encoding="utf-8-sig"))
    return reference, cases


def matches_expected(case: dict, result: Result) -> bool:
    expected = case["expected"]
    return [c.verdict for c in result.claims] == expected["claims"] and result.overall == expected["overall"]


def format_result(result: Result) -> str:
    lines = [f"overall: {result.overall}"]
    for number, claim in enumerate(result.claims, start=1):
        lines.append(f"{number}. {claim.verdict} ({claim.reason}, coverage {claim.coverage:.2f})")
        lines.append(f"   claim:    {claim.text}")
        lines.append(f"   evidence: {claim.evidence or '-'}")
    if result.omissions:
        lines.append("not covered by the answer (advisory):")
        lines.extend(f"   - {text}" for text in result.omissions)
    return "\n".join(lines)


def run_cases(as_json: bool) -> int:
    reference, cases = load_cases()
    outcomes = []
    for case in cases:
        result = check(reference, case["answer"])
        outcomes.append((case, result, matches_expected(case, result)))

    if as_json:
        payload = [
            {"name": case["name"], "matches_expected": ok, "result": result.to_dict()}
            for case, result, ok in outcomes
        ]
        print(json.dumps(payload, indent=2))
    else:
        for case, result, ok in outcomes:
            print(f"case: {case['name']} [{'as expected' if ok else 'DIFFERS FROM EXPECTED'}]")
            print(f"answer: {case['answer']}")
            print(format_result(result))
            print()
    return 0 if all(ok for _, _, ok in outcomes) else 1


def run_single(reference_path: str, answer_path: str, as_json: bool) -> int:
    try:
        reference = Path(reference_path).read_text(encoding="utf-8-sig")
        answer = Path(answer_path).read_text(encoding="utf-8-sig")
        result = check(reference, answer)
    except (OSError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result.to_dict(), indent=2) if as_json else format_result(result))
    return 0


def main(argv: List[str] = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(prog="checker", description="Check which claims in an answer a reference text supports.")
    parser.add_argument("--reference", help="path to the reference text file")
    parser.add_argument("--answer", help="path to the answer text file")
    parser.add_argument("--json", action="store_true", help="print JSON instead of text")
    args = parser.parse_args(argv)

    if bool(args.reference) != bool(args.answer):
        parser.error("--reference and --answer must be given together")
    if args.reference:
        return run_single(args.reference, args.answer, args.json)
    return run_cases(args.json)


if __name__ == "__main__":
    sys.exit(main())
