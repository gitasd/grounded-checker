import unittest

from checker.__main__ import load_cases
from checker.core import check, find_problems, split_sentences

REFERENCE, CASES = load_cases()
CASES_BY_NAME = {case["name"]: case for case in CASES}


def run(answer: str):
    return check(REFERENCE, answer)


class BundledCases(unittest.TestCase):
    def assert_case(self, name: str) -> None:
        case = CASES_BY_NAME[name]
        result = run(case["answer"])
        self.assertEqual([c.verdict for c in result.claims], case["expected"]["claims"])
        self.assertEqual(result.overall, case["expected"]["overall"])

    def test_supported(self):
        self.assert_case("supported")

    def test_unsupported(self):
        self.assert_case("unsupported")

    def test_in_between(self):
        self.assert_case("in_between")

    def test_contradicts(self):
        self.assert_case("contradicts")
        self.assertEqual(run(CASES_BY_NAME["contradicts"]["answer"]).claims[0].reason, "number_mismatch")

    def test_off_topic(self):
        self.assert_case("off_topic")


class Facts(unittest.TestCase):
    def test_negation_flip_is_a_contradiction(self):
        claim = run("Opened software is refundable.").claims[0]
        self.assertEqual((claim.verdict, claim.reason), ("contradicted", "negation_mismatch"))

    def test_matching_negation_is_supported(self):
        self.assertEqual(run("Opened software is non-refundable.").claims[0].verdict, "supported")

    def test_value_inside_a_range_is_supported(self):
        self.assertEqual(run("Refunds are issued within 6 business days.").claims[0].verdict, "supported")

    def test_value_outside_a_range_is_a_mismatch(self):
        claim = run("Refunds are issued within 10 business days.").claims[0]
        self.assertEqual((claim.verdict, claim.reason), ("contradicted", "number_mismatch"))

    def test_unit_that_differs_is_not_a_contradiction(self):
        claim = run("Refunds are issued to the original payment method within 24 hours.").claims[0]
        self.assertEqual(claim.verdict, "partial")

    def test_uncovered_facts_are_listed(self):
        result = run(CASES_BY_NAME["supported"]["answer"])
        self.assertTrue(any("5 to 7 business days" in text for text in result.omissions))
        self.assertFalse(any("30 days" in text for text in result.omissions))


class Splitting(unittest.TestCase):
    def test_decimals_and_abbreviations_do_not_split(self):
        self.assertEqual(len(split_sentences("Our stores open at 9 a.m. on weekdays.")), 1)
        self.assertEqual(len(split_sentences("The fee is 5.5 dollars.")), 1)

    def test_sentences_semicolons_and_lines_split(self):
        self.assertEqual(len(split_sentences("One thing. Another thing; a third\nand a fourth.")), 4)


class Validation(unittest.TestCase):
    GOOD = "Returns are accepted within 30 days."

    def problems(self, reference: str = REFERENCE, answer: str = GOOD):
        return [(p["field"], p["message"]) for p in find_problems(reference, answer)]

    def test_plain_english_prose_is_accepted(self):
        self.assertEqual(self.problems(), [])
        self.assertEqual(self.problems(answer="The fee is 5 dollars when a < b and c > d."), [])

    def test_empty_inputs_are_rejected(self):
        self.assertEqual([field for field, _ in self.problems(reference="", answer="   ")], ["reference", "answer"])
        with self.assertRaises(ValueError):
            check("", self.GOOD)
        with self.assertRaises(ValueError):
            check(REFERENCE, "   ")

    def test_markup_is_rejected(self):
        found = self.problems(answer="<script>alert(1)</script> " + self.GOOD)
        self.assertEqual([field for field, _ in found], ["answer"])
        self.assertIn("markup", found[0][1])

    def test_control_characters_are_rejected(self):
        self.assertIn("control", self.problems(reference=REFERENCE + "\x00")[0][1])

    def test_non_english_text_is_rejected(self):
        found = self.problems(answer="यह एक परीक्षण वाक्य है और यह काफी लंबा है")
        self.assertIn("English", found[0][1])

    def test_text_without_a_sentence_is_rejected(self):
        self.assertIn("full sentence", self.problems(answer="Yes.")[0][1])
        self.assertIn("full sentence", self.problems(answer="1234 5678 9012")[0][1])

    def test_mostly_symbols_is_rejected(self):
        self.assertIn("numbers or symbols", self.problems(answer="a b c 12345678901234567890 98765432109876543210")[0][1])

    def test_over_long_text_is_rejected(self):
        found = self.problems(answer="word " * 1200)
        self.assertEqual([field for field, _ in found], ["answer"])
        self.assertIn("too long", found[0][1])

    def test_check_names_every_problem(self):
        with self.assertRaises(ValueError) as caught:
            check("", "<b>bold</b> claim here")
        self.assertIn("reference is empty", str(caught.exception))
        self.assertIn("answer contains HTML", str(caught.exception))


class KnownMisses(unittest.TestCase):
    @unittest.expectedFailure
    def test_synonym_is_not_recognised(self):
        # True under the policy, but "money back" is not recognised as "refund".
        claim = run("Customers receive their money back within 5 to 7 business days.").claims[0]
        self.assertEqual(claim.verdict, "supported")


if __name__ == "__main__":
    unittest.main()
