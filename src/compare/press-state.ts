// What a click leaves on the pressed element itself — the focus ring, a ripple, `cdk-focused`, `--active` — is the state of
// the press, not an edit of the branch: the version the person clicked in has the real focus, the other one has a repeat
// of the click (stand-in.ts holds its focus), and the two classes differ by the way the click was done. A difference of
// classes alone, at the pressed control (its element, what is inside it, what stands between the two), proves nothing of
// the click: `NoEffectProof` does not take it as «the screen shows something new». Pure: nodes and diff items in, a verdict out.
import type { Side } from "../types.js";
import type { SnapNode } from "./protocol.js";
import type { DiffItem } from "./types.js";

/** The tags and roles of a control that a press lands on. */
const CONTROL_TAGS = new Set(["button", "a", "summary", "label", "select", "input"]);
const CONTROL_ROLES = new Set([
  "button",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "tab",
  "option",
  "checkbox",
  "radio",
  "switch",
]);

const isControl = (n: SnapNode): boolean =>
  CONTROL_TAGS.has(n.tag) || (!!n.role && CONTROL_ROLES.has(n.role));

/**
 * The nodes a press at `target` can leave its state on: the nearest control from the target up (the target itself if it
 * is none) with everything inside it, and the ancestors between that control and the target.
 */
export function pressScope(nodes: readonly SnapNode[], target: number): Set<number> {
  let root = target;
  for (let i = target; i >= 0 && nodes[i]; i = nodes[i]?.parent ?? -1) {
    if (isControl(nodes[i] as SnapNode)) {
      root = i;
      break;
    }
  }
  const scope = new Set<number>();
  for (let i = 0; i < nodes.length; i++)
    for (let a = i; a >= 0 && nodes[a]; a = nodes[a]?.parent ?? -1)
      if (a === root) {
        scope.add(i);
        break;
      }
  return scope;
}

/** Nothing of the item differs but classes. */
export function classOnly(it: DiffItem): boolean {
  if (it.kind === "added" || it.kind === "removed") return false;
  const own = it.changes.length > 0 && it.changes.every((c) => c.field === "class");
  if (it.children?.length) return it.children.every(classOnly) && (own || !it.changes.length);
  return own;
}

/** The scope of each version (`pressScope` of the target's node there); absent — the target is not found in that version. */
export type PressScopes = Partial<Record<Side, Set<number>>>;

/** The item is a state of the press: only classes differ, and its element is in the pressed control in every version it is in. */
export function isPressState(it: DiffItem, scopes: PressScopes): boolean {
  if (!classOnly(it)) return false;
  const at: Array<[Side, number]> = [];
  if (it.base !== undefined) at.push(["base", it.base]);
  if (it.branch !== undefined) at.push(["branch", it.branch]);
  return at.length > 0 && at.every(([side, i]) => scopes[side]?.has(i) === true);
}
