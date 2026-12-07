// The element of a task, by the selector its external tool gave (Drawbridge, Agentation), as nodes of
// the published snapshot. The page answers with every node the selector matched; which one is the task's is the
// portal's choice (src/compare/tasks.ts), where it can be tested without a browser.

/** Most nodes one selector reports: a selector matching more is no address of one element anyway. */
const MAX_FOUND = 20;

/**
 * The snapshot nodes of the elements `css` matches — an element the snapshot does not keep counts as its nearest
 * kept ancestor; an invalid selector matches nothing.
 */
export function locate(
  css: string,
  nodeOf: (el: Element) => number | undefined,
  root: ParentNode = document,
): number[] {
  let all: NodeListOf<Element>;
  try {
    all = root.querySelectorAll(css);
  } catch {
    return [];
  }
  const out = new Set<number>();
  for (const el of all) {
    const i = nodeOf(el);
    if (i !== undefined) out.add(i);
    if (out.size >= MAX_FOUND) break;
  }
  return [...out];
}
