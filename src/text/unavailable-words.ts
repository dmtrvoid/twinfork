// The words of the banner «version not responding» over the compare screen's site.
// A leaf: plain strings and functions over strings and numbers; the screen (Banners.tsx) decides
// which banner it is and renders the pieces — `code` in the monospace font, `strong` in bold.

/** A piece of a sentence: plain text, a name in the monospace font, or a bold phrase. */
export type Piece = string | { code: string } | { strong: string };

export const PAUSED = "Comparison paused";

/**
 * Both versions silent or down
 * on this page — in the place where the empty list says «Nothing differs on this page», what it really is.
 */
export const PAGE_NOT_OPENED = "This page did not open here — nothing on it was compared.";

/**
 * The config has `login: null` and
 * both versions ask to sign in — the banner over the site, and what it says while the person signs in in a window of its own.
 * The password is not asked here and not kept: it is typed there, to the app.
 */
export const SIGN_IN = {
  title: "This app is behind a sign-in Twinfork cannot do by itself",
  body: [
    "The agent could not make a sign-in for it. Sign in once, in each version: Twinfork keeps it until this review ends. ",
    { strong: "Pages behind it are not compared yet." },
  ] satisfies Piece[],
  button: "Sign in myself",
  now: (side: "base" | "branch") =>
    `Sign in to ${side === "base" ? "Before" : "After"}, in the window that opened`,
  next: "After comes next. Twinfork does not see or keep what you type there.",
  last: "This is the last one. Twinfork does not see or keep what you type there.",
  blocked: "Your browser did not open the window",
  unblock: "Allow pop-ups for this page, then open it again.",
  again: "Open the window again",
  cancel: "Cancel",
} as const;

/** The banner's buttons. */
export const UNAVAILABLE_BUTTON = {
  status: "Environment status",
  /** «Open web log»: the name goes between `log` and `logTail`. */
  log: "Open",
  logTail: "log",
  reload: "Reload",
  restart: "Restart",
  start: "Start",
} as const;

/** «base», «base and branch»: the versions a banner (or the panel's row) is about. */
export const who = (sides: string[]) => sides.join(" and ");
/** The words after the versions: «not responding», «silent» — the same for one and for two. */
export const notAnsweringVerb = (_n: number) => "not responding";
export const silentVerb = (_n: number) => "silent";

/** «base not responding: » — the start of the title of versions that do not answer. */
const notAnswering = (sides: string[]) => `${who(sides)} ${notAnsweringVerb(sides.length)}: `;

/** The proxy's own 502 page: the version's server took no connection. */
export function downTitle(sides: string[], service: string, status: number): Piece[] {
  const tail = status === 502 ? " refuses connections (502)" : ` did not answer (${status})`;
  return [`${notAnswering(sides)}server `, { code: service }, tail];
}

/** The error's code (`ECONNREFUSED`): what two versions down for the same reason share. */
export const errorCode = (error: string) => /\bE[A-Z]{3,}\b/.exec(error)?.[0] ?? error;

/** One version: the proxy's error as it is; both: its code (their ports differ), full ones in the logs. */
export function downBody(sides: string[], errors: string[]): Piece[] {
  const refused = errors.some((e) => e.includes("ECONNREFUSED"));
  const many = sides.length > 1;
  const said = many ? [...new Set(errors.map(errorCode))].join(", ") : (errors[0] ?? "");
  return [
    many
      ? "The proxies of both versions opened the page and got "
      : `The ${sides[0]} proxy opened the page and got `,
    { code: said },
    refused
      ? many
        ? " — the service processes are not listening on the port. "
        : " — the service process is not listening on the port. "
      : ". ",
    { strong: `${PAUSED}:` },
    ` items stay as they were until ${many ? "both versions respond" : `${sides[0]} responds`}.`,
  ];
}

/** The keeper's event: a service of the version exited, or another step of it failed. */
export function failedTitle(sides: string[], service: string | null, step: string): Piece[] {
  return service
    ? [`${notAnswering(sides)}service `, { code: service }, " exited"]
    : [`${notAnswering(sides)}step “${step}” failed`];
}

export function failedBody(error: string | null): Piece[] {
  return [
    error ? `Twinfork daemon: “${error}”. ` : "",
    "Until the review starts again, neither version opens new pages. ",
    { strong: `${PAUSED}.` },
  ];
}

/** The document loaded and its agent said nothing for `seconds`. */
export const silentTitle = (sides: string[], seconds: number): Piece[] => [
  `${who(sides)} ${silentVerb(sides.length)} for ${seconds} s: the Twinfork script did not start in the page`,
];

/**
 * Why, by what the proxy last gave the page (`silentReason` of src/compare/answering.ts); null —
 * the proxy has not been asked yet.
 */
export type SilentWhy =
  | { why: "csp"; status: number; type: string }
  | { why: "not-html"; status: number; type: string }
  | { why: "no-start" }
  | { why: "unseen" };

export function silentBody(reason: SilentWhy | null): Piece[] {
  const paused = { strong: `${PAUSED}.` };
  const maybe = "Possible reason: ";
  if (!reason) return [paused];
  switch (reason.why) {
    case "csp":
      return [
        maybe,
        { strong: "the page's CSP does not allow the Twinfork script" },
        ` (response ${reason.status} ${reason.type}). Twinfork does not change the project's policy. `,
        paused,
      ];
    case "not-html":
      return [
        maybe,
        { strong: "the server sent non-HTML: " },
        { code: reason.type || "no type" },
        `, ${reason.status} — the script is injected into HTML pages only. `,
        paused,
      ];
    case "no-start":
      return [
        maybe,
        { strong: "script injected but did not start" },
        " — a script error on the page? ",
        paused,
      ];
    case "unseen":
      return [
        maybe,
        { strong: "the proxy never saw this page" },
        " — did the frame go to another URL? ",
        paused,
      ];
  }
}

/** Stopped by hand on the status screen: no error, nothing to diagnose. */
export const STOPPED_TITLE = "Review stopped";
export const stoppedBody = (): Piece[] => [
  { strong: `${PAUSED}:` },
  " items stay as they were until the review is started again.",
];

/** The pair restarts: on a new commit of the branch — `sha`, by hand — null. */
export function restartTitle(sha: string | null): Piece[] {
  return sha
    ? ["Versions restarting: new branch commit ", { code: sha.slice(0, 7) }]
    : ["Versions restarting"];
}

/** «base — start servers»: where a version's restart is; null — it is through. */
export const restartSide = (side: string, step: string | null) => `${side} — ${step ?? "ready"}`;

export const RESTART_TAIL =
  "The site below is as it was before the restart. The list and highlights return once both versions respond.";

/** The panel's row under «Comparison paused»: who does not answer, and what the list does. */
export const pausedLine = (subject: string) =>
  `${subject} — the list does not change until both versions respond.`;

/**
 * While neither version answers
 * nothing is accepted — the row's second sentence, and the button's hint.
 */
export const PAUSED_ACCEPT = "Nothing can be accepted meanwhile.";
export const PAUSED_ACCEPT_HINT =
  "Comparison paused: neither version responds, so nothing can be accepted. Comments can be written.";

/** The merge dialog of a paused comparison — the question, and the reason in its box. */
export const PAUSED_MERGE_TITLE = "Merge while the comparison is paused?";
export const pausedMergeReason = (subject: string) =>
  `${PAUSED}: ${subject} — nothing has been compared since.`;
export const RESTARTING = "versions restarting";

/**
 * The keeper removed the review while its screen was open — the frames are let go
 * («Remove review», «Start review»; the word «pair» is not shown).
 */
export const REMOVED_TITLE = "Review removed";
export const REMOVED_BODY = (restore: string): Piece[] => [
  "Both versions stopped; their databases and worktrees are deleted, so the site here is closed. The branch itself stays; item decisions are archived. “Start review” in the branch list begins without them — to get them back, run ",
  { code: restore },
  " instead.",
];
/** The same after «Discard branch» (its title is the dialog's): the branch went too. */
export const DISCARDED_BODY =
  "Both versions stopped; the branch, the databases and the worktrees are deleted, so the site here is closed. Nothing went into main.";
