// The words for a person: the two English words of the
// chain, the sentence per verdict, why there is no place in the code, how a pair of values and a
// place in the code read. Plain strings and functions over strings and numbers — the keys of the
// tables are the keys of `Verdict`, `NoValue` and `Leg` of src/data/types.ts, and indexing a table
// with a key it lacks is a compile error there. A leaf: the panel (React), the lines of feedback.md
// and the package for the agent take the words from here (src/data/words.ts keeps what needs the
// chain itself or a snapshot).
import { plural } from "./labels.js";

/**
 * A side that has no such value, parameter or body, and one that has it — values the code compares
 * afterwards (`inputSentence`, `pairText` of src/data/words.ts), so written once.
 */
export const ABSENT = "absent";
export const PRESENT = "present";

/** A value in both versions, in short text (`ValuePair` of src/data/types.ts). */
interface PairedValue {
  what: string;
  base: string;
  branch: string;
}

/**
 * A link of the chain by its role, and the one place the two English words are written
 * («Root cause» and «Effect», never declined): the chip, the rows, the lines
 * of feedback.md, the tutorial. `same` — a link the value passed through unchanged; `new-answer` — a
 * request asked the same and answered differently in the chain of a root whose source is not known
 * (a chip with an outline).
 */
export const ROLE_WORD = {
  root: "Root cause",
  echo: "Effect",
  same: "same",
  "new-answer": "same ask · new answer",
} as const;

/**
 * The tree under the strip — the cause
 * («cause», the line its code changed on) and what follows from it («follows»).
 */
export const TREE = {
  cause: "cause",
  follows: "follows",
  changed: (line: number) => `its code changed: line ${line}`,
} as const;
/**
 * A data file's root — its keys with how many values each moves, the
 * line under what follows, and how it was found.
 */
export const FILE_WORDS = {
  keysTitle: "Keys of the file that move these values",
  note: (accepted: boolean) =>
    `their values come from the file — Twinfork swapped it in the branch and these moved with it${accepted ? " · accepted with it" : ""}`,
} as const;

/**
 * The one line under what follows from `cause`; «accepted with it» once the cause is accepted. One row is said in the singular.
 */
export const echoNote = (cause: string, rows: number, accepted: boolean): string =>
  `${
    rows === 1
      ? `no code of its own changed — it differs only because ${cause} does`
      : `no code of their own changed — they differ only because ${cause} does`
  }${accepted ? " · accepted with it" : ""}`;
/**
 * The line of pages a data item shows on,
 * under what follows from it on this page; an opened page is said with a ✓.
 */
export const SEEN_ON = {
  title: "Seen on",
  opened: "✓",
  /**
   * A page not opened that is the same page of another entity —
   * its chip's mark, and the one line under the chips that says what the mark means.
   */
  guess: "?",
  guessNote: "? — same page, not opened yet: not checked",
} as const;
/** A stretch that follows the broken one, for the package: «following the Root cause: …». */
export const FOLLOWS_ROOT = `following the ${ROLE_WORD.root}`;

/**
 * One sentence per verdict, without code. The input one goes on with what was asked, the unknown
 * one with why (`unknownSentence`).
 */
export const SENTENCE = {
  /** The words under the strip. */
  front:
    "The server sent the same data; the number broke on its way to the screen — in the component.",
  /**
   * A probable front root — a request above it answered differently, so «the
   * server sent the same» is not said; what is: the branch changed the component's own code, its input the same.
   */
  frontAbove:
    "The branch changed the component's own code, and its input was the same in both versions — the number broke in the component.",
  backend: "Same request, the server's response changed: it is the backend.",
  input: "The versions asked the server different things.",
  unknown: `${ROLE_WORD.root} unknown.`,
  /** «Noise · base answers differently each time». */
  noise: "base answers differently each time",
  /** A value the server made anew to the same request, the server untouched (src/data/server-made.ts). */
  made: "The server made this value anew; the branch did not change the server.",
} as const;

/**
 * A noise root — its evidence, its button and the list of the
 * project's noisy fields with the mark's way back.
 */
export const NOISE = {
  /** The evidence's second line under «GET /api/stats → visitors: 1 204, then 1 219». */
  evidenceNote: "on the same request to base",
  /** «visitors ≈ varies»: the server response of a noise root, in the strip's cell. */
  varies: (field: string) => `${field} ≈ varies`,
  button: "Always differs — don't compare",
  /** Over the button of a request's root whose values read as made up anew (`looksRandom`). */
  random:
    "Looks like a value the app makes up anew each time. If so, it is not the branch's doing — do not compare it.",
  /** The row under the list while the project has marked fields. */
  row: (n: number) => `${n} noisy ${plural(n, "field", "fields")} not compared`,
  link: "Noisy fields…",
  title: "Noisy fields",
  titleNote: "this project",
  lead: "Values that base answers differently each time. Twinfork does not compare them in any review.",
  marked: "marked by you",
  found: "found: differs on repeat",
  /** The field "" of the notation: the whole answer varies. */
  wholeAnswer: "(whole response)",
  unmark: "Unmark",
  /** Where the marks live, in the project (src/config/noise.ts writes it there). */
  file: ".twinfork/noise.json",
  /** The note under the list; the file's name is laid out apart (code). */
  savedIn: "Saved in",
  savedNote:
    "— applies to every review of this project. Found ones are re-checked against base on each review.",
  /** Nothing to show yet. */
  none: "No noisy fields yet: none marked, and base has answered every repeated request the same.",
  /** What base says differently when its page is opened again. */
  pageTitle: "Differs on every open · not compared",
  pageLine: "Base shows a new value each time this page opens.",
  pageThen: "then",
  pageMore: (n: number) => `+${n} more`,
  /** The row of such a value in «Noisy fields»: the page stands where a request stands. */
  pageRequest: (page: string) => `Page ${page}`,
  pageFound: "found: differs on every open",
  /** A value that changes on the page by itself in both versions — an animation, a timer (src/compare/self-change.ts). */
  itselfTitle: "Changes by itself · not compared",
  itselfLine:
    "This text changes on the page with no step — an animation or a timer. Base and branch both do it.",
  itselfFound: "found: changes by itself",
  /** A value the server made anew to the same request, the server untouched (src/data/server-made.ts). */
  madeTitle: "Server makes it anew · not compared",
  madeLine:
    "The same request got a new value from the server. The branch did not change the server.",
  /** The way back: the value is an item again, and the project keeps comparing it. */
  compareIt: "Compare it",
  /** The row of «Compare it» in «Noisy fields». */
  compared: "compared by you",
  madeFound: "found: the server makes it anew",
  madeRequest: "request",
} as const;

/**
 * One version asked the server again after the action and the other did not. The values of
 * the Request stretch — the strip's cell compares them (`legCell` of src/data/words.ts) — and the
 * words around them; «request only on base / in branch» as the backend part says a request one version made.
 */
export const ASKED_AGAIN = "requested again";
export const NOT_ASKED_AGAIN = "not requested again";
export const againOnly = (asked: "base" | "branch"): string =>
  `${ASKED_AGAIN} only ${asked === "base" ? "on base" : "in branch"}`;
/** The sentence of such a root: «… the branch did not request it again after the action; base did …». */
export const againSentence = (asked: "base" | "branch"): string => {
  const [did, not] = asked === "base" ? ["base", "the branch"] : ["the branch", "base"];
  return `Diverged in the frontend: ${not} did not request it again after the action; ${did} did, and the server's response had changed.`;
};

/** «Root cause unknown, because the page's requests are not visible: …» */
export const unknownSentence = (why: string): string =>
  `${ROLE_WORD.root} unknown, because ${why}.`;

/** An unknown root's place in the code: the front's change on the value's way, if the cause is there. */
export const IF_FRONT = `if the ${ROLE_WORD.root} is in the frontend`;

/** Why an answer has no value, in words (RequestFact.noValue). */
export const NO_VALUE_WORD = {
  "not-json": "not JSON",
  "too-large": "over the limit",
  unread: "not read",
} as const;

/** An answer cut to the limits of masking: the same as far as it was kept. */
export const CUT_WORD = "not read in full";

/**
 * A list of the answer cut at the limit: «compared: first 100 of 340 rows».
 */
export const cutRowsWord = (r: { kept: number; of: number }): string =>
  `compared: first ${r.kept} of ${r.of} rows`;

/** «3 requests». */
export const requestCount = (n: number): string => `${n} ${plural(n, "request", "requests")}`;

/**
 * The task line of an unknown root whose answer reads a table a step done in one version only wrote to (queue
 * 18-manual-check, r3): the response was seen, it came from another database. `why` — "click “Pay” — done in branch
 * only", `other` — the version that did not do the step.
 */
export const oneVersionTask = (why: string, other: "base" | "branch", rest: string): string =>
  `Twinfork saw the server's response, but ${why} and the versions' databases differ because of it, so the change may be that write, not the branch's code — repeat the step in ${other} or reset the databases to the point, then look at the item again; ${rest}`;

/** The stage line of an unknown root: no stretch named, and why (`why` — the one-version line, when that is the reason). */
export const unknownLegLine = (why?: string): string =>
  why ? `unknown — ${why}` : "unknown — Twinfork saw no server responses";

/** Why a root's verdict is unknown: the words of `DataRoot.noEvidence`. */
export const NO_EVIDENCE = {
  /** The agent saw requests to this machine's other ports: the app's API, past the proxy. */
  elsewhere: (n: number) =>
    `the page's requests are not visible: API on another port (${requestCount(n)}) — backend not observed`,
  /** Requests to other sites only (analytics, a remote API): none of the page's own was seen. */
  remote: (n: number) => `the page's requests are not visible: ${requestCount(n)} to other hosts`,
  /** An answer the page's code asked for had a body nobody read. */
  answer: (request: string, why: keyof typeof NO_VALUE_WORD) =>
    `server response not read: ${request} — ${NO_VALUE_WORD[why]}`,
  /** The page started requests whose answers the pair keeper did not give. */
  unread: (first: string, more: number) =>
    `the page's requests not read: ${first}${more ? ` and ${more} more` : ""}`,
  /** Requests were read, but none the value can be traced to. */
  untraced: "no requests found that the value was drawn from",
  /** An answer the chain's code asked for was cut to the limits: the same as far as it was read. */
  cut: (request: string) => `server response ${CUT_WORD}: ${request} — cut to the limits`,
  /**
   * A request of the chain, not the root's own file's, answered differently: the value may come from it — not «the server sent the same», and no place in the code.
   */
  differs: (request: string) =>
    `${request} answered differently — requested higher up the value's chain`,
  /** No request is tied to the chain (no debug sources, or fetched elsewhere), and one differs. */
  untied: (request: string) =>
    `the page's requests are not tied to the chain, and ${request} differs between the versions`,
  /** The page opened realtime channels or workers: data that came by them passed no proxy log. */
  channels: (n: number) =>
    `the page's data may come past the proxy: ${n} realtime ${plural(n, "channel", "channels")} (WebSocket, EventSource, worker)`,
  /** A Service Worker controls the page: its cache can answer without the server. */
  serviceWorker:
    "the page's data may come past the proxy: a Service Worker controls the page, and its cache can answer",
} as const;

/** «The versions asked the server different things: the branch request has status=approved.» */
export function inputSentence(
  asked: Array<{ what: string; base: string; branch: string }>,
): string {
  const said = asked.map((a) =>
    a.base === ABSENT
      ? `the branch request has ${a.what}=${a.branch}`
      : a.branch === ABSENT
        ? `the base request has ${a.what}=${a.base}`
        : `${a.what}: ${a.base} → ${a.branch}`,
  );
  return `The versions asked the server different things: ${said.join(", ")}.`;
}

/**
 * Which layer the Root cause is in, in a word — not its place (that is the code line): the item's
 * verdict as the panel and feedback.md say it. «unknown» is the verdict's own word;
 * the missing place in the code says «no code location» (`NO_CODE`) — the two are not to be mixed.
 */
export const ORIGIN_WORD = {
  front: "frontend",
  backend: "backend",
  input: "input",
  unknown: "unknown",
  noise: "noise",
  // A data file the branch changed — the values under it move with the file.
  file: "data file",
} as const;

/**
 * A verdict tied to the screen by the numbers alone (`DataRoot.byValue`): said with a caveat —
 * «Probably backend» and why, «matched by value, not by field name». The panel puts it for the
 * verdict's sentence, feedback.md before it.
 */
export const BY_VALUE = "matched by value, not by field name";
export const verdictWord = (verdict: keyof typeof ORIGIN_WORD, byValue?: boolean): string =>
  byValue ? `Probably ${ORIGIN_WORD[verdict]}` : ORIGIN_WORD[verdict];
/**
 * A front root under a request of its chain
 * answered differently, the branch having changed the root's own file — «GET /api/projects answered differently too —
 * only count, an item of its own».
 */
export const answeredAboveLine = ({ request, fields }: { request: string; fields: string[] }) =>
  `${request} answered differently too — only ${fields.join(", ")}, an item of its own`;
/** What makes a verdict probable, said after «Probably …»; null — the verdict is not probable. */
export const probableCaveat = (root: {
  byValue?: boolean;
  answeredAbove?: { request: string; fields: string[] };
}): string | null =>
  root.answeredAbove ? answeredAboveLine(root.answeredAbove) : root.byValue ? BY_VALUE : null;
/** «Probably backend · matched by value, not by field name»; another caveat — «Probably frontend · GET … answered …». */
export const probablyLine = (
  verdict: keyof typeof ORIGIN_WORD,
  caveat: string = BY_VALUE,
): string => `${verdictWord(verdict, true)} · ${caveat}`;

/**
 * The head of a data item — «Spent is
 * computed differently», no numbers (they are the strip's and the tree's). The frame shows a frontend root only; the
 * others say what is known of them: a backend root is computed differently too (by the server), of an unknown one
 * only that it differs, an input root's label already says what changed («List …: 4 rows → 2»), noise is nobody's.
 */
export const HEAD_TITLE = {
  front: (label: string) => `${label} is computed differently`,
  backend: (label: string) => `${label} is computed differently`,
  input: (label: string) => label,
  unknown: (label: string) => `${label} differs`,
  noise: (label: string) => label,
  file: (label: string) => `${label} drives these values`,
} as const satisfies Record<keyof typeof ORIGIN_WORD, (label: string) => string>;

/**
 * What the data item to come says while the page's
 * requests are read — the row of the numbers waiting for it (`checking` of src/compare/list.ts), in the list.
 */
export const CHECKING_WORDS = "Checking the page’s requests…";

/**
 * The first words of the line under the head («Root cause · BudgetSummary.tsx:24 · BudgetSummary»): an
 * unknown root says it is not known; noise is no Root cause (its line is «Noise · …»).
 */
export const HEAD_LEAD = {
  front: ROLE_WORD.root,
  backend: ROLE_WORD.root,
  input: ROLE_WORD.root,
  unknown: `${ROLE_WORD.root} unknown`,
  noise: null,
  file: ROLE_WORD.root,
} as const satisfies Record<keyof typeof ORIGIN_WORD, string | null>;

/** The stretches of the way, in order, and their names. */
export const LEGS = ["request", "response", "screen"] as const;
export const LEG_WORD = {
  request: "Request",
  response: "Server response",
  screen: "Screen",
} as const;

/**
 * Why there is no place in the code, one dictionary (the verdict's «Root cause unknown» is
 * another thing — `unknownSentence`). «no code location: …» + the reason.
 */
export const NO_CODE = {
  /** A production build: React has no debug sources. */
  prod: "no code location: React has no debug sources (production build)",
  /** A development build whose component has no source. */
  dev: "no code location: the component has no debug source",
  /** An unknown root, the front did not change and the server's answers were not seen. */
  noFrontChange:
    "no code location: the branch frontend did not change and Twinfork saw no server responses",
  /** An input root: what asked for it is in no line the branch changed. */
  input: "no code location: no line the branch changed was found behind this request",
  /** A noise root whose field the branch's server code does not touch. */
  noise: "no code location: base answers it so by itself, the branch did not change it",
  /**
   * A backend root without its verdict — the answer reads what a step done in one
   * version only wrote (`why` — the step's own words, ONE_VERSION.line).
   */
  oneVersion: (why: string) => `no code location: ${why}`,
} as const;

/** The head of an echo caption: a bar with no text, and a bar together with the percent it draws. */
export const BAR_WORD = "Bar";
export const BAR_AND_PERCENT = "Bar and percent";

/** «4 rows» — the rows of a list, for the headline «List “Expenses”: 4 rows → 2». */
export const rowsWord = (n: number): string => `${n} ${plural(n, "row", "rows")}`;

/** The headline of an input root with no rows to count: «POST /api sent a different body.aid». */
export const sentLabel = (request: string, what: string[]): string =>
  `${request} sent a different ${what.slice(0, 2).join(", ")}${what.length > 2 ? ` and ${what.length - 2} more` : ""}`;

/** The headline of an input root whose rows went from `base` to `branch`. */
export const rowsLabel = (list: string, base: number, branch: number): string =>
  `${list}: ${rowsWord(base)} → ${branch}`;

/** «apps/web/src/lib/money.ts:26–28», a single line without a range. */
export const placeText = (c: { file: string; line: number; endLine?: number }): string =>
  `${c.file}:${c.line}${c.endLine && c.endLine !== c.line ? `–${c.endLine}` : ""}`;

/** «Spent: $3,924.24 → $3,444.24». The panel and feedback.md write a pair this way. */
export const pairText = (v: PairedValue): string => `${v.what}: ${v.base} → ${v.branch}`;

/**
 * A pair in the chain: an input that stayed the same says so instead of an arrow between two equal
 * numbers. The panel and feedback.md write the chain this way (the panel strikes the old number).
 */
export const chainPairText = (v: PairedValue): string =>
  v.base === v.branch ? `${v.what}: ${v.base} — same in both` : pairText(v);

/**
 * The band «Data» over the canvas
 * — the line of code the value came from, the request and the server's answer base → branch row by row, what of it is on
 * screen. The view of the advanced reader; the panel stays the short one.
 */
export const DATA_BAND = {
  button: "Data",
  code: "Code — the cause",
  lines: (n: number) => (n === 1 ? "1 line" : `${n} lines`),
  noCode: "no place in the code",
  request: "Request",
  response: "Server response",
  rows: (base: number, branch: number) => `items ${base} → ${branch}`,
  both: "both",
  baseOnly: "base only",
  branchOnly: "branch only",
  /** An input root: what differs is what was sent, and nothing on screen comes of it. */
  sent: "What each version sent",
  sameOnScreen: "same on screen",
  noList: "The answers hold no list to compare.",
  nothingOnScreen: "Nothing on the screen differs because of it.",
  sameRequest: (request: string) => `Request the same: ${request}`,
  fedBy: "The server sent the same:",
  noRequest: "No request is tied to this value.",
  screen: "On screen",
  onScreen: (n: number) => `${n} on screen`,
  notDrawn: "No page opened draws this field. Another client of the API may read it.",
  notDrawnHead: "not drawn on any page opened",
  more: (n: number) => `${n} more rows`,
  walk: "J / K — values · the canvas lights the row",
  reading: "Reading the code…",
} as const;

/**
 * A data item whose change shows in several rows of a list — the explanation made from its chain (no model), the
 * exemplar row, the chips of the other rows, what follows in no row.
 */
export const DATA_ROWS = {
  /** A backend root: «The server now sends another spentCents for 2 of 3 rows; in each, Spent, Bar and percent follow it». */
  server: (field: string, n: number, of: number, effects: readonly string[]) =>
    `The server now sends another ${field} for ${n}${of > n ? ` of ${of}` : ""} rows${
      effects.length
        ? `; in each, ${listed(effects)} follow it — their own code did not change`
        : ""
    }.`,
  /** A root of the screen: «Percent counts it differently in each of 2 rows». */
  screen: (name: string, n: number, effects: readonly string[]) =>
    `${name} counts it differently in each of ${n} rows${
      effects.length ? `; ${listed(effects)} follow it` : ""
    }.`,
  exemplar: (entity: string) => `exemplar · ${entity}`,
  cause: (field: string) => `server · ${field}`,
  like: "like it",
  same: "same",
  back: (n: number) => `all ${n} rows`,
  rest: (cause: string) => `In no row of its own — follows ${cause} too, accepted with it.`,
} as const;

/** «“Spent” and “Bar and percent”»: each field quoted — a label of its own may hold «and». */
function listed(words: readonly string[]): string {
  const w = [...new Set(words)].map((x) => `“${x}”`);
  return w.length < 2 ? (w[0] ?? "") : `${w.slice(0, -1).join(", ")} and ${w.at(-1)}`;
}
