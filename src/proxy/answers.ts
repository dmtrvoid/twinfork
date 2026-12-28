// A scenario's answer step: the answer of an API request,
// named by method and path template, set to a state — empty, a server error, many rows — alike in
// both versions, so the person sees how the branch draws that state. The rules are the pair's: one
// object the registry hands every proxy of both versions. Only the portal's scenario player sets one,
// through the keeper's route under the token (`answer-rules`, src/portal/compare-routes.ts): the page
// of a version runs the branch's code on its proxy's origin, and a rule from it would make base answer
// what the branch wants, out of the backend's comparison. What a state makes of an
// answer is here; the proxy (index.ts) asks, answers and traces.
import { ALL_ANSWERS, ANSWER_STATES, type AnswerState, type Step } from "../compare/steps.js";
import type { Json } from "../data/types.js";

/** «Many rows»: the list is made this long. */
export const MANY_ROWS = 200;
/**
 * A rule nobody set again for this long is gone: a compare screen closed in the middle of a scenario
 * cannot lift its rules, and the answers must not stay changed for whoever opens the pair next.
 */
export const ANSWER_TTL_MS = 10 * 60_000;
/** What «500» answers, in both versions. */
export const ERROR_ANSWER = { error: "Internal Server Error" };

/** An answer step as the scenario player sends it. */
export type AnswerRule = Pick<Extract<Step, { type: "answer" }>, "method" | "path" | "state">;

/** One segment of a template: `:name` and `*` stand for any one segment. */
const wild = (segment: string) => segment === "*" || segment.startsWith(":");

/** Does `path` (no query) fit the template `pattern`, segment by segment? */
export function pathMatches(pattern: string, path: string): boolean {
  const want = pattern.split("/");
  const have = path.split("/");
  return want.length === have.length && want.every((w, i) => wild(w) || w === have[i]);
}

/** The rule in a request body (JSON, parsed), or why it is not one. */
export function parseRule(v: unknown): AnswerRule | string {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return "not an object";
  const r = v as Record<string, unknown>;
  const states: readonly string[] = [...ANSWER_STATES, "real"];
  if (typeof r.state !== "string" || !states.includes(r.state))
    return `state — ${states.join(", ")}`;
  if (typeof r.path !== "string" || !(r.path === ALL_ANSWERS || r.path.startsWith("/")))
    return "path — a template starting with “/”";
  if (r.path === ALL_ANSWERS && r.state !== "real") return "the path “*” only lifts every rule";
  if (r.method !== undefined && (typeof r.method !== "string" || !/^[A-Za-z]+$/.test(r.method)))
    return "method — an HTTP method";
  return {
    method: (r.method ?? "GET").toUpperCase(),
    path: r.path,
    state: r.state as AnswerRule["state"],
  };
}

interface Held {
  method: string;
  path: string;
  state: AnswerState;
  /** When it was set. */
  at: number;
}

/** What a scenario sets for one pair until it ends — the answers of requests, the clock of the pages —, for every proxy of both versions. */
export class AnswerRules {
  private rules = new Map<string, Held>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs = ANSWER_TTL_MS,
  ) {}

  /** An answer step: set the request's state, or (`real`) its real answer back; `*` — every one. */
  set(rule: AnswerRule): void {
    const method = (rule.method ?? "GET").toUpperCase();
    const key = `${method} ${rule.path}`;
    if (rule.path === ALL_ANSWERS) this.clear();
    else if (rule.state === "real") this.rules.delete(key);
    else this.rules.set(key, { method, path: rule.path, state: rule.state, at: this.now() });
  }

  private moved: { shift: number; at: number } | null = null;

  /** A date step: the pages that go out from now on have their clock moved by `shift` ms; null — the real one. */
  setClock(shift: number | null): void {
    this.moved = shift === null ? null : { shift, at: this.now() };
  }

  /** How far the clock of a page that goes out now is moved; null — it is not. */
  clock(): number | null {
    if (this.moved && this.now() - this.moved.at > this.ttlMs) this.moved = null;
    return this.moved?.shift ?? null;
  }

  /** Every answer real again. */
  clear(): void {
    this.rules.clear();
  }

  /** The state of this request's answer; null — the real one. */
  match(method: string, path: string): AnswerState | null {
    const now = this.now();
    for (const [key, r] of this.rules) {
      if (now - r.at > this.ttlMs) {
        this.rules.delete(key);
        continue;
      }
      if (r.method === method.toUpperCase() && pathMatches(r.path, path)) return r.state;
    }
    return null;
  }
}

const isObject = (v: Json): v is { [key: string]: Json } =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** «Empty»: a list answers []; an object keeps its fields with every list in it emptied, or is {}. */
export function emptied(answer: Json): Json {
  if (Array.isArray(answer)) return [];
  if (!isObject(answer)) return answer;
  const lists = Object.keys(answer).filter((k) => Array.isArray(answer[k]));
  if (!lists.length) return {};
  return Object.fromEntries(Object.entries(answer).map(([k, v]) => [k, Array.isArray(v) ? [] : v]));
}

/** Fields a row is told apart by: each copy gets its own. */
const ID_FIELDS = ["id", "_id", "uuid"];

/** The `i`-th copy of a row: the row itself first, then the same with its own ids. */
function copyOf(row: Json, i: number): Json {
  if (i === 0 || !isObject(row)) return row;
  const out = { ...row };
  for (const f of ID_FIELDS) {
    const id = out[f];
    if (typeof id === "number") out[f] = id + i;
    else if (typeof id === "string") out[f] = `${id}-${i + 1}`;
  }
  return out;
}

/** The first row of a list repeated to `n` rows. */
const repeated = (rows: Json[], n: number): Json[] =>
  Array.from({ length: n }, (_, i) => copyOf(rows[0] as Json, i));

/**
 * «Many rows»: the answer's list — the answer itself, or its first list field that has a row — is the
 * version's own first row repeated to `n`, each copy with its own id. Null — there is no row to
 * repeat (an empty list, no list): the real answer stays.
 */
export function multiplied(answer: Json, n = MANY_ROWS): Json | null {
  if (Array.isArray(answer)) return answer.length ? repeated(answer, n) : null;
  if (!isObject(answer)) return null;
  const field = Object.keys(answer).find((k) => {
    const v = answer[k];
    return Array.isArray(v) && v.length > 0;
  });
  return field ? { ...answer, [field]: repeated(answer[field] as Json[], n) } : null;
}
