# Grounding checker

A small, deterministic checker that compares an answer against a reference document and reports, claim by claim, whether the document supports it. It uses only the Python standard library and makes no network calls.

Requires Python 3.9 or later. It has been run on Python 3.13 only.

## Usage

Run the bundled cases:

    python -m checker

Check your own text:

    python -m checker --reference reference.txt --answer answer.txt

Add `--json` for machine-readable output. Run the tests:

    python -m unittest

Exit codes: `0` on success (verdicts are results, not errors), `2` for bad input such as a missing file or text outside the accepted format (see below). When running the bundled cases, the exit code is `1` if any case differs from its expected verdicts.

From code:

    from checker.core import check
    result = check(reference_text, answer_text)
    for claim in result.claims:
        print(claim.verdict, claim.reason, claim.text)

## Browser page

`site/` holds a small React and TypeScript page (built with Vite) that runs the same `checker/core.py` in the browser through [Pyodide](https://pyodide.org) (Python compiled to WebAssembly). The checker source and the sample cases are bundled into the page at build time, so the browser runs exactly the code the command line runs. All text stays in the browser; the page only downloads Pyodide from a CDN. The first load takes a few seconds.

The page offers the bundled cases as selectable samples. Choosing one fills the context and the answer boxes, and **Verify answer** runs the check. The "Your own text" option clears both boxes for custom input, and `Ctrl+Enter` also runs the check. Each claim is shown with its verdict, the reason, the word overlap and the closest sentence in the context. For a sample, the page also states whether the result matches the expected one. A sample can be opened directly with `#sample=contradicts`.

The built page is committed in `docs/`, which is what GitHub Pages serves. To view it locally:

    python -m http.server 8000 --directory docs

then open `http://localhost:8000/`. To work on it (Node 20.19 or later):

    cd site
    npm install
    npm run dev       # live preview
    npm run build     # type-checks, then rebuilds docs/

The page uses the design tokens and the `Badge`, `Card` and `Meter` components of the Stageshow kit (MIT licence, copied to `site/src/kit/`), restyled in light blue and white. The Poppins typeface is bundled in `site/src/fonts/` under the SIL Open Font License, so no font is requested from a third party. See `docs/NOTICES.txt`.

## Accepted text

Both the reference and the answer must be plain English prose. The checker refuses anything else and says why: `check()` raises `ValueError` naming each problem, the command line exits with code 2, and the browser page shows a warning when **Verify answer** is pressed and marks the box concerned. `find_problems(reference, answer)` returns the same list without raising.

- Not empty.
- At least one sentence of three or more words, and mostly letters rather than numbers or symbols.
- Mainly English (at least 80% of letters are a to z), because the word matching only understands English.
- No HTML or markup tags and no control characters.
- At most 20,000 characters for the reference and 5,000 for the answer.

## Verdicts

| Verdict | Meaning |
|---|---|
| `supported` | A reference sentence covers the claim, and every number in it is confirmed. |
| `partial` | Part of the claim is covered, or a detail such as a number cannot be verified. |
| `contradicted` | A closely matching sentence disagrees: a different number in the same unit, or opposite polarity. |
| `unsupported` | No reference sentence covers the claim. |

Each claim also carries a reason (`matched`, `unverified_detail`, `number_mismatch`, `negation_mismatch`, `no_evidence`), its coverage score and the evidence sentence used.

The answer as a whole is summarised as `grounded`, `partially_grounded`, `not_grounded` or `off_topic`. `off_topic` means no claim shares meaningful vocabulary with the reference.

The result also lists reference sentences that contain a number or an obligation (must, required, only, non-) that no claim covered. This list is advisory: the checker does not see the customer's question, so it cannot tell which omissions matter.

## Method

1. The reference and the answer are split into sentences at sentence ends, semicolons and line breaks. Each sentence of the answer is one claim.
2. Each sentence is reduced to content words: lowercased, stopwords and numbers removed, and a simple suffix stripper applied.
3. Numbers are read as `(low, high, unit)` for a closed list of units (minute, hour, day, week, month, year, percent). A range such as `5 to 7 business days` is an interval. Negation is detected from `not`, `no`, `never`, `cannot`, `n't` and a hyphenated `non-` prefix.
4. For each claim, the reference sentence with the highest coverage (the share of the claim's content words found in that sentence) is chosen as evidence.
5. Verdicts, in order:
   - `contradicted`: coverage of at least 0.5 and a number mismatch or opposite negation.
   - `supported`: coverage of at least 0.7 and no unconfirmed number.
   - `partial`: coverage of at least 0.4.
   - `unsupported`: anything lower.

The thresholds were set by hand against the cases in `cases/`. Those cases are a regression check, not an independent measure of accuracy.

## Cases

`cases/policy.txt` is a five-sentence returns policy. `cases/cases.json` holds five answers with their expected verdicts: supported, unsupported, in between, contradicts and off topic. `tests/test_cases.py` runs them, together with unit tests for number ranges, negation, omissions, sentence splitting and input validation.

## Known limitations

- **Paraphrase and synonyms.** Matching is lexical. "Customers receive their money back within 5 to 7 business days" is true under the policy but is judged `unsupported`, because "money back" is not recognised as "refund". This is recorded as an expected failure in the tests.
- **Compound sentences.** A sentence is one claim. A sentence that mixes a supported fact with an invented one can only be graded `partial`.
- **Evidence from one sentence.** A claim that needs two reference sentences is scored against the better one only and may fall to `partial`.
- **Quantifiers and bounds.** Words such as all, only, some, at least, up to and within are not interpreted, so "Return shipping is free for all items" is judged `supported` although the policy grants free return shipping only for defective items. Number comparison is equality or range membership only.
- **Negation.** Only simple, sentence-level polarity is tracked. Scope and double negatives are not handled.
- **Numbers.** Number words ("thirty") and units outside the closed list are not parsed.
- **Coreference.** Pronouns are not resolved.
- **Stemming.** The suffix stripper is crude: "shipping" and "ship" do not match, and "issued" and "issue" do not match.
- **Calibration.** The thresholds were tuned on five cases and have not been checked against real data.
