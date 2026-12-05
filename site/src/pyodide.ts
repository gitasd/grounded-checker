import coreSource from "../../checker/core.py?raw";
import type { CheckResult, Problem } from "./types";

// Pyodide is loaded by a script tag in index.html; this is the part of its API used here.
interface PyodideApi {
  FS: { mkdir(path: string): void; writeFile(path: string, data: string): void };
  globals: { set(name: string, value: unknown): void };
  runPython(code: string): string;
}
declare function loadPyodide(): Promise<PyodideApi>;

export interface Checker {
  /** Ways the texts fall outside the accepted format; empty when both are fine. */
  problems(reference: string, answer: string): Problem[];
  check(reference: string, answer: string): CheckResult;
}

let pending: Promise<Checker> | null = null;

/** Starts the Python runtime once and returns the checker. Safe to call repeatedly. */
export function loadChecker(): Promise<Checker> {
  pending ??= start();
  return pending;
}

async function start(): Promise<Checker> {
  if (typeof loadPyodide === "undefined") {
    throw new Error("The Python runtime could not be downloaded.");
  }
  const python = await loadPyodide();
  python.FS.mkdir("checker");
  python.FS.writeFile("checker/__init__.py", "");
  python.FS.writeFile("checker/core.py", coreSource);
  python.runPython("import json\nfrom checker.core import check, find_problems");

  const run = (expression: string, reference: string, answer: string) => {
    python.globals.set("reference_text", reference);
    python.globals.set("answer_text", answer);
    return JSON.parse(python.runPython(`json.dumps(${expression}(reference_text, answer_text))`));
  };

  return {
    problems: (reference, answer) => run("find_problems", reference, answer),
    check: (reference, answer) => run("(lambda r, a: check(r, a).to_dict())", reference, answer),
  };
}
