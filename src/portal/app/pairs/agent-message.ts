// What the pair's screen offers to give the agent when a version did not come up, or came up with a broken page: the facts
// Twinfork knows, as one message. It goes out two ways — copied by the person, or as a comment to the whole branch with
// «Send back to agent» — and that one is committed into the branch, so the lines are cleared of the person's home folder and
// of what looks like a password. Pure: imports only types.
import type { Pair, Side, Step, StepId } from "../../../types.js";
import { failedStep, short } from "./format.js";

const SIDES: readonly Side[] = ["branch", "base"];
const LINES = 15;

const other = (side: Side): Side => (side === "base" ? "branch" : "base");

/** A name that says its value is a secret: `GITHUB_TOKEN`, `password`, `"apiKey"`. */
const SECRET_NAME =
  /((?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)[\w.-]*["']?\s*[=:]\s*["']?)[^\s'",]+/gi;

/** The person's home folder as «~»; a password in a URL, a bearer token or a named secret as «…». */
export function cleared(line: string): string {
  return line
    .replace(/\/(?:Users|home)\/[^/\s:'"]+/g, "~")
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s:@'"]*:[^/\s@'"]+@/gi, "$1…@")
    .replace(/(\bbearer\s+)[\w.~+/=-]{8,}/gi, "$1…")
    .replace(SECRET_NAME, "$1…");
}

const block = (lines: string[]) =>
  lines
    .slice(-LINES)
    .map((l) => `  ${cleared(l)}`)
    .join("\n");

function ofStep(pair: Pair, step: Step, name: string): string[] {
  const peer = pair.sides[other(step.side)].steps.find((s) => s.id === step.id);
  const compare =
    peer?.state === "done"
      ? `In ${other(step.side)} the same step passes.`
      : peer?.state === "failed"
        ? `${other(step.side)} fails the same step — likely the project's setup, not the branch.`
        : "";
  const command = step.command ? ` — command \`${cleared(step.command)}\`` : "";
  const code =
    step.exitCode === undefined || step.exitCode === null ? "" : `, exit code ${step.exitCode}`;
  return [
    `What failed: the step “${name}” of the ${step.side}${command}${code}.`,
    ...(compare ? [compare] : []),
    "",
    "Last lines of its log:",
    block(step.tail.length ? step.tail : [step.error ?? "no output"]),
    `Full log: ${cleared(`${pair.sides[step.side].logs}/${step.id}.log`)}`,
  ];
}

function ofPage(pair: Pair): string[] | null {
  for (const side of SIDES) {
    const [entry] = Object.entries(pair.sides[side].failing ?? {});
    if (!entry) continue;
    const [service, f] = entry;
    const peer = pair.sides[other(side)];
    const health = peer.steps.find((s) => s.id === "health");
    const compare = peer.failing?.[service]
      ? `${other(side)} fails too — likely the project's setup, not the branch.`
      : health?.state === "done"
        ? `In ${other(side)} the same page works.`
        : "";
    const tail = f.tail ?? [];
    return [
      `What failed: the server of the ${side} is up, but GET ${f.path} answers HTTP ${f.status}.`,
      ...(compare ? [compare] : []),
      "",
      ...(tail.length ? [`Last lines of the ${service} log:`, block(tail)] : []),
      `Full log: ${cleared(`${pair.sides[side].logs}/service-${service}.log`)}`,
    ];
  }
  return null;
}

/** The message, or null — nothing failed that the agent could be told about. */
export function agentMessage(pair: Pair, stepName: (id: StepId) => string): string | null {
  if (pair.status !== "failed" && pair.status !== "ready") return null;
  const step = pair.status === "failed" ? failedStep(pair) : null;
  // A step the keeper's own end cut short is not the project's failure, nor is a pair failed without a step.
  if (pair.status === "failed" && (!step || step.error?.startsWith("interrupted:"))) return null;
  const what = step ? ofStep(pair, step, stepName(step.id)) : ofPage(pair);
  if (!what) return null;
  return [
    step
      ? `Twinfork could not bring up the review of ${pair.branch}.`
      : `Twinfork brought up the review of ${pair.branch}, but a page fails.`,
    `base ${short(pair.sides.base.sha)} → branch ${short(pair.sides.branch.sha)}`,
    "",
    ...what,
    "",
    "Find the cause, fix it on this branch and commit. If the cause is not in the branch's code",
    "(a missing service, an environment variable), say so and change nothing.",
  ].join("\n");
}
