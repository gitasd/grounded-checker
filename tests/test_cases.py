import unittest

from checker.__main__ import load_cases
from checker.core import check, split_sentences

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
    def test_empty_inputs_are_rejected(self):
        with self.assertRaises(ValueError):
            check("", "An answer.")
        with self.assertRaises(ValueError):
            check("A reference.", "   ")


class KnownMisses(unittest.TestCase):
    @unittest.expectedFailure
    def test_synonym_is_not_recognised(self):
        # True under the policy, but "money back" is not recognised as "refund".
        claim = run("Customers receive their money back within 5 to 7 business days.").claims[0]
        self.assertEqual(claim.verdict, "supported")


if __name__ == "__main__":
    unittest.main()
