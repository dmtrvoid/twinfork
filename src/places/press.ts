// The walk through an app by its buttons, for the edits no address leads to: which button of which state to press next. A state
// is told by what it offers, not by its address — the app may have one for all of itself. First what the branch added, then what
// its code draws, then the rest, the nearest states first; of buttons alike (the cells of a grid) a few. After all of them, the
// blocks that take a click and do not say so. Pure: what a state shows comes from the page that presses (page/presser.ts).
import { AnchorIndex, anchorName } from "../compare/anchor.js";
import type { Pressed, SnapNode, Snapshot } from "../compare/protocol.js";
import type { Step } from "../compare/steps.js";
import { clip } from "../text/labels.js";
import { SIGNS_OUT } from "../text/sign-out.js";

export interface PressStep {
  step: Extract<Step, { type: "click" }>;
  /** The button as the person reads it: «Quiz». */
  name: string;
  /** Only the branch has it, or what it was pressed after: base stays where it is. */
  alone?: true;
}

/** Why Twinfork leaves a button to the person; `signs-out` — by its words: the versions share the person's cookies. */
export type Kept = NonNullable<Pressed["stopped"]> | "signs-out";

/** What is asked of the page: the steps from its address. */
export interface PressTask {
  steps: PressStep[];
  /** The button's element, where it is written: served file. */
  file?: string;
}

/** A state of the app the walk came to. */
export interface PressState {
  steps: PressStep[];
  branch: Snapshot;
  /** Nodes of the branch base has too; null — base is not there: all of it is the branch's. */
  paired: ReadonlySet<number> | null;
  /** The file the element of a node is written in, as served. */
  fileOf(node: number): string | undefined;
  /** The branch changed the file. */
  changed(served: string): boolean;
  /** Nodes that take a click by the app's own code, whatever they say they are (`Pressed.clicked`). */
  clicked: ReadonlySet<number>;
}

/** Presses in a row at most: what stands deeper is found by nobody in a review either. */
const DEPTH = 4;
/** Of buttons alike in one state, those pressed. */
const ALIKE = 3;
/** What a block's score has over a button's: more than any button's own (`arrived`). */
const AFTER_BUTTONS = 2 * 3 + DEPTH;

const PRESSED = new Set(["button", "tab", "menuitem", "link"]);

interface Waiting extends PressTask {
  score: number;
}

export class PressWalk {
  private waiting: Waiting[] = [];
  private states = new Set<string>();

  /** A state was reached: its buttons wait, unless another way led to the same before. */
  arrived(s: PressState): void {
    const { nodes } = s.branch;
    const index = new AnchorIndex(nodes);
    const buttons = nodes.filter((n) => isButton(n, nodes));
    const blocks = blocksOf(s);
    const looks = [
      s.branch.path,
      ...nodes.filter((n) => n.visible && n.role === "heading").map((n) => masked(n.text)),
      ...new Set(buttons.map((n) => `${n.sig}␟${masked(n.text)}`)),
      ...new Set(blocks.map((n) => `${n.sig}␟${masked(wordsIn(nodes, n.i)[0] ?? "")}`)),
    ].join("␞");
    if (this.states.has(looks)) return;
    this.states.add(looks);
    if (s.steps.length >= DEPTH) return;
    const alike = new Map<string, number>();
    for (const b of [...buttons, ...blocks]) {
      const file = s.fileOf(b.i);
      const added = s.paired === null || !s.paired.has(b.i);
      const group = `${b.sig}␟${nodes[b.parent]?.sig ?? ""}`;
      const had = alike.get(group) ?? 0;
      // What came into a list both versions have is pressed whatever its place in it.
      if (had >= ALIKE && !(added && s.paired)) continue;
      alike.set(group, had + 1);
      const block = !isPressed(b);
      const words = block ? wordsIn(nodes, b.i) : [];
      const name = words[0] ? clip(words[0]) : nameOf(nodes, b.i, index);
      if ([name, ...words].some((w) => SIGNS_OUT.test(w))) continue;
      const task: PressTask = {
        steps: [
          ...s.steps,
          {
            step: { type: "click", target: index.targetOf(b.i) },
            name,
            ...(added ? { alone: true } : {}),
          },
        ],
        ...(file ? { file } : {}),
      };
      const own = added && s.paired ? 0 : file && s.changed(file) ? 1 : 2;
      const score = own * 2 + task.steps.length + (block ? AFTER_BUTTONS : 0);
      this.waiting.push({ ...task, score });
    }
    this.waiting.sort((a, b) => a.score - b.score);
  }

  next(): PressTask | null {
    const first = this.waiting.shift();
    if (!first) return null;
    const { score: _score, ...task } = first;
    return task;
  }
}

/** It says itself that it is pressed. */
const isPressed = (n: SnapNode): boolean => PRESSED.has(n.role ?? "") || n.tag === "summary";

const isOff = (n: SnapNode): boolean =>
  "disabled" in n.attrs || n.state?.disabled === "true" || n.state?.selected === "true";

function isButton(n: SnapNode, nodes: readonly SnapNode[]): boolean {
  if (!n.visible || !isPressed(n) || isOff(n)) return false;
  // Another page is a place of its own, opened by its address.
  const { href } = n.attrs;
  if (href !== undefined && !href.startsWith("#")) return false;
  return !inButton(n, nodes);
}

/** What is written inside a button is pressed with it. */
function inButton(n: SnapNode, nodes: readonly SnapNode[]): boolean {
  for (let p = n.parent; p >= 0; p = nodes[p]?.parent ?? -1)
    if (PRESSED.has(nodes[p]?.role ?? "")) return true;
  return false;
}

const masked = (text: string): string => text.replace(/\d+/g, "#");

/** A row's first words, not all it says: «Any hand» of «Any hand A hand and a spot: what to do». */
function nameOf(nodes: readonly SnapNode[], i: number, index: AnchorIndex): string {
  const self = nodes[i] as SnapNode;
  const aria = self.attrs["aria-label"] ?? self.label;
  for (let k = i + 1; k < nodes.length && inside(nodes, k, i); k++) {
    const { text, visible } = nodes[k] as SnapNode;
    if (visible && text && self.text.startsWith(text)) return clip(text);
  }
  const said = aria || self.text;
  return said ? clip(said) : anchorName(index.targetOf(i));
}

function inside(nodes: readonly SnapNode[], k: number, i: number): boolean {
  let p = nodes[k]?.parent ?? -1;
  while (p > i) p = nodes[p]?.parent ?? -1;
  return p === i;
}

/**
 * What takes a click and does not say so (`<div onClick>`), the innermost only: a click there reaches what is around it too, and
 * what holds a button or a link is their wrapper. One over the whole window is a backdrop: a click there closes, it opens nothing.
 */
function blocksOf({ branch: { nodes, viewport }, clicked }: PressState): SnapNode[] {
  if (!clicked.size) return [];
  const backdrop = ({ rect }: SnapNode) =>
    !!viewport && rect.w >= viewport.w && rect.h >= viewport.h;
  const blocks = nodes.filter(
    (n) => n.visible && clicked.has(n.i) && !isPressed(n) && !backdrop(n),
  );
  const wrappers = new Set<number>();
  for (const n of [...blocks, ...nodes.filter((n) => n.visible && isPressed(n))])
    for (let p = n.parent; p >= 0 && !wrappers.has(p); p = nodes[p]?.parent ?? -1) wrappers.add(p);
  return blocks.filter((n) => !isOff(n) && !wrappers.has(n.i) && !inButton(n, nodes));
}

/** The words a person sees in a block, each element's own; a picture's are its `alt`. */
function wordsIn(nodes: readonly SnapNode[], i: number): string[] {
  const out: string[] = [];
  for (let k = i; k < nodes.length && (k === i || inside(nodes, k, i)); k++) {
    const { visible, text, attrs } = nodes[k] as SnapNode;
    if (!visible) continue;
    for (const said of [text, attrs["aria-label"], attrs.alt, attrs.title])
      if (said) out.push(said);
  }
  return out;
}
