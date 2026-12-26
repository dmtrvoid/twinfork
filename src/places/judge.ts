// Whether a record opened out of sight shows a difference of the branch: the two versions' pages compared as the screen compares
// them, what base says otherwise on another open taken out. Pure; which edit a difference is of, the keeper says (it has the
// code). Nothing here goes to the list or the review.
import type { MapFile } from "../branchmap/types.js";
import { AnchorIndex } from "../compare/anchor.js";
import { diffSnapshots } from "../compare/diff.js";
import { type Entry, isElement, mergePage, mergeVisit, type Visit } from "../compare/list.js";
import { codeOfElement } from "../compare/one-change.js";
import { type OwnCode, ownCodeNodes } from "../compare/own-code.js";
import type { Snapshot } from "../compare/protocol.js";
import { differences, placeKey, placesOf } from "../compare/second-look.js";
import { signInGate, signInPage } from "../compare/sign-in.js";
import { Locator, type PageApp } from "../data/locate.js";
import type { FrontFacts } from "../data/types.js";
import type { Side } from "../types.js";
import type { Unread } from "./types.js";

/** A page opened out of sight, as its agent said it. */
export interface Opened {
  snapshot: Snapshot;
  facts: FrontFacts | null;
  /** It tried to write as it opened, and was stopped. */
  wrote?: true;
}

export interface Judged {
  entries: Entry[];
}

/** What tells the branch's own code: the files of the branch map, and the app the page is of. */
export interface Code {
  files: MapFile[];
  app: PageApp | null;
}

const asksToSignIn = (s: Snapshot): boolean => signInPage(s) || signInGate(s);

/** The differences of the record between the versions; or why its pages say nothing. */
export function judge(base: Opened, branch: Opened, code: Code): Judged | { unread: Unread } {
  if (base.wrote || branch.wrote) return { unread: "writes" };
  if (asksToSignIn(base.snapshot) || asksToSignIn(branch.snapshot)) return { unread: "sign-in" };
  const locator = new Locator(code.files, code.app);
  const changed = (served: string) => locator.fileAt(served);
  const [a, b] = [base.snapshot, branch.snapshot];
  const diff = diffSnapshots(a, b, undefined, ownOf(base, branch, changed));
  const visit: Visit = { page: b.path, state: null, signature: "", route: null };
  switch (diff.state) {
    case "normal":
      break;
    case "new-page":
    case "rewritten":
      return { entries: mergePage([], diff, visit, new Set(), b) };
    default:
      return { unread: "error" };
  }
  const index = { base: new AnchorIndex(a.nodes), branch: new AnchorIndex(b.nodes) };
  const facts: Record<Side, FrontFacts | null> = { base: base.facts, branch: branch.facts };
  const entries = mergeVisit([], diff, index, visit, null, new Set(), {
    codeOf: (item) => {
      const side: Side = item.branch !== undefined ? "branch" : "base";
      const [node, front] = [item[side], facts[side]];
      if (node === undefined || front?.react !== "dev") return null;
      const of = ({ snapshot, facts: known }: Opened) =>
        known && { front: known, nodes: snapshot.nodes };
      return codeOfElement(
        item,
        { base: of(base), branch: of(branch) },
        (served) => changed(served) !== undefined,
      );
    },
    routeOf: () => null,
  });
  return { entries };
}

/** The nodes the branch's own code draws in each version: their small shifts count (`ownCodeNodes`). */
function ownOf(
  base: Opened,
  branch: Opened,
  changed: (served: string) => MapFile | undefined,
): OwnCode {
  const of = ({ snapshot, facts }: Opened) =>
    facts && facts.react === "dev"
      ? {
          seq: snapshot.seq,
          nodes: ownCodeNodes(facts, (c) => (c.src ? (changed(c.src.file)?.path ?? null) : null)),
        }
      : null;
  return { base: of(base), branch: of(branch) };
}

/**
 * Without what base itself says otherwise when it is opened once more: a number of its own, a time. An element every changed
 * place of which moved there says nothing of the branch. Null — the other open is no such page: nothing is proved.
 */
export function notItself(
  entries: readonly Entry[],
  base: Snapshot,
  again: Snapshot,
): Entry[] | null {
  const moved = differences(base, again);
  if (!moved) return null;
  return entries.filter((e) => {
    const places = isElement(e) ? placesOf(e.item) : null;
    return !places?.length || !places.every((p) => moved.has(placeKey(p.node, p.place)));
  });
}
