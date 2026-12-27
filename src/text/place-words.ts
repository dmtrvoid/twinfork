// What the card says of where a change shows — its places (an address template, a dialog), the records Twinfork knows of them,
// the search for the record it shows on — and of the ladder of a change nobody has seen yet (src/portal/app/compare/ladder.ts).
// No imports: the tutorial (plain Node) reads this file as it is.
const counted = (n: number, one: string, many: string): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const quoted = (text: string): string => `“${text}”`;

/** Why the code does not tell where a change shows (`Untold`, src/branchmap/edit-places.ts). */
const UNTOLD: Record<string, string> = {
  "no-routes": "the app names no address Twinfork reads",
  computed: "its address is made as the app runs",
  server: "it is the server's work, and no page Twinfork reads asks for it",
  database: "it is in the database",
  unworn: "no element was found to take this style",
  unused: "nothing in the app leads to this code",
  unread: "its pages are in a language Twinfork does not read",
  setup: "it is the app's packages or settings",
};

/** Why a button is the person's to press (`Kept`, src/places/press.ts). */
const KEPT: Record<string, string> = {
  writes: "writes to the server",
  asks: "asks to confirm",
  leaves: "opens another page",
  "signs-out": "signs out",
};

export const PLACE_WORDS = {
  where: (n: number): string => `Where · ${counted(n, "place", "places")}`,
  /** Records of a place Twinfork knows by links — not the database's count. */
  known: (n: number): string => `${n.toLocaleString("en-US")} known`,
  /** A dialog: its words, else none written. */
  dialog: (name: string | null): string => (name ? `“${name}” dialog` : "A dialog"),
  noAddress: (page: string): string => `no address · opens on ${page}`,
  /** A place named by its address: «Project page», «Project report». */
  page: (noun: string, rest: string): string => `${noun} ${rest}`,
  everywhere: "Above every page: any page shows it",
  untold: (why: readonly string[]): string =>
    `Where it shows, the code does not say: ${why.map((w) => UNTOLD[w] ?? w).join("; ")}`,
  /** The person's screen showed it there: the one «shown». */
  shownOn: (text: string): string => `✓ shown on ${quoted(text)}`,
  /** The person opened a record of it in both versions and it was not there. */
  notOn: (text: string): string => `not on ${quoted(text)} — may show only on some`,
  notOpened: "not opened",
  /** The same, where the card's own line names the page already. */
  openedNotThere: "opened, not there",
  /** Its address does something as it opens: Twinfork does not open it by itself. */
  acts: "Twinfork does not open it by itself: the page acts as it opens",
  /** The walk by the app's buttons. */
  somewhere: "Where",
  pressing: (tried: number): string =>
    `Looking for it by clicks, out of sight · ${tried.toLocaleString("en-US")} tried`,
  wayHere: "How to get here",
  wayThere: "How to get there",
  /** «/stats → Reset stats»: from the app's first page the address goes without saying. */
  way: (path: string, names: readonly string[]): string =>
    [...(path === "/" ? [] : [path]), ...names].join(" → "),
  kept: (name: string, why: string): string =>
    `“${name}” ${KEPT[why] ?? "may change something"}: Twinfork does not press it by itself.`,
  looking: (looked: number, known: number): string =>
    `Looking through ${looked} of ${known.toLocaleString("en-US")} in both versions…`,
  /** What the search found is no «shown»: the person has not seen it. */
  found: (looked: number, known: number, shows: number, first: string): string =>
    `Looked through ${looked} of ${known.toLocaleString("en-US")} · shows on ${shows}, e.g. ${quoted(first)}`,
  maybe: (text: string): string =>
    `Something differs on ${quoted(text)} — this change or another, the code does not say`,
  /** The search ended and not one record of it opened (each one wrote, asked to sign in…): nothing was looked through. */
  noneOpened: (known: number): string =>
    `Not one of ${known.toLocaleString("en-US")} could be opened`,
  missed: (looked: number, known: number): string =>
    `Not found in ${looked} of ${known.toLocaleString("en-US")} looked through`,
  stopped: (looked: number, known: number): string =>
    `Stopped after ${looked} of ${known.toLocaleString("en-US")}`,
  noRecords: "No link to a record of it was seen yet — open one yourself",
  tabs: "its records have tabs Twinfork does not press — not found there means less",
  open: (text: string): string => `Open ${quoted(text)}`,
  lookFurther: "Look further",
  lookFor: (known: number): string =>
    known > 1 ? `Look through ${known.toLocaleString("en-US")} known` : "Look for it",
  stop: "Stop",
} as const;

/** The card of a change nothing of which was seen, rung by rung (src/portal/app/compare/ladder.ts). */
export const LADDER_WORDS = {
  nothingVisible: "Nothing of it is visible yet.",
  /** Rung 0, «changes nothing»: where Twinfork looked, and what it did not find there. */
  nowhere: (how: "code" | "style", files?: number): string =>
    `Twinfork looked through ${files ? `the app's code, ${counted(files, "file", "files")}` : "the app's code"}: ${how === "style" ? "no element is given this style" : "nothing calls it"}.`,
  /** The same, short: the line under its name in the list. */
  nowhereLine: (how: "code" | "style"): string =>
    how === "style"
      ? "No element is given this style, as far as the code says"
      : "Nothing calls it, as far as the code says",
  /** What the look cannot see: a name made as the app runs. */
  nowhereCaution: (how: "code" | "style"): string =>
    `A ${how === "style" ? "class" : "name"} made up as the app runs is not seen: if it is used that way, leave it.`,
  /** The remark that asks the agent about it, in feedback.md. */
  nowhereNote: (label: string, how: "code" | "style"): string =>
    `“${label}” changes nothing: ${how === "style" ? "no element of the app is given this style" : "nothing in the app calls this code"}, as far as its code says. Use it where it was meant for, or remove it.`,
  /** Rung 1: the tests of both versions confirm a refactoring. */
  tested: "Code changed, the tests say the same",
  /** «Reach»: another change of the branch may be what they differ by. */
  testsDiffer: (files: readonly string[]): string =>
    `Tests that reach its code give another result in the branch: ${files.join(", ")}.`,
  testsRunning: "The tests of base run now — what they say of it comes when they end.",
  /** The scenario played and the change's code did not run in it. */
  missed: (name: string): string =>
    `The agent's scenario “${name}” was played: this change's code did not run in it.`,
  /** Rung 2: the remark that asks the agent to show it, or to say why it cannot be shown: for feedback.md. */
  askNote: (label: string): string =>
    `Nothing of “${label}” is visible on the pages Twinfork opened. Add a scenario to .twinfork/scenarios/ that shows it — the steps to it, a \`data\` step for the rows it needs, an \`answer\` step for a server's answer —, or say why it cannot be shown. If it is a refactoring, add a test that reaches the changed code and passes on the base version too.`,
  askFixNote: (label: string, name: string): string =>
    `The scenario “${name}” was played in both versions, and the code of “${label}” did not run in it. Fix the scenario so that it reaches this change: the steps, the rows of data it needs (a \`data\` step), the server's answer (an \`answer\` step); or say why it cannot be shown.`,
  /** The same rung on a reason of the branch: its own steps are missing, or stop on the way. */
  askShow: "Ask the agent to show it",
  askedShow: "Asked the agent to show it: it plays by itself with the agent's next commit.",
  askShowNote:
    "It has no steps to reach it, so the person cannot see it. Add a `scenario` to this reason in .twinfork/reasons.json: the steps to it from the app's first screen, a `data` step for the rows it needs, and `look` — the element to look at; or say why it cannot be shown. If it is a refactoring, add a test that reaches the changed code and passes on the base version too.",
  askShowFixNote: (why: string): string =>
    `Its steps were played and did not reach it: ${why}. Fix the \`scenario\` of this reason in .twinfork/reasons.json, then check it with \`npx --no-install twinfork replay --reasons\`.`,
  /** Rung 3: no agent. */
  noAgent:
    "No agent works on this branch. Show the way yourself, or connect the agent — it adds a scenario for every change you cannot see.",
  connect: "How to connect an agent",
  /** The agent's own word: an explanation, not a proof. */
  agentSays: (why: string): string => `The agent calls it a refactoring: “${why}”.`,
  noTest: "No test reaches this file.",
} as const;
