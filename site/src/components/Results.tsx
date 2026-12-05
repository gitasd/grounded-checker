import { Badge } from "../kit/Badge";
import { Card } from "../kit/Card";
import { Meter } from "../kit/Meter";
import type { CheckResult, Claim, Overall, Reason, Sample, Verdict } from "../types";

type Tone = "neutral" | "accent" | "success" | "danger" | "warning";

const VERDICT_LABEL: Record<Verdict, string> = {
  supported: "Supported",
  partial: "Partial",
  contradicted: "Contradicted",
  unsupported: "Unsupported",
};

const VERDICT_TONE: Record<Verdict, Exclude<Tone, "neutral" | "accent">> = {
  supported: "success",
  partial: "warning",
  contradicted: "danger",
  unsupported: "danger",
};

const OVERALL_LABEL: Record<Overall, string> = {
  grounded: "Grounded",
  partially_grounded: "Partially grounded",
  not_grounded: "Not grounded",
  off_topic: "Off topic",
};

const OVERALL_TONE: Record<Overall, Tone> = {
  grounded: "success",
  partially_grounded: "warning",
  not_grounded: "danger",
  off_topic: "neutral",
};

const REASON_TEXT: Record<Reason, string> = {
  matched: "Key words and numbers are all found in the context.",
  unverified_detail: "Part of the claim, or a detail in it, has no support in the context.",
  number_mismatch: "A number differs from the one in the context.",
  negation_mismatch: "The context says the opposite.",
  no_evidence: "Nothing related was found in the context.",
};

function countText(claims: Claim[]): string {
  const counts = new Map<Verdict, number>();
  claims.forEach((claim) => counts.set(claim.verdict, (counts.get(claim.verdict) ?? 0) + 1));
  const parts = (Object.keys(VERDICT_LABEL) as Verdict[])
    .filter((verdict) => counts.has(verdict))
    .map((verdict) => `${counts.get(verdict)} ${VERDICT_LABEL[verdict].toLowerCase()}`);
  return `${claims.length} ${claims.length === 1 ? "claim" : "claims"}: ${parts.join(", ")}`;
}

function matchesExpected(sample: Sample, result: CheckResult): boolean {
  const verdicts = result.claims.map((claim) => claim.verdict);
  return (
    result.overall === sample.expected.overall &&
    verdicts.length === sample.expected.claims.length &&
    verdicts.every((verdict, index) => verdict === sample.expected.claims[index])
  );
}

function ClaimCard({ claim }: { claim: Claim }) {
  const tone = VERDICT_TONE[claim.verdict];
  return (
    <Card pad="small" gap={10} className="claim">
      <div className="claim-head">
        <Badge tone={tone} className={claim.verdict === "contradicted" ? "badge-solid" : undefined}>
          {VERDICT_LABEL[claim.verdict]}
        </Badge>
        <span className="overlap">
          <span className="overlap-bar" aria-hidden="true">
            <Meter value={claim.coverage} tone={tone} />
          </span>
          <span className="overlap-text">{Math.round(claim.coverage * 100)}% word overlap</span>
        </span>
      </div>
      <p className="claim-text">{claim.text}</p>
      <p className="claim-reason">{REASON_TEXT[claim.reason]}</p>
      <blockquote className="evidence">
        <span className="evidence-label">Closest sentence in the context</span>
        {claim.evidence ?? "None"}
      </blockquote>
    </Card>
  );
}

interface Props {
  result: CheckResult;
  sample: Sample | null;
}

export function Results({ result, sample }: Props) {
  const same = sample ? matchesExpected(sample, result) : null;
  return (
    <Card pad="large" gap={16} className="results" role="region" aria-label="Results">
      <div className="summary">
        <Badge tone={OVERALL_TONE[result.overall]} className="overall-badge">
          {OVERALL_LABEL[result.overall]}
        </Badge>
        <p className="summary-text">{countText(result.claims)}</p>
      </div>
      {same !== null && (
        <p className={same ? "expectation" : "expectation differs"}>
          {same ? "This matches the expected result for the sample." : "This differs from the expected result for the sample."}
        </p>
      )}
      <ol className="claims">
        {result.claims.map((claim, index) => (
          <li key={index}>
            <ClaimCard claim={claim} />
          </li>
        ))}
      </ol>
      {result.omissions.length > 0 && (
        <Card tone="sunken" pad="small" gap={6} className="omissions">
          <h3 className="omissions-title">Not covered by the answer</h3>
          <p className="omissions-note">
            Advisory only. The checker does not see the customer's question, so it cannot tell which of these matter.
          </p>
          <ul className="omissions-list">
            {result.omissions.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </Card>
      )}
    </Card>
  );
}
