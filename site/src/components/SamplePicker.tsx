import { Card } from "../kit/Card";
import type { Sample } from "../types";

export const BLANK = "blank";

interface Props {
  samples: Sample[];
  selected: string | null;
  onSelect: (key: string) => void;
}

/** A radio group of cards: native keyboard behaviour, kit surfaces. */
export function SamplePicker({ samples, selected, onSelect }: Props) {
  const option = (key: string, title: string, summary: string, tone?: "sunken") => (
    <label className="sample" key={key}>
      <input
        className="sample-input"
        type="radio"
        name="sample"
        value={key}
        checked={selected === key}
        onChange={() => onSelect(key)}
      />
      <Card pad="small" gap={4} tone={tone}>
        <span className="sample-title">{title}</span>
        <span className="sample-summary">{summary}</span>
      </Card>
    </label>
  );

  return (
    <fieldset className="samples">
      <legend className="section-title">Start from a sample</legend>
      <div className="sample-grid">
        {samples.map((sample) => option(sample.name, sample.title, sample.summary))}
        {option(BLANK, "Your own text", "Clear both boxes and enter your own context and answer.", "sunken")}
      </div>
    </fieldset>
  );
}
