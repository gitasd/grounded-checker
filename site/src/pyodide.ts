import coreSource from "../../checker/core.py?raw";
import type { CheckResult } from "./types";

// Pyodide is loaded by a script tag in index.html; this is the part of its API used here.
interface PyodideApi {
  FS: { mkdir(path: string): void; writeFile(path: string, data: string): void };
  globals: { set(name: string, value: unknown): void };
  runPython(code: string): string;
}
declare function loadPyodide(): Promise<PyodideApi>;

export interface Checker {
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
  python.runPython("import json\nfrom checker.core import check");

  return {
    check(reference, answer) {
      python.globals.set("reference_text", reference);
      python.globals.set("answer_text", answer);
      return JSON.parse(python.runPython("json.dumps(check(reference_text, answer_text).to_dict())"));
    },
  };
}
