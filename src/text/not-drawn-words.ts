// The words of a page a version did not draw (`PageState` «not-drawn»): blank, under its dev server's error overlay, on a
// sign-in page where the app should be, or under the app's own printed error. A leaf without imports: the shape of
// `Broken` (compare/protocol.ts) and the sides are restated here, as the words need them.

type Side = "base" | "branch";
type OverlayBy = "vite" | "webpack" | "next";
type Broken =
  | { how: "blank"; message?: string }
  | { how: "overlay"; by: OverlayBy; message?: string }
  | { how: "error"; message: string }
  | { how: "signin" };

const TOOL: Record<OverlayBy, string> = { vite: "Vite", webpack: "Webpack", next: "Next.js" };

type NotDrawn = Partial<Record<Side, Broken>>;

/** «Branch», «Base», «Both versions». */
const whose = (d: NotDrawn) => (d.base && d.branch ? "Both versions" : d.base ? "Base" : "Branch");

/** The banner's title: what is on screen instead of the page. */
export function notDrawnTitle(d: NotDrawn): string {
  const sides = [d.base, d.branch].filter((b): b is Broken => !!b);
  const signin = sides.some((b) => b.how === "signin");
  const error = sides.some((b) => b.how === "overlay" || b.how === "error");
  const blank = sides.some((b) => b.how === "blank");
  const both = sides.length === 2;
  if (signin && (error || blank)) return "Neither version shows the app's page";
  if (signin) return `${whose(d)} ${both ? "stand" : "stands"} on a sign-in page, not the app`;
  if (error && blank) return "Neither version drew this page";
  if (error) return `${whose(d)} ${both ? "show" : "shows"} an error instead of the page`;
  return `${whose(d)} ${both ? "show" : "shows"} a blank page`;
}

/** One version's line: how it failed, in the dev server's or the page's words. */
export function notDrawnLine(side: Side, b: Broken): string {
  const who = side === "base" ? "Base" : "Branch";
  if (b.how === "signin")
    return `${who}: a sign-in form stands where the app should be — a password field and next to nothing else.`;
  if (b.how === "error") return `${who}: the page prints its own uncaught error: «${b.message}».`;
  const what =
    b.how === "overlay"
      ? `${TOOL[b.by]}'s error overlay covers the page`
      : "nothing is drawn — no text, no image, no control";
  const why = b.message
    ? b.how === "overlay"
      ? `: «${b.message}»`
      : `. Last page error: «${b.message}»`
    : "";
  return `${who}: ${what}${why}.`;
}

const NOT_COMPARED = "no page element is listed and its files are not counted as compared";
const COMPILING = "if a dev server is still compiling, wait: the page redraws by itself";

/** The same failure in both: the same way, in the same words (or none). */
const sameFailure = (a: Broken, b: Broken): boolean =>
  a.how === b.how &&
  (a.how !== "overlay" || (b.how === "overlay" && a.by === b.by)) &&
  messageOf(a) === messageOf(b);

const messageOf = (b: Broken): string => ("message" in b ? (b.message ?? "") : "");

/**
 * What follows for the review: the server answered, the page did not draw — nothing on it is compared. Who to send it to
 * depends on which version failed: «Send the branch back» only when base drew the page and the branch did not. The same
 * failure in both is the project's run, not the branch («X is not defined» in both, and the branch was
 * sent back).
 */
function failedTail(d: NotDrawn): string {
  if (d.base && d.branch)
    return sameFailure(d.base, d.branch)
      ? `Both versions fail the same way, so the project does not run here (an env variable, a service, a build step) — not the branch: ${NOT_COMPARED}. Fix the run, or ${COMPILING}.`
      : `Both versions fail, each its own way: base fails too, so the run is broken here, and the branch's own error may still be its. ${cap(NOT_COMPARED)}.`;
  if (d.base)
    return `The server answers, but base did not draw this page and the branch did: ${NOT_COMPARED}. The branch is not what broke it — look at its page by eye; ${COMPILING}.`;
  return `The server answers, but the page did not draw: ${NOT_COMPARED}. Send the branch back — or, ${COMPILING}.`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The tail when a version stands on a sign-in page: the test user is not in there, a reload alone does not change that. */
export const SIGNIN_TAIL =
  "The page behind the form is not seen: no page element is listed and its files are not counted as compared. Sign that version in (`login:` in the Twinfork config, or a seed that signs the test user in), then reload both.";

/** The banner's last paragraph: for a sign-in page the way in, else what follows for the review. */
export const notDrawnTail = (d: NotDrawn): string =>
  d.base?.how === "signin" || d.branch?.how === "signin" ? SIGNIN_TAIL : failedTail(d);

/** The list's line in place of the items. */
export const notDrawnList = (d: NotDrawn): string =>
  `${notDrawnTitle(d)} — nothing here is compared.`;

/** Under «Capturing pages…»: a version still loading has drawn nothing yet (a dev server compiling the page). */
export const notDrawnYet = (d: NotDrawn): string =>
  `${whose(d)} ${d.base && d.branch ? "have" : "has"} drawn nothing on this page yet — still loading (a dev server may be compiling it).`;

/** The toolbar's chip of the page state. */
export const NOT_DRAWN_CHIP = "not drawn";
