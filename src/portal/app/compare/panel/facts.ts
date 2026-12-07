// «Origin» of an item (the panel's note): only facts the branch map already holds — which changed files of
// the branch say the item's text, which the page loaded, whether only the backend changed, the
// API items of the same page — and one rule: a text change whose new text no changed line of the
// branch has is a computed value. Which layer it came from (front, backend, data) is another matter.
import type { BranchMap, MapFile } from "../../../../branchmap/types.js";
import { textChange } from "../../../../compare/labels.js";
import {
  type ElementCode,
  type Entry,
  isBackendEntry,
  isElement,
  sameWhere,
  whereOf,
} from "../../../../compare/list.js";
import { isGeometryKind } from "../../../../compare/protocol.js";
import { Locator } from "../../../../data/locate.js";

export type Fact =
  /** The item's text is in the changed lines of these files. */
  | { kind: "said"; files: string[] }
  /** No changed line of the branch has the new text: the value is computed. */
  | { kind: "computed" }
  /** The page loaded these changed files of the branch. */
  | { kind: "loaded"; files: string[] }
  /** Changed files of the branch that the page's route leads to (not seen loading). */
  | { kind: "route"; files: string[] }
  /** The branch changed no file of the web app, only the backend. */
  | { kind: "backend-only"; files: string[] }
  /** The branch changed the backend too. */
  | { kind: "backend"; files: string[] }
  /** API items of the same page. */
  | { kind: "api"; labels: string[] }
  /** The page's API answers have the same shape in both versions. */
  | { kind: "api-same" };

const paths = (files: MapFile[]) => files.map((f) => f.path);

/**
 * The line of code a card says of an element (`ElementEntry.code`). An element's own size or place comes from a
 * stylesheet as often as from its component: the line of a component the branch did not change says nothing of it, the
 * card says the branch's files instead (`styles.css`, not the unchanged `App.tsx`).
 */
export function codeLineOf(
  entry: Entry | undefined,
  files: MapFile[],
): ElementCode | null | undefined {
  if (!entry || !isElement(entry)) return undefined;
  const { code, kind } = entry;
  return code && isGeometryKind(kind) && !new Locator(files, null).fileAt(code.file)
    ? undefined
    : code;
}

export function originFacts(
  entry: Entry,
  map: BranchMap | null,
  entries: Entry[],
  /** The pages whose answers' shapes were compared in both versions (`SessionState.shapesCompared`). */
  shapesCompared: readonly string[],
): Fact[] {
  if (!map || !isElement(entry)) return [];
  const web = map.files.filter((f) => f.layer === "web");
  const credited = web.filter((f) => f.entries.includes(entry.uid));
  const said = credited.filter((f) => f.said.includes(entry.uid));
  const backend = map.files.filter((f) => f.layer === "backend");
  const text = entry.kind === "changed" ? textChange(entry.item) : null;
  // The API items the page's own actions found. An item saved without its page does not say where it was
  // found: it is not named, and its being there stops us saying the page's answers keep their shape.
  const apis = entries.filter(isBackendEntry);
  const api = apis.filter((e) => sameWhere(whereOf(e), entry.page));
  const unplaced = apis.some((e) => whereOf(e) === undefined);

  const facts: Fact[] = [];
  if (said.length) facts.push({ kind: "said", files: paths(said) });
  else if (text) facts.push({ kind: "computed" });
  const rest = credited.filter((f) => !said.includes(f));
  const loaded = rest.filter((f) => f.loadedOn.includes(entry.page));
  const route = rest.filter((f) => !loaded.includes(f));
  if (loaded.length) facts.push({ kind: "loaded", files: paths(loaded) });
  if (route.length) facts.push({ kind: "route", files: paths(route) });
  if (backend.length) {
    facts.push({ kind: web.length ? "backend" : "backend-only", files: paths(backend) });
  }
  if (api.length) facts.push({ kind: "api", labels: api.map((e) => e.label) });
  // No item is no word on the answers until they were compared.
  else if (text && !unplaced && shapesCompared.some((p) => sameWhere(p, entry.page)))
    facts.push({ kind: "api-same" });
  return facts;
}
