import { useEffect, useRef, useState } from "react";
import casesJson from "../../cases/cases.json";
import policyText from "../../cases/policy.txt?raw";
import { Results } from "./components/Results";
import { BLANK, SamplePicker } from "./components/SamplePicker";
import { Warning, WARNING_ID } from "./components/Warning";
import { loadChecker, type Checker } from "./pyodide";
import type { CheckResult, Problem, Sample } from "./types";

const SAMPLES = casesJson as Sample[];
const POLICY = policyText.trim();

interface Status {
  text: string;
  error: boolean;
}

interface Outcome {
  result: CheckResult;
  sample: Sample | null;
  run: number;
}

function friendlyError(error: unknown): string {
  const lines = String(error instanceof Error ? error.message : error).trim().split("\n");
  return `The check could not run: ${lines[lines.length - 1]}`;
}

export default function App() {
  const [reference, setReference] = useState("");
  const [answer, setAnswer] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [checker, setChecker] = useState<Checker | null>(null);
  const [status, setStatus] = useState<Status>({ text: "Loading checker...", error: false });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  const runs = useRef(0);
  const referenceBox = useRef<HTMLTextAreaElement>(null);

  function execute(engine: Checker, referenceText: string, answerText: string, sample: Sample | null) {
    try {
      const result = engine.check(referenceText, answerText);
      setOutcome({ result, sample, run: ++runs.current });
      setStatus({ text: "", error: false });
    } catch (error) {
      setOutcome(null);
      setStatus({ text: friendlyError(error), error: true });
    }
  }

  function verify() {
    if (!checker) return;
    const found = checker.problems(reference, answer);
    setProblems(found);
    if (found.length > 0) {
      setOutcome(null);
      setStatus({ text: "", error: false });
      return;
    }
    const sample = SAMPLES.find((item) => item.name === selected) ?? null;
    execute(checker, reference, answer, sample);
  }

  function edited(field: Problem["field"], value: string) {
    (field === "reference" ? setReference : setAnswer)(value);
    setSelected(null);
    setProblems([]);
  }

  function choose(key: string) {
    setOutcome(null);
    setProblems([]);
    setStatus({ text: "", error: false });
    setSelected(key);
    if (key === BLANK) {
      setReference("");
      setAnswer("");
      referenceBox.current?.focus();
      return;
    }
    const sample = SAMPLES.find((item) => item.name === key);
    if (sample) {
      setReference(POLICY);
      setAnswer(sample.answer);
    }
  }

  useEffect(() => {
    let live = true;
    loadChecker().then(
      (engine) => {
        if (!live) return;
        setChecker(engine);
        setStatus({ text: "Ready.", error: false });
        // A link such as #sample=contradicts opens that sample and runs it
        const linked = SAMPLES.find((item) => item.name === new URLSearchParams(location.hash.slice(1)).get("sample"));
        if (linked) {
          setSelected(linked.name);
          setReference(POLICY);
          setAnswer(linked.answer);
          execute(engine, POLICY, linked.answer, linked);
        }
      },
      (error: unknown) => {
        if (!live) return;
        const reason = error instanceof Error ? error.message : String(error);
        setStatus({ text: `The checker could not be loaded: ${reason} Check the connection and reload.`, error: true });
      },
    );
    return () => {
      live = false;
    };
  }, []);

  function onKeyDown(event: React.KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") verify();
  }

  return (
    <div className="ss-stage app" data-theme="light">
      <main className="shell">
        <header>
          <h1 className="title">Grounding checker</h1>
          <p className="lead">
            A deterministic checker: it shows which claims in an AI answer a reference document supports, using fixed rules
            and no model, so the same input always gives the same verdicts. Choose a sample or enter your own text. Nothing
            leaves this browser.
          </p>
        </header>

        <SamplePicker samples={SAMPLES} selected={selected} onSelect={choose} />

        <div className="inputs">
          <label className="field">
            <span className="field-label">Context</span>
            <span className="field-hint">The document the answer must rely on. Plain English sentences.</span>
            <textarea
              ref={referenceBox}
              value={reference}
              placeholder="Paste the reference document here."
              spellCheck={false}
              aria-invalid={problems.some((problem) => problem.field === "reference") || undefined}
              aria-describedby={problems.length > 0 ? WARNING_ID : undefined}
              onChange={(event) => edited("reference", event.target.value)}
              onKeyDown={onKeyDown}
            />
          </label>
          <label className="field">
            <span className="field-label">AI answer</span>
            <span className="field-hint">The text to check. Plain English sentences; each one is a claim.</span>
            <textarea
              value={answer}
              placeholder="Paste the answer to check here."
              spellCheck={false}
              aria-invalid={problems.some((problem) => problem.field === "answer") || undefined}
              aria-describedby={problems.length > 0 ? WARNING_ID : undefined}
              onChange={(event) => edited("answer", event.target.value)}
              onKeyDown={onKeyDown}
            />
          </label>
        </div>

        <div className="actions">
          <button className="verify" type="button" disabled={!checker} onClick={verify}>
            Verify answer
          </button>
          <p className={status.error ? "status error" : "status"} role="status" aria-live="polite">
            {status.text}
          </p>
        </div>

        {problems.length > 0 && <Warning problems={problems} />}

        {outcome && <Results key={outcome.run} result={outcome.result} sample={outcome.sample} />}
      </main>
    </div>
  );
}
