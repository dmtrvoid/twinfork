// `login: null` in the config and a sign-in page in both versions — the screen says
// that the pages behind it are not compared, and how the config signs in. Whether a page IS a sign-in page is read here,
// off the snapshot (the agent's own login reads the DOM; this reads what the portal already has).
//
// The rule is kept narrow: exactly one visible password field, not marked `new-password`, and a visible user field beside
// it. A settings page with «change password» (two or three password fields), a sign-up form (a password and its
// confirmation) and a «confirm with your password» box (no user field) are not sign-in pages: the banner says «pages behind
// it are not compared», and over such a page that would be false. A page this does not recognise says nothing, as before.
import type { Snapshot } from "./protocol.js";

/** An `<input>` of a page, as either reader has it: a node of a snapshot, or a tag of a server's HTML. */
export interface InputField {
  type?: string;
  autocomplete?: string;
  visible: boolean;
}

const USER_TYPES = new Set(["text", "email", "tel", "search", ""]);

/** Exactly one visible password field, and it is not for a new password. */
function onePassword(fields: readonly InputField[]): boolean {
  const passwords = fields.filter((f) => f.visible && f.type?.toLowerCase() === "password");
  const [only] = passwords;
  if (passwords.length !== 1 || !only) return false;
  return !only.autocomplete?.toLowerCase().split(/\s+/).includes("new-password");
}

/**
 * The rule itself, over the input fields of a page. Two readers: the snapshot (`signInPage`) and the HTML a version's
 * server answers, before any page is opened (`signInHtml`, src/web-service.ts).
 */
export const signInFields = (fields: readonly InputField[]): boolean =>
  onePassword(fields) &&
  fields.some((f) => f.visible && USER_TYPES.has((f.type ?? "text").toLowerCase()));

const inputsOf = (snapshot: Snapshot): InputField[] =>
  snapshot.nodes
    .filter((n) => n.tag === "input")
    .map((n) => ({ type: n.attrs.type, autocomplete: n.attrs.autocomplete, visible: n.visible }));

export function signInPage(snapshot: Snapshot | null | undefined): boolean {
  return !!snapshot && signInFields(inputsOf(snapshot));
}

const CONTROL_TAGS = new Set(["a", "button", "select", "textarea"]);
/** At most this many controls on a page for the form to be all of it. */
const GATE_CONTROLS_MAX = 8;

/**
 * A sign-in form where the app should be (e.g. base on a «Sign in to this instance» page — a password and a
 * button, no user field — where the other version drew the budget): the only visible password field (not `new-password`)
 * of a page that has next to nothing else — at most `GATE_CONTROLS_MAX` controls, a user field or none. The sparse page is
 * what tells it from a «confirm with your password» box or a sign-in widget in the middle of an app. Read when a version
 * is on it and the other is not: a page the review cannot see behind (`diffSnapshots`).
 */
export function signInGate(snapshot: Snapshot | null | undefined): boolean {
  if (!snapshot || !onePassword(inputsOf(snapshot))) return false;
  const visible = snapshot.nodes.filter((n) => n.visible);
  const controls = visible.filter(
    (n) =>
      CONTROL_TAGS.has(n.tag) || (n.tag === "input" && n.attrs.type?.toLowerCase() !== "hidden"),
  );
  return controls.length <= GATE_CONTROLS_MAX;
}

/** The page at `pathname` + `hash` is the sign-in page of the config. A hash router's (`/#/login`) is in the fragment, its query there too. */
export function isLoginPage(login: { path: string }, pathname: string, hash: string): boolean {
  const [path = "", route] = login.path.split("#");
  if (bare(pathname) !== bare(path || "/")) return false;
  return route === undefined || bare(hash.slice(1).split("?")[0] ?? "") === bare(route);
}

/** An address without what changes nothing in it: a slash at its end, an empty fragment (`/#/` is `/`). */
export const bare = (address: string) => address.replace(/#\/?$/, "").replace(/(.)\/$/, "$1");
