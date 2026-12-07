// What a person calls an element on screen, by HTML's own structure — not one site's
// markup: a table row's header, the title of the card or list item around the element, the heading
// of its section, the unit of the number. The names of the element items are
// src/compare/labels.ts; the words of the data analysis are words.ts and src/text/data-words.ts.
import type { SnapNode, Snapshot } from "../compare/protocol.js";
import { clip } from "../text/labels.js";

/** A text that is a percent and nothing else. */
export const PERCENT = /^\s*[\d.,]+\s*%\s*$/;

/** States that make an element one of a set of choices: a toggle, a tab, an option, a link of a menu. */
const CHOICE = ["aria-pressed", "aria-selected", "aria-checked", "aria-current", "checked"];

/**
 * One of a set of choices: true — the chosen one, false — one not
 * chosen, null — the element says neither.
 */
function chosen(n: SnapNode): boolean | null {
  const said = CHOICE.map((k) => n.state?.[k]).filter((v) => v !== undefined);
  return said.length ? said.some((v) => v !== "false") : null;
}

/** The names of one snapshot's elements, with its children indexed once. */
export class Labels {
  private readonly kids = new Map<number, SnapNode[]>();
  private readonly titles = new Map<string, string | null>();

  constructor(private readonly s: Snapshot) {
    for (const n of s.nodes) {
      const list = this.kids.get(n.parent);
      if (list) list.push(n);
      else this.kids.set(n.parent, [n]);
    }
  }

  private children = (x: number): SnapNode[] => this.kids.get(x) ?? [];

  /** No text and no children: a bar, a dot — drawn by its props alone. */
  childless(i: number): boolean {
    return !this.s.nodes[i]?.text && !this.children(i).length;
  }

  private textOf(x: number): string {
    const n = this.s.nodes[x];
    if (!n) return "";
    return (
      n.text ||
      this.children(x)
        .map((k) => this.textOf(k.i))
        .filter(Boolean)
        .join(" ")
    );
  }

  private up(from: number, depth: number): number[] {
    const out: number[] = [];
    const nodes = this.s.nodes;
    for (
      let x = nodes[from]?.parent ?? -1;
      x >= 0 && out.length < depth;
      x = nodes[x]?.parent ?? -1
    ) {
      out.push(x);
    }
    return out;
  }

  /**
   * The first link or heading inside `x`; in a section also a plain text without numbers. A set of
   * choices names a section by the chosen one (the record it shows), never by one not chosen.
   */
  private title(x: number, skip: number, section: boolean): string | null {
    const key = `${x}␟${skip}␟${section}`;
    if (this.titles.has(key)) return this.titles.get(key) ?? null;
    let found: string | null = null;
    for (const k of this.children(x)) {
      const choice = chosen(k);
      if (choice === false) continue;
      if (choice && section && k.text) found = k.text;
      else if (/^(a|h[1-6])$/.test(k.tag) && k.text) found = k.text;
      else if (section && k.i !== skip && k.text && !/\d/.test(k.text)) found = k.text;
      else found = this.title(k.i, skip, section);
      if (found) break;
    }
    this.titles.set(key, found);
    return found;
  }

  /** The first heading at or inside `x`. */
  private headingIn(x: number): string | null {
    const n = this.s.nodes[x];
    if (!n) return null;
    if ((n.role === "heading" || /^h[1-6]$/.test(n.tag)) && n.text) return n.text;
    for (const k of this.children(x)) {
      const found = this.headingIn(k.i);
      if (found) return found;
    }
    return null;
  }

  /**
   * A list by what the page calls it: its own `aria-label`, else the heading before it (in its
   * parent, then the parents around), else the app's `data-testid`, last — it is a name for code.
   */
  private listName(i: number): string {
    const n = this.s.nodes[i];
    // A snapshot saved without empty fields has no `attrs` on an element with none.
    const said = n?.attrs?.["aria-label"];
    if (said) return `List “${clip(said)}”`;
    for (const x of [i, ...this.up(i, 3)]) {
      const before = this.children(this.s.nodes[x]?.parent ?? -1)
        .filter((k) => k.i < x)
        .reverse();
      for (const k of before) {
        const heading = this.headingIn(k.i);
        if (heading) return `List “${clip(heading)}”`;
      }
    }
    return n?.testid ? `List “${n.testid}”` : "List";
  }

  /** The title of the card or list item element `i` sits in; "" — it is in none. */
  entity(i: number): string {
    const nodes = this.s.nodes;
    for (const x of this.up(i, 5)) {
      const box = nodes[x];
      if (!box || !(box.testid || box.tag === "li" || box.tag === "article")) continue;
      const title = this.title(x, i, false);
      if (title) return clip(title);
    }
    return "";
  }

  /**
   * What a person calls element `i`: a list by its name, a table cell by its row's header, a value
   * in a card by the card's title and the word in front of it («Website · Spent»), a value in a
   * section by the section's title; a percent by its unit. `sections` — false for an element whose
   * component names it better than the section around it (a bar).
   */
  of(i: number | undefined, fallback: string, sections = true): string {
    const nodes = this.s.nodes;
    const n = i === undefined ? undefined : nodes[i];
    if (i === undefined || !n) return fallback;
    if (n.tag === "ul" || n.tag === "ol" || n.role === "list") return this.listName(i);
    // A card or a list item itself (a row only one version has): its title, else its first words.
    if (n.testid || n.tag === "li" || n.tag === "article") {
      const own = this.title(i, -1, true);
      if (own) return clip(own);
    }
    for (const x of [i, ...this.up(i, 3)]) {
      if (nodes[x]?.tag !== "tr") continue;
      const th = this.children(x).find((k) => k.tag === "th");
      if (th) return clip(this.textOf(th.i));
    }
    const percent = PERCENT.test(n.text);
    // The word in front of the value («Spent $3,924.24 of …»), a percent by its sign.
    const word = percent ? "percent" : ((nodes[n.parent]?.text ?? "").split(" ")[0] ?? "");
    for (const x of this.up(i, 5)) {
      const box = nodes[x];
      const card = !!box && (!!box.testid || box.tag === "li" || box.tag === "article");
      const section = !!box && sections && box.tag === "section";
      if (!card && !section) continue;
      const title = this.title(x, i, section && !card);
      if (!title) continue;
      if (card) return clip([title, /\d/.test(word) ? "" : word].filter(Boolean).join(" · "));
      return clip(percent ? "Percent" : title);
    }
    return percent ? "Percent" : fallback;
  }
}
