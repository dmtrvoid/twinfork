// `login: null` in the config and a sign-in page in both versions — the screen says
// that the pages behind it are not compared, and how the config signs in. Whether a page IS a sign-in page is read here,
// off the snapshot (the agent's own login reads the DOM; this reads what the portal already has).
//
// The rule is kept narrow: exactly one visible password field, not marked `new-password`, and a visible user field beside
// it. A settings page with «change password» (two or three password fields), a sign-up form (a password and its
// confirmation) and a «confirm with your password» box (no user field) are not sign-in pages: the banner says «pages behind
// it are not compared», and over such a page that would be false. A page this does not recognise says nothing, as before.
import type { Snapshot } from "./protocol.js";

const USER_TYPES = new Set(["text", "email", "tel", "search", ""]);

export function signInPage(snapshot: Snapshot | null | undefined): boolean {
  if (!snapshot) return false;
  const fields = snapshot.nodes.filter((n) => n.tag === "input" && n.visible);
  const passwords = fields.filter((n) => n.attrs.type?.toLowerCase() === "password");
  const [only] = passwords;
  if (passwords.length !== 1 || !only) return false;
  if (only.attrs.autocomplete?.toLowerCase().split(/\s+/).includes("new-password")) return false;
  return fields.some((n) => USER_TYPES.has((n.attrs.type ?? "text").toLowerCase()));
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
  if (!snapshot) return false;
  const visible = snapshot.nodes.filter((n) => n.visible);
  const passwords = visible.filter(
    (n) => n.tag === "input" && n.attrs.type?.toLowerCase() === "password",
  );
  const [only] = passwords;
  if (passwords.length !== 1 || !only) return false;
  if (only.attrs.autocomplete?.toLowerCase().split(/\s+/).includes("new-password")) return false;
  const controls = visible.filter(
    (n) =>
      CONTROL_TAGS.has(n.tag) || (n.tag === "input" && n.attrs.type?.toLowerCase() !== "hidden"),
  );
  return controls.length <= GATE_CONTROLS_MAX;
}
