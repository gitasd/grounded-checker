import { Card } from "../kit/Card";
import type { Problem } from "../types";

export const WARNING_ID = "input-warning";

const FIELD_LABEL: Record<Problem["field"], string> = {
  reference: "Context",
  answer: "AI answer",
};

/** Shown when Verify answer is pressed on text the checker cannot accept. */
export function Warning({ problems }: { problems: Problem[] }) {
  return (
    <Card pad="small" gap={6} className="warning" id={WARNING_ID} role="alert">
      <p className="warning-title">The text is not in the expected format</p>
      <ul className="warning-list">
        {problems.map((problem) => (
          <li key={problem.field + problem.message}>
            <strong>{FIELD_LABEL[problem.field]}</strong> {problem.message}
          </li>
        ))}
      </ul>
    </Card>
  );
}
