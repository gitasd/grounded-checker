"use strict";

const VERDICT_LABEL = {
  supported: "Supported",
  partial: "Partial",
  contradicted: "Contradicted",
  unsupported: "Unsupported",
};

const OVERALL_LABEL = {
  grounded: "Grounded",
  partially_grounded: "Partially grounded",
  not_grounded: "Not grounded",
  off_topic: "Off topic",
};

const REASON_TEXT = {
  matched: "Key words and numbers are all found in the context.",
  unverified_detail: "Part of the claim, or a detail in it, has no support in the context.",
  number_mismatch: "A number differs from the one in the context.",
  negation_mismatch: "The context says the opposite.",
  no_evidence: "Nothing related was found in the context.",
};

const els = {
  samples: document.getElementById("samples"),
  reference: document.getElementById("reference"),
  answer: document.getElementById("answer"),
  verify: document.getElementById("verify"),
  status: document.getElementById("status"),
  results: document.getElementById("results"),
};

const state = { pyodide: null, policy: "", cases: [], active: null };

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setStatus(text, isError) {
  els.status.textContent = text;
  els.status.className = isError ? "status error" : "status";
}

function readable(name) {
  return name.replace(/_/g, " ");
}

async function fetchText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Could not load " + path);
  return response.text();
}

/* Samples */

function markActive(key) {
  state.active = key;
  els.samples.querySelectorAll(".sample").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.key === key));
  });
}

function selectSample(name) {
  const sample = state.cases.find((item) => item.name === name);
  if (!sample) return false;
  els.reference.value = state.policy;
  els.answer.value = sample.answer;
  els.results.hidden = true;
  markActive(name);
  return true;
}

function selectBlank() {
  els.reference.value = "";
  els.answer.value = "";
  els.results.hidden = true;
  markActive("blank");
  els.reference.focus();
}

function renderSamples() {
  els.samples.replaceChildren();
  state.cases.forEach((item) => {
    const button = make("button", "sample");
    button.type = "button";
    button.dataset.key = item.name;
    button.setAttribute("aria-pressed", "false");
    button.append(make("span", "sample-title", item.title || readable(item.name)));
    button.append(make("span", "sample-summary", item.summary || ""));
    button.addEventListener("click", () => selectSample(item.name));
    els.samples.appendChild(button);
  });

  const blank = make("button", "sample blank");
  blank.type = "button";
  blank.dataset.key = "blank";
  blank.setAttribute("aria-pressed", "false");
  blank.append(make("span", "sample-title", "Your own text"));
  blank.append(make("span", "sample-summary", "Clear both boxes and enter your own context and answer."));
  blank.addEventListener("click", selectBlank);
  els.samples.appendChild(blank);
}

/* Results */

function countText(claims) {
  const counts = {};
  claims.forEach((claim) => { counts[claim.verdict] = (counts[claim.verdict] || 0) + 1; });
  const parts = Object.keys(VERDICT_LABEL)
    .filter((verdict) => counts[verdict])
    .map((verdict) => counts[verdict] + " " + VERDICT_LABEL[verdict].toLowerCase());
  const noun = claims.length === 1 ? "claim" : "claims";
  return claims.length + " " + noun + ": " + parts.join(", ");
}

function matchesExpected(sample, result) {
  const verdicts = result.claims.map((claim) => claim.verdict);
  return JSON.stringify(verdicts) === JSON.stringify(sample.expected.claims) && result.overall === sample.expected.overall;
}

function renderClaim(claim) {
  const item = make("li", "claim " + claim.verdict);

  const head = make("div", "claim-head");
  head.append(make("span", "badge " + claim.verdict, VERDICT_LABEL[claim.verdict]));
  head.append(make("span", "meter", Math.round(claim.coverage * 100) + "% word overlap"));
  item.append(head);

  item.append(make("p", "claim-text", claim.text));
  item.append(make("p", "claim-reason", REASON_TEXT[claim.reason] || claim.reason));

  const evidence = make("blockquote", "evidence");
  evidence.append(make("span", "evidence-label", "Closest sentence in the context"));
  evidence.append(document.createTextNode(claim.evidence || "None"));
  item.append(evidence);
  return item;
}

function renderResults(result, sample) {
  els.results.replaceChildren();

  const summary = make("div", "summary");
  summary.append(make("span", "badge overall " + result.overall, OVERALL_LABEL[result.overall]));
  summary.append(make("p", "summary-text", countText(result.claims)));
  els.results.append(summary);

  if (sample) {
    const same = matchesExpected(sample, result);
    els.results.append(make("p", same ? "expectation" : "expectation differs", same
      ? "This matches the expected result for the sample."
      : "This differs from the expected result for the sample."));
  }

  const list = make("ol", "claims");
  result.claims.forEach((claim) => list.append(renderClaim(claim)));
  els.results.append(list);

  if (result.omissions.length) {
    const box = make("aside", "omissions");
    box.append(make("h3", "", "Not covered by the answer"));
    box.append(make("p", "note", "Advisory only. The checker does not see the customer's question, so it cannot tell which of these matter."));
    const items = make("ul");
    result.omissions.forEach((text) => items.append(make("li", "", text)));
    box.append(items);
    els.results.append(box);
  }

  els.results.hidden = false;
}

function friendlyError(error) {
  const lines = String(error.message).trim().split("\n");
  const last = lines[lines.length - 1];
  if (last.includes("reference text is empty")) return "Add a context document to check against.";
  if (last.includes("answer text is empty")) return "Add an answer to check.";
  return "The check could not run: " + last;
}

function runCheck() {
  if (!state.pyodide) return;
  try {
    state.pyodide.globals.set("reference_text", els.reference.value);
    state.pyodide.globals.set("answer_text", els.answer.value);
    const json = state.pyodide.runPython("json.dumps(check(reference_text, answer_text).to_dict())");
    const sample = state.cases.find((item) => item.name === state.active) || null;
    renderResults(JSON.parse(json), sample);
    setStatus("", false);
  } catch (error) {
    els.results.hidden = true;
    setStatus(friendlyError(error), true);
  }
}

/* Startup */

async function loadChecker() {
  const pyodide = await loadPyodide();
  const source = await fetchText("checker/core.py");
  pyodide.FS.mkdir("checker");
  pyodide.FS.writeFile("checker/__init__.py", "");
  pyodide.FS.writeFile("checker/core.py", source);
  pyodide.runPython("import json\nfrom checker.core import check");
  return pyodide;
}

async function init() {
  try {
    const [policy, casesJson] = await Promise.all([fetchText("cases/policy.txt"), fetchText("cases/cases.json")]);
    state.policy = policy.trim();
    state.cases = JSON.parse(casesJson);
    renderSamples();
  } catch (error) {
    setStatus("The samples could not be loaded: " + error.message, true);
  }

  try {
    state.pyodide = await loadChecker();
    els.verify.disabled = false;
    setStatus("Ready.", false);
  } catch (error) {
    setStatus("The checker could not be loaded: " + error.message + " Check the connection and reload.", true);
    return;
  }

  const requested = new URLSearchParams(location.hash.slice(1)).get("sample");
  if (requested && selectSample(requested)) runCheck();
}

[els.reference, els.answer].forEach((box) => {
  box.addEventListener("input", () => { markActive(null); });
  box.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !els.verify.disabled) runCheck();
  });
});
els.verify.addEventListener("click", runCheck);
init();
