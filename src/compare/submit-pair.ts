// A click on a form's submit button is repeated by a pair found by structure alone — a
// renamed button, «Submit review» → «Post review» — when the form is one and the same in both versions and the button is its
// only submit. The one weakening of «a pair by structure is no reason to press»: everything else that acts
// in the other version goes by what surely names the element (`sameControl`). Not sure of anything here — not pressed.
//
// The form is one and the same: the diff paired the two, no other form of either page answers to the same description, the
// versions stand on one address, and
//  - what it sends is the same: method and address (the button's `formmethod` / `formaction` over the form's), the button's
//    own name and value, the hidden fields with their values (a secret's value is not in a snapshot: its name is);
//  - its fields are the same, in order: tag, type, name;
//  - it is named by the same thing: a testid, id or name of its own; or an address written in both; or, for a form named by
//    neither (a React form), its anchor is the same — the same place among the page's forms — and a field a person fills
//    is the same control by a key or the words of its label («Rating»; «Your name» became «Name», «Review» has a counter
//    in its label now). A testid, id or name that differs — another form.
// The one submit: no other button of the form sends it, a disabled or a hidden one included, whether it stands inside the
// form or is joined to it by `form=`. A button whose form cannot be told (a generated id) could be one: not pressed.
// The page may have moved on since its snapshot: the version's agent looks again as it presses — the only submit of its form,
// and not disabled (`isOnlySubmit`, src/agent/dom.ts).
import { type Anchor, type AnchorIndex, anchorKey, IDENTITY, TIERS } from "./anchor.js";
import type { SnapNode, Snapshot } from "./protocol.js";

/** A version's page, and its node the diff paired with a node of the other version's page. */
export interface SubmitPage {
  snapshot: Pick<Snapshot, "nodes" | "path" | "truncated">;
  index: AnchorIndex;
  pairOf(i: number): number | null;
}

/** Input types that are buttons: they hold no value a person sets. */
const BUTTON_INPUTS = new Set(["submit", "image", "reset", "button"]);

const lower = (s: string | undefined) => (s ?? "").trim().toLowerCase();
const isCustom = (x: SnapNode) => x.tag.includes("-");

/** A node that submits its form when clicked, as HTML says it — `type` missing or unknown on a button is «submit». */
function submits(x: SnapNode): boolean {
  const type = lower(x.attrs.type);
  if (x.tag === "button") {
    if (type === "reset" || type === "button") return false;
    // No known type, and a command of its own: not a submit button.
    return type === "submit" || !("command" in x.attrs || "commandfor" in x.attrs);
  }
  if (x.tag === "input") return type === "submit" || type === "image";
  // A component's button: it may send the form it stands in.
  return isCustom(x) && type === "submit";
}

/** What the form sends besides its buttons. */
const isField = (x: SnapNode): boolean =>
  x.tag === "select" ||
  x.tag === "textarea" ||
  (x.tag === "input" && !BUTTON_INPUTS.has(lower(x.attrs.type))) ||
  (isCustom(x) && x.name !== undefined);

const typeOf = (x: SnapNode) => (x.tag === "input" ? lower(x.attrs.type) || "text" : "");
const isHidden = (x: SnapNode) => x.tag === "input" && typeOf(x) === "hidden";

/** The forms of a page and what belongs to each. */
class Forms {
  readonly all: SnapNode[];
  private owned = new Map<number, SnapNode[]>();
  /** A button that submits a form the snapshot does not name. */
  readonly stray: boolean;

  constructor(
    readonly nodes: readonly SnapNode[],
    private index: AnchorIndex,
  ) {
    this.all = nodes.filter((x) => x.tag === "form");
    let stray = false;
    for (const x of nodes) {
      if (!submits(x) && !isField(x)) continue;
      const owner = this.ownerOf(x);
      if (owner === "unknown") stray ||= submits(x);
      else if (owner !== null) {
        const had = this.owned.get(owner);
        if (had) had.push(x);
        else this.owned.set(owner, [x]);
      }
    }
    this.stray = stray;
  }

  /** The form `x` belongs to; null — none; "unknown" — `form=` names one the snapshot cannot tell. */
  ownerOf(x: SnapNode): number | null | "unknown" {
    const ref = x.attrs.form?.trim();
    if (ref !== undefined) {
      if (ref === "") return null;
      const named = this.all.filter((f) => f.id === ref);
      return named.length === 1 ? (named[0] as SnapNode).i : "unknown";
    }
    for (let p = x.parent; p >= 0; p = this.nodes[p]?.parent ?? -1)
      if (this.nodes[p]?.tag === "form") return p;
    return null;
  }

  private of(form: number): SnapNode[] {
    return this.owned.get(form) ?? [];
  }

  submitsOf(form: number): SnapNode[] {
    return this.of(form).filter(submits);
  }

  fieldsOf(form: number): SnapNode[] {
    return this.of(form).filter(isField);
  }

  /** How the page's anchors name the form: its key, or its place among alike ones. */
  anchorOf(form: number): string {
    return anchorKey(this.index.anchorOf(form));
  }
}

/** Two nodes named by the same thing: a testid, an id, a name, a role with its words. */
const sameTier = (tiers: typeof TIERS, a: SnapNode, b: SnapNode): boolean =>
  tiers.some((f) => {
    const k = f(a);
    return k !== null && k === f(b);
  });

/** What one form sends, by its fields and its own attributes (the button apart). */
function sendsSame(a: SnapNode, as: SnapNode[], b: SnapNode, bs: SnapNode[]): boolean {
  const method = (f: SnapNode) => lower(f.attrs.method) || "get";
  if (method(a) !== method(b) || (a.attrs.action ?? "") !== (b.attrs.action ?? "")) return false;
  return (
    as.length === bs.length &&
    as.every((x, k) => {
      const y = bs[k] as SnapNode;
      return (
        x.tag === y.tag &&
        typeOf(x) === typeOf(y) &&
        x.name === y.name &&
        (!isHidden(x) || x.attrs.value === y.attrs.value)
      );
    })
  );
}

/** Something names the two as one form, and nothing names them apart. */
function namedSame(here: Forms, a: SnapNode, there: Forms, b: SnapNode): boolean {
  if (sameTier(IDENTITY, a, b)) return true;
  // An address written in both (the same one: `sendsSame`): not the page's own by default, not a script in its place.
  const action = (a.attrs.action ?? "").trim();
  if (action !== "" && !action.startsWith("#") && !/^javascript:/i.test(action)) return true;
  if (here.anchorOf(a.i) !== there.anchorOf(b.i)) return false;
  const bs = there.fieldsOf(b.i);
  return here.fieldsOf(a.i).some((x, k) => !isHidden(x) && sameTier(TIERS, x, bs[k] as SnapNode));
}

/** Two forms a person could not tell apart by what they send — unless a testid, id or name of their own differs. */
const lookAlike = (here: Forms, a: SnapNode, there: Forms, b: SnapNode): boolean =>
  sendsSame(a, here.fieldsOf(a.i), b, there.fieldsOf(b.i)) &&
  (["testid", "id", "name"] as const).every(
    (k) => a[k] === undefined || b[k] === undefined || a[k] === b[k],
  );

/** What a button puts over its form: where and how it sends, and the value it sends of its own. */
const buttonSends = (x: SnapNode) =>
  JSON.stringify([
    x.tag,
    x.tag === "input" ? typeOf(x) : "",
    x.attrs.formaction ?? null,
    lower(x.attrs.formmethod),
    x.name ?? null,
    x.name === undefined ? null : (x.attrs.value ?? null),
  ]);

/** The only submit of the one form it belongs to, and that form; null — it is none, or its form cannot be told. */
function onlySubmit(forms: Forms, x: SnapNode): SnapNode | null {
  if (!submits(x) || isCustom(x) || x.shadow || forms.stray) return null;
  const owner = forms.ownerOf(x);
  if (owner === null || owner === "unknown") return null;
  const form = forms.nodes[owner];
  if (!form || form.shadow) return null;
  const all = forms.submitsOf(owner);
  return all.length === 1 && all[0]?.i === x.i ? form : null;
}

/**
 * Node `i` of `here` — a form's submit button — as an anchor in `there`, by the rule above; null — not to be pressed by it. The
 * anchor is a key of the button in its own version, never a place among alike ones: found later, it can be no other button.
 */
export function sameSubmit(here: SubmitPage, there: SubmitPage, i: number): Anchor | null {
  const a = here.snapshot.nodes[i];
  const p = here.pairOf(i);
  const b = p === null ? undefined : there.snapshot.nodes[p];
  if (!a || !b || p === null || a.role !== b.role || buttonSends(a) !== buttonSends(b)) return null;
  // Of a page cut short there may be another submit, or another such form.
  if (here.snapshot.truncated || there.snapshot.truncated) return null;
  // A form without an address sends to the page's own.
  if (here.snapshot.path !== there.snapshot.path) return null;
  const hf = new Forms(here.snapshot.nodes, here.index);
  const tf = new Forms(there.snapshot.nodes, there.index);
  const f = onlySubmit(hf, a);
  const g = onlySubmit(tf, b);
  if (!f || !g || here.pairOf(f.i) !== g.i) return null;
  if (!lookAlike(hf, f, tf, g) || !namedSame(hf, f, tf, g)) return null;
  // Forms alike (one per row): which of them it is, only the place would say — and a place is no name.
  if (hf.all.some((x) => x.i !== f.i && lookAlike(hf, x, tf, g))) return null;
  if (tf.all.some((y) => y.i !== g.i && lookAlike(hf, f, tf, y))) return null;
  const anchor = there.index.anchorOf(p);
  return anchor.nth === undefined ? anchor : null;
}
