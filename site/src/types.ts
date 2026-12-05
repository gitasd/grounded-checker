export type Verdict = "supported" | "partial" | "contradicted" | "unsupported";
export type Reason = "matched" | "unverified_detail" | "number_mismatch" | "negation_mismatch" | "no_evidence";
export type Overall = "grounded" | "partially_grounded" | "not_grounded" | "off_topic";

export interface Claim {
  text: string;
  verdict: Verdict;
  reason: Reason;
  coverage: number;
  evidence: string | null;
}

/** One item of `find_problems()` in checker/core.py. */
export interface Problem {
  field: "reference" | "answer";
  message: string;
}

/** The shape produced by `Result.to_dict()` in checker/core.py. */
export interface CheckResult {
  claims: Claim[];
  overall: Overall;
  omissions: string[];
}

/** One entry of cases/cases.json. */
export interface Sample {
  name: string;
  title: string;
  summary: string;
  answer: string;
  expected: { claims: Verdict[]; overall: Overall };
}
