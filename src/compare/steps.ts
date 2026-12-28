// A step: the unit of mirrored actions, scenarios and routes to a change. One format for all
// of them — a scenario file, a route attached to a list entry and a mirrored click are the
// same steps, executed by the same engine in both versions.

import { withoutFragment } from "../text/address.js";
import { counted } from "../text/labels.js";
import type { Side } from "../types.js";
import { type Anchor, anchorKey, anchorName, type Point } from "./anchor.js";

/** Enter's outcome in the leading version (`Step` input, `enterDid`): a button's click, the form submitted, keys only. */
export type EnterDid = { click: Anchor } | "submit" | "keys";

export type Step =
  /** Navigation by address: the start of a route and its URL shortcut. */
  | { type: "goto"; path: string }
  | {
      type: "click";
      target: Anchor;
      at?: Point;
      /**
       * The click's number in a quick series, as the browser counts it in `detail`: 2 — the second click of a double-click
       * (the page hears `dblclick` after it), 3 — of a triple one. Absent — a single click. The first click of the series
       * is a step of its own: the page heard it as one (a desktop-like app may open a window on a double-click only).
       */
      count?: number;
    }
  /**
   * The pointer comes over the target and stays there until a later step takes it elsewhere or the person's own hand moves
   * it: what the page draws under it is the state the step leads to.
   */
  | { type: "hover"; target: Anchor; at?: Point }
  /**
   * The final value of a field, not keystrokes. Checkbox / radio: "true" | "false"; select:
   * the option value. `enter` — then Enter in this field, in a form or not: the other version presses it there,
   * and `enterDid` says what the browser made of it. `secret` — a password
   * field: the value is never stored and the step cannot be replayed.
   */
  | {
      type: "input";
      target: Anchor;
      /** The field's value once the page was done with it. */
      value: string;
      /**
       * What was typed, when the page's own handler turned it into another `value` (a field that makes it capitals):
       * each version answers it for itself, or the other one is handed the leader's answer and they always match.
       */
      typed?: string;
      enter?: true;
      /**
       * What the leading version's browser did with that Enter: clicked this submit button, submitted the form with
       * none, or nothing but the keys. The other version does the same, whatever its browser's own rules; absent (a
       * step recorded before) — it follows HTML's implicit submission.
       */
      enterDid?: EnterDid;
      secret?: true;
      /** A list of several picks (`select multiple`): every option picked; `value` is the first of them, as the browser's. */
      picked?: string[];
    }
  /**
   * Scroll so the target's top is `offset` px below the top of what scrolls it — its scrolling
   * container, else the viewport; null — the page top.
   */
  | { type: "scroll"; target: Anchor | null; offset: number }
  /** Wait for the target to appear, or for `ms`. */
  | { type: "wait"; target?: Anchor; ms?: number }
  /**
   * A key the page handles itself: Escape closes a dialog, arrows move in a menu, Tab moves the
   * focus; or the page's own shortcut — a character, Enter, Backspace or Delete, alone or with Control, Meta or Alt (⌘K opens a command palette, Delete removes a layer, Ctrl+Enter sends). `target` —
   * the focused element; absent — the page. Typing is an input step, not keys.
   */
  | ({ type: "key"; target?: Anchor } & StepKeyPress)
  /**
   * Keys typed into an element whose text the page draws itself — an editable block, or a field the page keeps out of
   * sight and draws elsewhere (an editor's input field): its value says nothing, so the other version is given the same
   * keys there, in order, and its page does with them what it does.
   */
  | { type: "keys"; target: Anchor; keys: TypedKey[] }
  /**
   * The pointer pressed on the target at `at`, moved and let go over `to` at `toAt` — a drag the page does by its own
   * pointer handlers (a slider, a clip on a timeline, a row moved in a list). The other version gets the same press, moves
   * and release between its own two elements, along the same `way`: the pointer's moves in px from the press, the last one
   * the release (a range painted over cells, a drawing); absent — a straight line. A drag of the browser's (`draggable`) is not this: it is said, not repeated.
   */
  | { type: "drag"; target: Anchor; at?: Point; to: Anchor; toAt?: Point; way?: Point[] }
  /**
   * The answer of an API request — `method` (GET when absent) and a path template
   * (`:name` or `*` for one segment) — set to a state alike in both versions by the pair's proxies,
   * until the scenario ends or a step sets it `real` again. Path ALL_ANSWERS with `real` lifts every
   * rule. Done by no element: each version's agent tells its proxy.
   */
  | { type: "answer"; method?: string; path: string; state: AnswerState | "real" }
  /**
   * Rows put alike into the database of each version — its own server, never the project's —: the case the seed has no data
   * for. They stay, as what a form of the app added does. Done by no element, like an answer; the page shows them once it asks
   * again (a `goto` after it).
   */
  | { type: "data"; table: string; rows: Array<Record<string, unknown>> }
  /**
   * The clock of the pages opened from the next `goto` on says this day, in both versions, and goes on from there, until the
   * scenario ends: «2026-03-01» — that day at this time of it, «2026-03-01T23:55» — that very minute, as the person's own
   * clock has it; `real` — the machine's again. The page's clock alone: the server and the database keep theirs. Done by no
   * element, like an answer.
   */
  | { type: "date"; date: string }
  /**
   * A command of the project run in each version's own folder, on its own database: the nightly job whose change no page starts.
   * `cwd` — from the root of the repository; `when` — when the app itself runs it, in words after «it runs». Only one the person
   * allowed runs, and only as they press (src/config/commands.ts). What it wrote stays; the page shows it once it asks again.
   */
  | ({ type: "command"; when: string } & ProjectCommand)
  /**
   * A request to each version's own server past the app's page: the case its form does not let through, as another client
   * sends it. `method` — GET when absent; `path` — with its query, an address of the app; `body` — a text as it is, anything
   * else as JSON. Sent from the version's page, so with its session and through its proxy: the answer is watched as that of
   * any request of the page. Done by no element; the page hears nothing of it.
   */
  | {
      type: "request";
      method?: string;
      path: string;
      headers?: Record<string, string>;
      body?: unknown;
    };

/** A command of the project as a scenario names it and the config allows it. */
export interface ProjectCommand {
  run: string;
  cwd?: string;
}

/** Steps the portal does itself through the keeper: the page of a version, the branch's code, can ask for neither. */
export type KeeperStep = Extract<Step, { type: "answer" | "data" | "date" | "command" }>;
export const isKeeperStep = (s: Pick<Step, "type">): s is KeeperStep =>
  s.type === "answer" || s.type === "data" || s.type === "date" || s.type === "command";

export type CommandStep = Extract<Step, { type: "command" }>;
/** The commands the steps run: a way that has one is played by the person's press alone. */
export const commandsOf = (steps: readonly Step[]): CommandStep[] =>
  steps.filter((s) => s.type === "command");
export const sameCommand = (a: ProjectCommand, b: ProjectCommand): boolean =>
  a.run === b.run && folderOf(a) === folderOf(b);
/** The folder a command runs in, one spelling for each: `apps/api` of `./apps/api/`; «.» — the root. */
export const folderOf = ({ cwd = "." }: ProjectCommand): string =>
  cwd
    .split("/")
    .filter((x) => x && x !== ".")
    .join("/") || ".";
/** «pay:approved» of `npm run pay:approved`; any other command whole. */
export const commandName = (run: string): string =>
  /^(?:npm|pnpm|yarn|bun) run (\S+)$/.exec(run)?.[1] ?? run;

/**
 * Steps nobody makes on a page: a scenario's alone. A version's page that tells one is not heard — its code is the branch's,
 * and base would be set, or asked, what the branch wants.
 */
export const isScenarioStep = (s: Pick<Step, "type">): boolean =>
  isKeeperStep(s) || s.type === "request" || s.type === "hover";

/** «POST /api/expenses»: a step that names a request, in words. */
const requestOf = (s: { method?: string; path: string }): string =>
  `${(s.method ?? "GET").toUpperCase()} ${s.path}`;

/**
 * The states an answer step sets: an empty list, a server error, a long list.
 * What each does to an answer is the proxy's (src/proxy/answers.ts).
 */
export const ANSWER_STATES = ["empty", "error", "many"] as const;
export type AnswerState = (typeof ANSWER_STATES)[number];
/** The path of an answer step that means every request: with `real`, every rule is lifted. */
export const ALL_ANSWERS = "*";
/** Every rule lifted: what a scenario that set one ends with in both versions. */
export const LIFT_ANSWERS: Step = { type: "answer", path: ALL_ANSWERS, state: "real" };

/** The machine's clock again: what a scenario that set a date ends with in both versions. */
export const LIFT_DATE: Step = { type: "date", date: "real" };

const DATE_AT = /^(\d{4})-(\d\d)-(\d\d)(?:T([01]\d|2[0-3]):([0-5]\d))?$/;

/** How far a `date` step moves the clock from `now`, ms; null — `date` is no day of the calendar. */
export function dateShift(date: string, now: number): number | null {
  const m = DATE_AT.exec(date);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const to = new Date(now);
  to.setFullYear(year, month, day);
  if (to.getMonth() !== month || to.getDate() !== day) return null;
  if (m[4]) to.setHours(Number(m[4]), Number(m[5]), 0, 0);
  return to.getTime() - now;
}

/** A state in the person's words: «empty», «500», «many rows». */
const STATE_WORD: Record<AnswerState, string> = { empty: "empty", error: "500", many: "many rows" };

/** Keys the engine carries over: what they do lives in the page's own handlers. */
export const STEP_KEYS = [
  "Escape",
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
] as const;
export type StepKey = (typeof STEP_KEYS)[number];

/** The modifiers a shortcut is pressed with. Shift alone does not make one: Shift+Tab is Tab's. */
export type Modifiers = { ctrl?: true; meta?: true; alt?: true };

/**
 * What a key step presses: one of STEP_KEYS (Shift only with Tab), or a key of the page's own — one character, Enter,
 * Backspace or Delete, with the modifiers it was pressed with (Miniflux's «?» opens its shortcuts, «g u» goes to Unread; ⌘K
 * opens a command palette; ⌘⇧P is not ⌘P; Delete removes the selected layer). Which of the two — `isPageKey`; the scenario
 * format refuses anything else.
 */
export type StepKeyPress = { key: StepKey | (string & {}); shift?: true } & Modifiers;

/**
 * A key of the page's own: one character but the space (on a button it is the button's click, recorded as one), Enter,
 * Backspace, Delete — what a page binds its shortcuts to (N adds a row, Delete removes a layer, Ctrl+Enter sends).
 */
export const isPageKey = (k: { key: string }): boolean =>
  [...k.key].length === 1 ? k.key !== " " : ["Enter", "Backspace", "Delete"].includes(k.key);

/** The key as a person reads it: «Escape», «Shift+Tab», «Ctrl+K», «⌘+Shift+P». */
export function keyWords(k: { key: string; shift?: true } & Modifiers): string {
  const held = k.ctrl || k.meta || k.alt;
  // A character typed with Shift alone says it itself: «?», not «Shift+?».
  const shift = k.shift && (held || [...k.key].length !== 1);
  const mods = [k.ctrl && "Ctrl", k.meta && "⌘", k.alt && "Alt", shift && "Shift"].filter(Boolean);
  const key = [...k.key].length === 1 ? k.key.toUpperCase() : k.key;
  return [...mods, key].join("+");
}

/**
 * A `key` step of the page's own shortcut (`isPageKey`, or any key held with Ctrl, ⌘ or Alt), not Escape, Tab or an arrow: a
 * person presses such keys at the portal too (J, K), so one that did nothing is an inspection, as a click that did nothing.
 */
export const isShortcut = (s: Step): boolean =>
  s.type === "key" && (!isStepKey(s.key) || !!s.ctrl || !!s.meta || !!s.alt);

/** A step of input (`StepKind.input`). */
export const isInput = (s: Step): boolean => STEP_KINDS[s.type].input;

/** A step done on an element of the page, as a person does it: what the slow show points at first (showing.ts). */
export const isPointed = (s: Step): boolean =>
  ["click", "hover", "input", "keys", "key", "drag"].includes(s.type);

/** Escape, Tab or an arrow: a key the engine always carried (`STEP_KEYS`). */
export const isStepKey = (key: string): key is StepKey =>
  (STEP_KEYS as readonly string[]).includes(key);

/** Keys that edit what the page draws itself (a `keys` step), besides the text typed. */
export const EDIT_KEYS = [
  "Backspace",
  "Delete",
  "Enter",
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
] as const;
export type EditKey = (typeof EDIT_KEYS)[number];

/**
 * One key of a `keys` step: the text it typed, a key that edits (with Shift — it selects as it moves), or a chord — a
 * character with Ctrl or ⌘ held, the editor's shortcut (Ctrl/⌘+Z takes back, Ctrl/⌘+B makes bold): `chord` is the key.
 */
export type TypedKey =
  | { text: string }
  | { key: EditKey; shift?: true }
  | ({ chord: string; shift?: true } & Modifiers);

/** How an editing key is shown in the words of a step. */
const EDIT_KEY_SIGN: Record<EditKey, string> = {
  Backspace: "⌫",
  Delete: "⌦",
  Enter: "⏎",
  Tab: "⇥",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Home: "⇱",
  End: "⇲",
};

/** The keys of a `keys` step as one line: the text as typed, an editing key by its sign. */
export const keysText = (keys: TypedKey[]): string =>
  keys
    .map((k) =>
      "text" in k
        ? k.text
        : "chord" in k
          ? `[${keyWords({ ...k, key: k.chord })}]`
          : `${k.shift ? "⇧" : ""}${EDIT_KEY_SIGN[k.key]}`,
    )
    .join("");

/** What the engine does by the kind of a step — the policy of each kind, in one place. */
export interface StepKind {
  /**
   * Changes nothing to accept: not repeated in the other version, it is only said («not
   * mirrored») and holds no merge; alike targets are not checked before it is sent.
   */
  soft: boolean;
  /** Without a target: what has the focus ("focus"), the page top ("top"), a pause ("pause"). */
  untargeted: "focus" | "top" | "pause" | null;
  /**
   * Input — a value typed, keys typed, a key pressed: what the person put into one version and the other did not take parts
   * the versions as a click does (widened in beta.3 P6), and «type it», not «click», says it.
   */
  input: boolean;
  /** Its window tells whether it changed the page — in the version that repeats it too: did nothing there, it parts them. */
  judged: boolean;
}

const KIND = { soft: false, untargeted: null, input: false, judged: false } as const;

export const STEP_KINDS: Record<Step["type"], StepKind> = {
  goto: KIND,
  click: { ...KIND, judged: true },
  // Nothing drawn under the pointer in one version is what the versions differ in, not a step it did not do.
  hover: KIND,
  input: { ...KIND, input: true },
  scroll: { ...KIND, soft: true, untargeted: "top" },
  wait: { ...KIND, untargeted: "pause" },
  key: { ...KIND, untargeted: "focus", input: true, judged: true },
  keys: { ...KIND, input: true, judged: true },
  drag: KIND,
  // The page is not touched: the proxy answers differently from the next request on.
  answer: { ...KIND, untargeted: "pause" },
  data: { ...KIND, untargeted: "pause" },
  date: { ...KIND, untargeted: "pause" },
  command: { ...KIND, untargeted: "pause" },
  request: { ...KIND, untargeted: "pause" },
};

/** A recorded step and what the engine learned while it happened. In memory and in routes. */
export interface TrailStep {
  step: Step;
  /** The step's target in each version, when the diff matched it (a changed text still pairs). */
  targets?: Partial<Record<Side, Anchor>>;
  /** path + search after the step; a change means this state lives in the address. */
  urlAfter: string;
  /**
   * The document the step led to, where its address does not tell. `posted` — the answer to the form it sent: the
   * address opens another page, or none. `got` — the page of its address, after a posted one on the same address.
   */
  document?: "posted" | "got";
  /** Value or target is fragile: unique-looking value, generated id, found only by path. */
  unstable?: string;
  /** The one version that can take it — the branch added the button, or the screen it is on —: the other stays where it is. */
  alone?: Side;
}

/** The way to an entry: the full chain, and a shortcut where the state lives in the address. */
export interface Route {
  /** Starts with goto; login is never a step. */
  steps: TrailStep[];
  /** goto(jump.path), then steps[jump.from…]; absent when no step changed the address. */
  jump?: { path: string; from: number };
}

/** The steps left to take once the route's page is open by its address: none — the address alone shows it. */
export const stepsAfterOpening = ({ steps, jump }: Route): number =>
  steps.slice(jump ? jump.from : 0).filter((s) => s.step.type !== "goto").length;

export type StopReason =
  | "not-found"
  /** The page of the version is not drawn (`Snapshot.broken`). */
  | "not-drawn"
  | "timeout"
  | "rejected"
  | "unstable"
  | "secret"
  | "login"
  /** A goto got to its address and the app took the version elsewhere (`away` says where). */
  | "redirected";

/** Result of replaying a route or a scenario, shown at the entry it was going to. */
/** `differs`, `same` — both versions asked again; `unasked` — the steps were done, and no such request was sent. */
export interface AskedAgain {
  how: "differs" | "same" | "unasked";
  /** «GET /api/articles». */
  request: string;
  /** `differs`: what of it — «new field articles[].author.email». */
  what?: string;
  /** `differs`, and nothing on the page does. */
  alike?: true;
  /** The steps done, in the person's words. */
  steps: string[];
}

export type RouteStatus =
  | {
      state: "running";
      step: number;
      of: number;
      phase?: "login";
      /** Step mode: waiting for «Step ▸» before `step`. */
      paused?: true;
      /** The page the way starts from is drawn in both versions; it is not at rest yet. */
      drawn?: true;
    }
  | {
      state: "done";
      via: "jump" | "steps";
      /** The way led to a difference no element shows: what came of asking the server once more. */
      answer?: AskedAgain;
    }
  | {
      state: "stopped";
      /** Index of the step that failed; the steps before it succeeded in both versions. */
      at: number;
      of: number;
      side: Side | "both";
      reason: StopReason;
      /** «Menu item “Edit”», «Field “Phone”: 555-01 ≠ (555) 01». */
      detail: string;
      /** The steps that ran, in the person's words: the list under the message. */
      steps: string[];
      /**
       * The stopped step was a goto that reached `from`, and the app took the version to
       * `to` (a redirect, the auto-login leaving the login page).
       */
      away?: { from: string; to: string };
      /** One version stopped (`side`) after the other had done the same step: what that one did is proven. */
      otherDid?: true;
    };

// ---------- the step vocabulary ----------

/** The address is opened whole, with its `#…`; the page it leads to is named without it, as a snapshot's `path` is. */
export const gotoStep = (path: string): TrailStep => ({
  step: { type: "goto", path },
  urlAfter: withoutFragment(path),
});

/** The step's target as it was recorded (goto and a page-top scroll have none). */
export function targetOf(step: Step): Anchor | null {
  return "target" in step && step.target ? step.target : null;
}

/**
 * Add a step. Typing into the same field again replaces the previous input step, so a trail
 * holds the final value, not every pause in typing.
 */
export function pushStep(trail: TrailStep[], s: TrailStep): TrailStep[] {
  const last = trail[trail.length - 1];
  if (
    last &&
    s.step.type === "input" &&
    last.step.type === "input" &&
    !last.step.enter &&
    anchorKey(last.step.target) === anchorKey(s.step.target)
  ) {
    return [...trail.slice(0, -1), s];
  }
  // Keys typed on into the same editor are one step of what was typed there, as a field's typing is.
  if (
    last &&
    s.step.type === "keys" &&
    last.step.type === "keys" &&
    anchorKey(last.step.target) === anchorKey(s.step.target)
  ) {
    return [
      ...trail.slice(0, -1),
      { ...s, step: { ...s.step, keys: joinKeys(last.step.keys, s.step.keys) } },
    ];
  }
  return [...trail, s];
}

/** Two runs of typed keys as one: text that meets text runs together. */
function joinKeys(a: TypedKey[], b: TypedKey[]): TypedKey[] {
  const out = [...a];
  for (const k of b) {
    const last = out.at(-1);
    if ("text" in k && last && "text" in last) out[out.length - 1] = { text: last.text + k.text };
    else out.push(k);
  }
  return out;
}

/**
 * The state a step leads to: the one place that words it. The list names its states with it (`EntryList.stateName`) and a
 * group of consequences finds the step that caused them by it (compare/groups.ts) — two words for one thing would drift.
 */
export const stateAfter = (s: Step): string => `after: ${describeStep(s)}`;

/** A click by its number in a series (`count`): the second of a double-click is said as the double-click it made. */
const CLICK_WORD: Record<number, string> = { 1: "click", 2: "double-click", 3: "triple-click" };

/** «click “Edit”», «type “Title” = “x”», «go to /a» — a step in the person's words. */
export function describeStep(s: Step): string {
  switch (s.type) {
    case "goto":
      return `go to ${s.path}`;
    case "click":
      return `${CLICK_WORD[s.count ?? 1] ?? "click"} ${anchorName(s.target)}`;
    case "hover":
      return `hover over ${anchorName(s.target)}`;
    case "input":
      return s.secret
        ? `type ${anchorName(s.target)} (password)`
        : `type ${anchorName(s.target)} = “${s.value}”`;
    case "scroll":
      return s.target ? `scroll to ${anchorName(s.target)}` : "scroll to top";
    case "wait":
      return s.target ? `wait for ${anchorName(s.target)}` : `pause ${s.ms ?? 0} ms`;
    case "key": {
      const key = keyWords(s);
      return s.target ? `key ${key} on ${anchorName(s.target)}` : `key ${key}`;
    }
    case "keys":
      return `type “${keysText(s.keys)}” in ${anchorName(s.target)}`;
    case "drag":
      return `drag ${anchorName(s.target)} to ${anchorName(s.to)}`;
    case "answer": {
      if (s.path === ALL_ANSWERS) return "real answers to every request";
      const request = requestOf(s);
      return s.state === "real"
        ? `real answer to ${request}`
        : `answer ${request} as “${STATE_WORD[s.state]}”`;
    }
    case "data":
      return `put ${counted(s.rows.length, "row", "rows")} into ${s.table}`;
    case "date":
      return s.date === "real"
        ? "today's date again"
        : `set the page's date to ${s.date.replace("T", " ")}`;
    case "command":
      return `run «${commandName(s.run)}»`;
    case "request":
      return `request ${requestOf(s)}`;
  }
}

/** What a step acted on, for a line that says «after …»: a click is said by what it pressed («“Answer”»), any other step by its words. */
export function stepSubject(s: Step): string {
  return s.type === "click" ? anchorName(s.target) : describeStep(s);
}
