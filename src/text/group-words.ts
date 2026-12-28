// The words of a group of items (src/compare/groups.ts) — its card in the list, «Decide».
export const GROUP = {
  count: (accepted: number, size: number) => `${accepted} of ${size} accepted`,
  remarks: (n: number) => `${n} with a comment`,
  acceptAll: (n: number) => `✓ Accept all ${n}`,
  /** A group's card: its open members, one click (decide-v3). */
  accept: (n: number) => `✓ Accept ${n}`,
  /** Its accepted members taken back: beside the count, in the lens, under «Unlinked». */
  undo: (n: number) => `↶ Undo ${n}`,
  /** «Decide»'s line over a group an accept just took out of it, until the person's next word. */
  undoShort: "↶ Undo",
  justAccepted: (n: number) => `${n} accepted`,
  /** The name of an undo whose look is a sign — the rail's cell, the line's button. */
  undoName: (n: number, title: string) => `Undo accept ${n} · ${title}`,
  wrong: "Something wrong…",
  more: "More for this group",
  showItems: "Show items",
  hideItems: "Hide items",
  onScreen: (here: number, size: number) =>
    here === size ? `all ${size} on screen` : `${here} on screen`,
  smallGroups: (groups: number, items: number) => `Small groups · ${groups} · ${items} items`,
  /** Over a page where the group pointed at has nothing to frame. */
  nothingIn: (label: string, side: string, other: string) =>
    `${label} · nothing of this group in ${side} — its elements are in ${other} only`,
  nothingOnPage: (label: string) =>
    `${label} · nothing of this group on this page — its items are in other states`,
  rule: "Rule for the whole group",
  rulePlaceholder: "What is right for all of them",
  pick: "Tick the items where the rule is wrong and say what they need:",
  exception: "What this one needs",
  cancel: "Cancel",
  send: (accept: number, back: number) =>
    accept > 0 ? `Accept ${accept}, send back ${back} + rule` : `Send back ${back} + rule`,
} as const;

/** The list's sections by cause. */
/** The list's own line: items came over the top while the row under the pointer was held in place (panel/hold-place.ts). */
export const LIST_WORDS = { newAbove: "↑ New items above — show" } as const;

export const SECTION_WORDS = {
  data: "Data",
  behaviour: "Server and actions",
  tests: "Tests",
  elements: "Elements",
  layout: "Layout",
  head: (name: string, n: number) => `${name} · ${n}`,
} as const;

/**
 * Over a side where the selected item has nothing to
 * frame — the page is faint there, as for a group (`GROUP.nothingIn`).
 */
export const ITEM_NOTE = {
  nothingIn: (label: string, side: string, other: string) =>
    `${label} · nothing of it in ${side} — it is in ${other} only`,
  /** On the line where it would stand. */
  notIn: (side: string) => `not in ${side}`,
} as const;

/** «Just accepted» on top of «Decide»: the newest accepts, each to take back; U — the top one. */
export const JUST = {
  head: "Just accepted",
  topKey: (cap: string) => `${cap} — the top one`,
  accepted: "accepted",
  undoName: (name: string) => `Undo accept · ${name}`,
};
