// The Effect («echo»): the elements on screen that changed because of a root,
// gathered into what the list says — a repeated element once («… × 2»), a bar and the percent
// beside it in one card as one thing, a bar with no text by its component's props in the screen's
// money. The analysis (analyze.ts) decides which screen differences are a root's; this module says
// them. It reads the pair of versions through `EchoSource`, nothing of requests or verdicts.
import type { Snapshot } from "../compare/protocol.js";
import { BAR_AND_PERCENT, BAR_WORD } from "../text/data-words.js";
import type { Side } from "../types.js";
import { PERCENT } from "./labels.js";
import { asPair } from "./requests.js";
import type { EchoRef, FrontFacts } from "./types.js";
import type { Leaf } from "./values.js";

/** An element in each version where it exists (node indexes of these snapshots). */
export type NodePair = Partial<Record<Side, number>>;

/** A component in each version (indexes in FrontFacts.comps): base, branch. */
export type CompPair = [number, number];

/** Echo kept per root and page; the rest is counted («… and N more»). */
const MAX_ECHO = 50;

/** One echo before it is kept: what it says and the elements it is on (a bar and its percent: two). */
export interface EchoItem {
  ref: EchoRef;
  at: NodePair[];
  /** A silent one: an element with no text, named by its component. Its card, for the percent beside. */
  bar?: { entity: string };
}

/** A component that owns a childless element and whose props differ: a silent echo, if under a root. */
export interface Silent {
  comp: CompPair;
  at: NodePair;
}

/** What the Effect reads of the two versions on one page. */
export interface EchoSource {
  /** Path and search of the page. */
  readonly page: string;
  front(side: Side): FrontFacts | null;
  /** The element diff's matched nodes, base → branch. */
  readonly matched: ReadonlyArray<readonly [number, number]>;
  /** No text and no children: a bar, a dot — drawn by its props alone. */
  childless(side: Side, i: number): boolean;
  /** The props that differ between the two versions of a component. */
  leaves(comp: CompPair): Leaf[];
  /** The component right above an element in both versions, when the chains match; none — they do not. */
  leafComp(at: NodePair): CompPair | undefined;
  /** The title of the card or list item the element sits in; "" — in none. */
  entity(at: NodePair): string;
  readonly money: ScreenMoney;
}

/** An amount of money as the screen writes it: «$3,924.24», «€4,381.66». */
const MONEY = /[$€£¥]\s?(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?!\d)/g;

/** The money amounts each version's screen shows, by their cents: «392424» ↔ «$3,924.24». */
export class ScreenMoney {
  private readonly on = new Map<Side, Map<number, string>>();

  constructor(private readonly snapshots: Record<Side, Snapshot>) {}

  private amounts(side: Side): Map<number, string> {
    const have = this.on.get(side);
    if (have) return have;
    const found = new Map<number, string>();
    for (const n of this.snapshots[side].nodes) {
      for (const m of (n.text ?? "").matchAll(MONEY)) {
        found.set(Number(`${m[1]?.replaceAll(",", "")}${m[2]}`), m[0]);
      }
    }
    this.on.set(side, found);
    return found;
  }

  /**
   * A number of a prop in the screen's units: cents are money. A whole
   * number that, over 100, is an amount the version's own screen shows is cents, and the currency
   * is that amount's; with one side found, the other is written the same way. Else null — as is.
   */
  pair(base: string, branch: string): { base: string; branch: string } | null {
    const cents = (v: string) => (/^\d{3,}$/.test(v) ? Number(v) : null);
    const [b, r] = [cents(base), cents(branch)];
    if (b === null || r === null) return null;
    const onBase = this.amounts("base").get(b);
    const onBranch = this.amounts("branch").get(r);
    const symbol = (onBase ?? onBranch)?.[0];
    if (!symbol) return null;
    return { base: onBase ?? inSymbol(symbol, b), branch: onBranch ?? inSymbol(symbol, r) };
  }

  /**
   * A field named «…Cents» with whole numbers is money, as the site writes it:
   * «240000» → «$2,400.00». In the currency its own
   * object names (`currency: "EUR"`), else in the one currency the two screens write money in.
   * Not cents, or no currency known (none on screen, or several) — null: as is.
   */
  cents(l: Leaf): { base: string; branch: string } | null {
    const whole = (v: Leaf["base"]): v is number => typeof v === "number" && Number.isInteger(v);
    if (!/Cents$/.test(l.field) || !whole(l.base) || !whole(l.branch)) return null;
    const { base, branch } = l;
    if (l.currency) {
      const f = new Intl.NumberFormat("en-US", { style: "currency", currency: l.currency });
      return { base: f.format(base / 100), branch: f.format(branch / 100) };
    }
    const symbols = new Set(
      (["base", "branch"] as const).flatMap((s) => [...this.amounts(s).values()].map((m) => m[0])),
    );
    const [symbol] = symbols;
    if (symbols.size !== 1 || !symbol) return null;
    return { base: inSymbol(symbol, base), branch: inSymbol(symbol, branch) };
  }
}

/** Cents in a currency's symbol, as the screen writes money: «-$1,234.50». */
const inSymbol = (symbol: string, c: number) =>
  `${c < 0 ? "-" : ""}${symbol}${(Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Echoes with one label (a repeated element) as one: «… × 2»; their elements stay together. */
function collapse(list: EchoItem[]): { echo: EchoRef[]; echoAt: NodePair[][] } {
  const echo: EchoRef[] = [];
  const echoAt: NodePair[][] = [];
  const times: number[] = [];
  const seen = new Map<string, number>();
  for (const { ref, at } of list) {
    const key = `${ref.label}␟${ref.value.base}␟${ref.value.branch}`;
    const k = seen.get(key);
    if (k !== undefined) {
      (echoAt[k] as NodePair[]).push(...at);
      times[k] = (times[k] ?? 1) + 1;
      (echo[k] as EchoRef).label = `${ref.label} × ${times[k]}`;
      continue;
    }
    if (echo.length >= MAX_ECHO) continue;
    seen.set(key, echo.length);
    times.push(1);
    echo.push({ ...ref, value: { ...ref.value } });
    echoAt.push([...at]);
  }
  return { echo, echoAt };
}

/**
 * A bar and the percent beside it in one card are one thing said twice: «Bar and percent 33% →
 * 29%», on both elements. A bar alone keeps its own name and its numbers in the screen's units.
 */
function joinBars(list: EchoItem[], src: EchoSource): EchoItem[] {
  const joined = new Map<EchoItem, EchoItem>();
  for (const bar of list) {
    if (!bar.bar) continue;
    const percent = list.find(
      (x) =>
        !x.bar &&
        !joined.has(x) &&
        PERCENT.test(x.ref.value.base) &&
        PERCENT.test(x.ref.value.branch) &&
        x.at.length === 1 &&
        src.entity(x.at[0] as NodePair) === bar.bar?.entity,
    );
    if (percent) joined.set(percent, bar);
  }
  const absorbed = new Set(joined.values());
  return list
    .filter((x) => !absorbed.has(x))
    .map((x) => {
      const bar = joined.get(x);
      if (!bar?.bar) return x;
      const label = `${bar.bar.entity ? `${bar.bar.entity} · ` : ""}${BAR_AND_PERCENT}`;
      return {
        ref: { ...x.ref, label, value: { ...x.ref.value, what: label } },
        at: [...x.at, ...bar.at],
      };
    });
}

/**
 * Elements without text that a component under the root draws from props that differ — a bar
 * whose width is its value. The text diff does not see them (an inline style is not compared);
 * their component's props say they changed.
 */
function silentEchoes(
  src: EchoSource,
  root: number,
  silent: Silent[],
  shown: NodePair[],
): EchoItem[] {
  const fr = src.front("branch");
  if (!fr) return [];
  const leaves = new Set(shown.map((at) => src.leafComp(at)?.[1]));
  const under = (c: number) => {
    for (let x = fr.comps[c]?.parent ?? -1; x >= 0; x = fr.comps[x]?.parent ?? -1) {
      if (x === root) return true;
    }
    return false;
  };
  return silent
    .filter(({ comp }) => !leaves.has(comp[1]) && under(comp[1]))
    .map(({ comp, at }) => {
      const first = src.leaves(comp)[0] as Leaf;
      const name = fr.comps[comp[1]]?.name ?? "";
      const entity = src.entity(at);
      const label = `${entity ? `${entity} · ` : ""}${BAR_WORD} ${name}`.trim();
      const raw = asPair(first, label);
      const value = { what: label, ...(src.money.pair(raw.base, raw.branch) ?? raw) };
      return {
        ref: { page: src.page, label, value, keys: [] },
        at: [at],
        bar: { entity },
      };
    });
}

/** Components that own a childless element and whose props differ: candidates for a silent echo. */
export function silentOf(src: EchoSource): Silent[] {
  const fb = src.front("base");
  const fr = src.front("branch");
  if (!fb || !fr) return [];
  const out: Silent[] = [];
  const done = new Set<number>();
  for (const [nb, nr] of src.matched) {
    const comp: CompPair = [fb.owner[nb] ?? -1, fr.owner[nr] ?? -1];
    if (comp[0] < 0 || comp[1] < 0 || done.has(comp[1])) continue;
    if (fb.comps[comp[0]]?.name !== fr.comps[comp[1]]?.name) continue;
    if (!src.childless("base", nb) || !src.childless("branch", nr) || !src.leaves(comp).length)
      continue;
    done.add(comp[1]);
    out.push({ comp, at: { base: nb, branch: nr } });
  }
  return out;
}

/**
 * A root's Effect on this page: the echo elements as said (`items`), and the silent ones under its
 * component (`root`, the branch's index; null — the root is a request) that the elements `shown`
 * do not already draw — joined, bars with their percents, and collapsed.
 */
export function effectOf(
  src: EchoSource,
  items: EchoItem[],
  root: number | null,
  silent: Silent[],
  shown: NodePair[],
): { echo: EchoRef[]; echoAt: NodePair[][] } {
  const quiet = root === null ? [] : silentEchoes(src, root, silent, shown);
  return collapse(joinBars([...items, ...quiet], src));
}
