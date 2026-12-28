// The data comparison: the facts of two versions on one page → the roots of the values that
// differ, each with its verdict, its place in the code and its echo. A function of a pair of
// versions (base and branch now; base and each branch of a three-panel merge later).
//
// The way to a root:
// 1. Differences on screen come from the existing element diff, never a second
//    matching. A value is a text where only numbers changed; a size change and an element only
//    one version has are echo at most.
// 2. From an element's component up the chain of components while the input (props) differs;
//    the first component whose input matched while its output did not is the candidate.
// 3. The candidate's hidden input is the network: the differing props of the component under it
//    are looked for among the differing values of the answers (the same field, the same numbers;
//    the same telling numbers under another name make the verdict probable — `byValue`), then
//    among the requests its own code made. Another request — input data; the same request
//    and another answer — backend; neither — front, when the server was seen to send the same:
//    a request of the chain asked and answered the same, read in full, or every request
//    of the page seen and the same, and no API on another port or realtime channel. Else unknown,
//    with why (the evidence and its reasons: evidence.ts). Without debug sources no request is tied
//    to the chain or to the root's own code. What each kind of root is keyed, placed and said by:
//    one row of `RULES` per kind.
//    Answers are compared within one window of the actions both versions performed: a
//    request one version asked again after an action and the other did not is the front's — the
//    request stretch broke.
// 4. Answers that differ for the same request with nothing on screen are backend roots too.
// 5. The place in the code comes from the branch diff (locate.ts); the words from words.ts (those that need the chain) and text/data-words.ts.
// 6. What an element is called is labels.ts; the Effect as the list says it (repeats, bars, money) is echo.ts.
import type { MapFile } from "../branchmap/types.js";
import type { Snapshot } from "../compare/protocol.js";
import type { DiffItem, PageDiff } from "../compare/types.js";
import {
  ABSENT,
  ASKED_AGAIN,
  againSentence,
  DATA_BAND,
  inputSentence,
  LEG_WORD,
  NO_CODE,
  NOT_ASKED_AGAIN,
  PRESENT,
  rowsLabel,
  rowsWord,
  SENTENCE,
  sentLabel,
  unknownSentence,
} from "../text/data-words.js";
import { looksRandom } from "../text/ids.js";
import { sayTimes } from "../text/moments.js";
import { ONE_VERSION } from "../text/one-version-words.js";
import { TELLING_NUMBER_MIN, TELLING_STRING_MIN } from "../text/rules.js";
import { otherSide, type Side } from "../types.js";
import {
  type CompPair,
  type EchoSource,
  effectOf,
  type NodePair,
  ScreenMoney,
  type Silent,
  silentOf,
} from "./echo.js";
import {
  againOf,
  type Blind,
  blindness,
  fedBy,
  pairNote,
  reanswered,
  rowsOf,
  type Seen,
  startedUnread,
} from "./evidence.js";
import { askKey, unreadStarts } from "./facts.js";
import { placeOf } from "./json.js";
import { Labels } from "./labels.js";
import { type FrontPlace, Locator, NO_SOURCE, type PageApp } from "./locate.js";
import { isCut } from "./normalize.js";
import { movedAmongNeighbours } from "./order-noise.js";
import {
  asPair,
  type NoisyLeaf,
  pairFacts,
  pairName,
  type RequestPair,
  requestFact,
  sentField,
} from "./requests.js";
import { carriers, serverMade } from "./server-made.js";
import type {
  AnswerTable,
  ChainLink,
  CodeRef,
  CompFact,
  DataRoot,
  EchoRef,
  FrontFacts,
  Json,
  Leg,
  LegFacts,
  RequestOrigin,
  SideFacts,
  ValuePair,
  Verdict,
  WrittenIn,
} from "./types.js";
import { fieldPairs, type Leaf, leafPairs, rowNames } from "./values.js";
import { shortValue } from "./words.js";

export { NO_SOURCE, SENTENCE };

/** One version on the page: what its agent snapshotted and what it fetched. */
export interface Version {
  snapshot: Snapshot;
  facts: SideFacts;
}

export interface PageContext {
  /** Path and search of the page both versions show. */
  page: string;
  /** The element diff for these two snapshots. */
  diff: PageDiff;
  /** The branch map's files ([] until it is known): hunks, added lines, layers. */
  files: MapFile[];
  /**
   * The web app that showed the page (the compare screen's) and the folders of the pair's
   * web apps (the branch map's); `null` — not known: a file of any app can be the page's.
   */
  app: PageApp | null;
}

export type { NodePair };

/** A root as this page shows it. */
export interface Found {
  root: DataRoot;
  /** The headline element on this page; null — not on screen. */
  at: NodePair | null;
  /** The diff item of the headline element (top-level or inside a reworked one): focus follows it. */
  item?: DiffItem;
  /**
   * The headline element as an echo: on a page other than the root's own, its value is the root's
   * echo there (the root's headline stays the one of its page).
   */
  headEcho?: EchoRef;
  /**
   * More elements the root draws itself on this page (a leaf like `Percent` on every card): the
   * root, not its echo — their values are the root's.
   */
  ownAt: NodePair[];
  /** Echo elements on this page, per `root.echo` (a repeated echo has several). */
  echoAt: NodePair[][];
  /** Top-level diff items all of whose differences grow from this root. */
  items: string[];
}

const NO_SERVER_CHANGE =
  "the server did not change in the branch — the response changed without a server code edit";
const NO_DEBUG = NO_CODE.dev;
/** Placeless and honest about nothing else: «no place in the code» (the data band's own words). */
const NO_PLACE = DATA_BAND.noCode;
const NO_FRONT_CHANGE = NO_CODE.noFrontChange;

// ---------- the screen ----------

const NUMBER = /\d+(?:[.,]\d+)*/g;

/** Only numbers changed, the words around them did not: «$3,924.24 → $3,444.24», «4 → 3 expenses». */
export function isValueChange(before: string, after: string): boolean {
  if (before === after || !/\d/.test(before) || !/\d/.test(after)) return false;
  return before.replace(NUMBER, "#") === after.replace(NUMBER, "#");
}

interface ScreenDiff {
  top: DiffItem;
  item: DiffItem;
  /**
   * `value` — only numbers changed; `text` — the words changed: tied to a request only by an answer's value that the
   * text says whole (`textCause`), never to the front's code.
   */
  kind: "value" | "text" | "size" | "only";
  at: NodePair;
  before?: string;
  after?: string;
}

/** The value-like differences of the diff; top items with any other difference are «other». */
function screenDiffs(diff: PageDiff, base: Version, branch: Version) {
  // Each element's own text: a repeated item's change names its first element only.
  const textAt = (v: Version, i: number | undefined, fallback: string | undefined) =>
    (i === undefined ? undefined : shownAt(v, i)) || fallback || "";
  // What the page shows at the marks of its words.
  const shownAt = (v: Version, i: number) => {
    const n = v.snapshot.nodes[i];
    return n && sayTimes(n.text, n.times?.text?.head);
  };
  const list: ScreenDiff[] = [];
  const other = new Set<string>();
  const visit = (top: DiffItem, it: DiffItem) => {
    const pairs: NodePair[] = it.repeat
      ? it.repeat.base.map((b, k) => ({ base: b, branch: it.repeat?.branch[k] }))
      : [{ base: it.base, branch: it.branch }];
    if (it.kind === "added" || it.kind === "removed") {
      for (const at of pairs) list.push({ top, item: it, kind: "only", at });
    } else if (it.kind === "moved") other.add(top.id);
    for (const c of it.changes) {
      // Not a change past the 200th character: its before / after are pieces of a long text, not what the element shows.
      if (c.field === "text" && c.name !== "tail" && isValueChange(c.before ?? "", c.after ?? "")) {
        for (const at of pairs) {
          const before = textAt(base, at.base, c.before);
          const after = textAt(branch, at.branch, c.after);
          list.push({ top, item: it, kind: "value", at, before, after });
        }
      } else if (c.field === "text" && c.name !== "tail" && c.before && c.after) {
        for (const at of pairs) {
          const before = textAt(base, at.base, c.before);
          const after = textAt(branch, at.branch, c.after);
          list.push({ top, item: it, kind: "text", at, before, after });
        }
      } else if (c.field === "size" && c.name === undefined) {
        // A picture's size (`compareNodes`). A side with a name is an element's own (compare/geometry.ts): no value grows into it.
        for (const at of pairs) list.push({ top, item: it, kind: "size", at });
      } else other.add(top.id);
    }
    for (const child of it.children ?? []) visit(top, child);
  };
  for (const top of diff.items) visit(top, top);
  return { list, other };
}

/**
 * The top items the roots may yet explain —
 * every difference value-like (`screenDiffs`) and one of them a number — known before the page's requests are read.
 * Until then the list keeps them as the data item to come, not as items of their own. So does it neighbours that changed
 * places: the requests may yet show the network gave that order (`orderOfNetwork`).
 */
export function valueItems(diff: PageDiff, base: Version, branch: Version): Set<string> {
  const { list, other } = screenDiffs(diff, base, branch);
  // Words that changed beside the numbers: the item is not the numbers' alone (as before the words had a kind).
  const words = new Set(list.filter((s) => s.kind === "text").map((s) => s.top.id));
  return new Set([
    ...list
      .filter((s) => s.kind === "value" && !other.has(s.top.id) && !words.has(s.top.id))
      .map((s) => s.top.id),
    ...movedAmongNeighbours(diff, base.snapshot, branch.snapshot).map((i) => i.id),
  ]);
}

// ---------- the pair of versions ----------

interface Candidate {
  /** The first component whose input matched and output did not. */
  root: CompPair;
  /** The component right under it, whose input differs; null — the root drew the value itself. */
  below: CompPair | null;
  chain: CompPair[];
}

/**
 * Why a value differs, by its kind: each kind's verdict, stretch, key, place, words and chain are
 * one row of `RULES` (the roots).
 */
type Cause =
  /**
   * The candidate's own code computed it; the server was seen to send the same (evidence.ts). `above` —
   * requests of its chain asked the same and answered differently, excused because the branch changed the candidate's
   * own file — the verdict is probable.
   */
  | { kind: "front"; cand: Candidate; above?: RequestPair[] }
  /** What would be front had the server been seen: no evidence, and why. */
  | { kind: "unknown"; cand: Candidate; blind: Blind }
  /** The same request answered differently: the server's. */
  | ({ kind: "backend"; cand: Candidate | null; pair: RequestPair; field: string } & Matched)
  /** The versions asked the server different things. */
  | ({ kind: "input"; cand: Candidate | null; pair: RequestPair } & Matched)
  /**
   * The candidate's code asked the server again after an action in one version and not in
   * the other, so the other's answer is from before the action — the front's doing, not the server's.
   */
  | ({ kind: "again"; cand: Candidate; pair: RequestPair; again: Side } & Matched)
  /**
   * The value on screen is one base answers differently to the same request itself
   * (`RequestPair.noisy`) — neither version's doing; a person may mark it «always differs».
   */
  | ({ kind: "noise"; cand: Candidate | null; pair: RequestPair; leaf: NoisyLeaf } & Matched);

/**
 * How a request's cause was tied to the screen: `byValue` — a differing prop under the candidate is
 * an answer's value by its numbers alone, not by the field's name (`matchAnswer`). Absent — by the
 * name, or by the code that asked (its file in the request's stack).
 */
interface Matched {
  byValue?: boolean;
}

interface Building {
  cause: Cause;
  key: string;
  code: CodeRef | null;
  noCode?: string;
  screens: ScreenDiff[];
  /**
   * Every element on screen tied to this root was tied by value alone (`Matched`): the root's
   * `byValue`. Undefined — none tied yet (a root with nothing on screen is matched by nothing).
   */
  byValue?: boolean;
}

const lastKey = (field: string) => field.split(".").pop() ?? field;
const valueKey = (v: { base: Json; branch: Json }) =>
  `${JSON.stringify(v.base)}␟${JSON.stringify(v.branch)}`;
/**
 * An element's text shows a value: its digits among the text's digits («Visitors today · 1 219» shows
 * 1219), a value without digits as it is.
 */
const shows = (text: string, v: Json): boolean => {
  const said = shortValue(v);
  const digits = said.replace(/\D/g, "");
  return digits ? text.replace(/\D/g, "").includes(digits) : !!said && text.includes(said);
};
/** A text says a value whole: a number among its numbers («Like 11» says 11, «110» does not), a string as it is. */
const saysWhole = (text: string | undefined, v: Json): boolean => {
  const said = shortValue(v);
  const digits = said.replace(/\D/g, "");
  if (!text || !said) return false;
  if (!digits || typeof v === "string") return text.includes(said);
  return (text.match(/\d+(?:[\s,.]\d+)*/g) ?? []).some((n) => n.replace(/\D/g, "") === digits);
};
/** Worth matching by value alone: not a small count, not a flag. */
const telling = (v: Json) =>
  (typeof v === "number" && Math.abs(v) >= TELLING_NUMBER_MIN) ||
  (typeof v === "string" && v.length >= TELLING_STRING_MIN);

/** The differing values of the page's answers that tell by themselves (`requestSays` reads them). */
export type RequestLeaves = readonly Leaf[];

/** The page's requests, whoever asked: what their answers say differently, at a place of noise or not. */
export function requestLeaves(
  facts: { base: SideFacts; branch: SideFacts },
  page: string,
): RequestLeaves {
  return pairFacts(facts.base.requests, facts.branch.requests, page, {
    base: facts.base.actions,
    branch: facts.branch.actions,
  })
    .flatMap((p): Leaf[] => (p.again ? [] : [...p.noisy, ...p.answered]))
    .filter((l) => telling(l.base) && telling(l.branch));
}

/**
 * A number an item says has a request behind it, and the item grows from that (`causeOf`) whatever base's
 * other open says: a value base's answers say differently stays a noise item, as is done for noise with a request;
 * one the versions asked differently stays input (the demo's visit ticket), one the server answered otherwise
 * stays backend. Such a value needs no open.
 */
export function requestSays(item: DiffItem, leaves: RequestLeaves): boolean {
  if (!leaves.length) return false;
  return [item, ...(item.children ?? [])].some((it) =>
    it.changes.some(
      (c) =>
        c.field === "text" &&
        isValueChange(c.before ?? "", c.after ?? "") &&
        leaves.some((l) => shows(c.before ?? "", l.base) && shows(c.after ?? "", l.branch)),
    ),
  );
}

/**
 * Two versions on one page, and everything derived from them once: component chains, props
 * compared, labels, the answers' values by number — the analysis asks each many times.
 */
class Pairing implements EchoSource {
  readonly pairs: RequestPair[];
  /** The money each version's screen shows (the Effect writes cents in it). */
  readonly money: ScreenMoney;
  private readonly labels: Record<Side, Labels>;
  private readonly toBranch: Map<number, number>;
  private readonly toBase: Map<number, number>;
  private readonly memo = {
    aligned: new Map<string, CompPair[]>(),
    /** Masked props as JSON; null — cut to the limits. */
    props: new Map<string, string | null>(),
    leaves: new Map<string, Leaf[]>(),
    madeBy: new Map<string, RequestPair[]>(),
    echo: new Map<ScreenDiff, EchoRef>(),
  };
  /** Differing answer values by their two numbers: what a differing prop may be. */
  private readonly answers = new Map<string, Array<{ pair: RequestPair; leaf: Leaf }>>();
  /** The same of values at places of noise: looked at when no answer's value fits. */
  private readonly noisy = new Map<string, Array<{ pair: RequestPair; leaf: NoisyLeaf }>>();
  /** Every «where in the code» of this analysis — the map's files and the page's app, once. */
  readonly locator: Locator;
  /** Pairs that only carry on a value an earlier answer gave differently → that answer's pair (server-made.ts). */
  readonly carried: Map<RequestPair, RequestPair>;
  /** Answers whose one differing value the server made anew (server-made.ts). */
  readonly made: Map<RequestPair, NoisyLeaf>;

  constructor(
    readonly base: Version,
    readonly branch: Version,
    readonly ctx: PageContext,
  ) {
    this.locator = new Locator(ctx.files, ctx.app);
    this.pairs = pairFacts(base.facts.requests, branch.facts.requests, ctx.page, {
      base: base.facts.actions,
      branch: branch.facts.actions,
    }).map((p) =>
      // As an answer nobody read: no values compared, «not read» said.
      this.inFlight(p)
        ? { ...p, again: null, unread: "unread" as const, answer: "unread" as const, answered: [] }
        : p,
    );
    this.labels = { base: new Labels(base.snapshot), branch: new Labels(branch.snapshot) };
    this.money = new ScreenMoney({ base: base.snapshot, branch: branch.snapshot });
    this.toBranch = new Map(ctx.diff.pairs);
    this.toBase = new Map(ctx.diff.pairs.map(([b, r]) => [r, b] as const));
    const index =
      <L extends Leaf>(to: Map<string, Array<{ pair: RequestPair; leaf: L }>>) =>
      (pair: RequestPair, leaf: L) => {
        const k = valueKey(leaf);
        to.set(k, [...(to.get(k) ?? []), { pair, leaf }]);
      };
    this.carried = carriers(this.pairs);
    this.made = serverMade(this.pairs, this.carried, ctx.files, {
      base: base.facts.requests,
      branch: branch.facts.requests,
    });
    const [answer, noise] = [index(this.answers), index(this.noisy)];
    for (const pair of this.pairs) {
      for (const leaf of pair.answered) answer(pair, leaf);
      for (const leaf of pair.noisy) noise(pair, leaf);
    }
  }

  /**
   * A pair whose older answer's version did ask again after the action — its agent saw the
   * page start the request — and whose new answer is not read yet: no answer to compare, as one
   * nobody read, and no «did not request it again». The one rule of «not read»: `unreadStarts`.
   */
  private inFlight(p: RequestPair): boolean {
    if (!p.again) return false;
    const late = otherSide(p.again);
    const facts = (late === "base" ? this.base : this.branch).facts;
    const asked = askKey(p[late]);
    return unreadStarts(facts.front?.requests ?? [], facts.requests, facts.actions).some(
      (o) => askKey(o) === asked,
    );
  }

  /**
   * The one match of a pair with the requests a version's code started (its agent's log): the same
   * method, path and parameters, and `pred` of the start — who made it, when. The first such start.
   */
  askedBy(
    pair: RequestPair,
    side: Side,
    pred: (o: RequestOrigin) => boolean = () => true,
  ): RequestOrigin | undefined {
    const asked = pair[side];
    return (side === "base" ? this.base : this.branch).facts.front?.requests.find(
      (o) =>
        o.method === pair.method && o.path === asked.path && o.query === asked.query && pred(o),
    );
  }

  comp = (side: Side, i: number): CompFact | undefined =>
    (side === "base" ? this.base : this.branch).facts.front?.comps[i];

  get page(): string {
    return this.ctx.page;
  }

  get matched(): ReadonlyArray<readonly [number, number]> {
    return this.ctx.diff.pairs;
  }

  front(side: Side): FrontFacts | null {
    return (side === "base" ? this.base : this.branch).facts.front;
  }

  leafComp(at: NodePair): CompPair | undefined {
    return this.aligned(at)[0];
  }

  private props(side: Side, i: number) {
    return this.comp(side, i)?.props ?? {};
  }

  /**
   * The props of a component pair are equal (as masked JSON) and kept in full: props cut to the
   * limits (`isCut`) are equal as far as they were kept, which says nothing of the input.
   */
  sameProps([x, y]: CompPair): boolean {
    const json = (side: Side, i: number) => {
      const k = `${side}${i}`;
      let s = this.memo.props.get(k);
      if (s === undefined) {
        const props = this.props(side, i);
        s = isCut(props) ? null : JSON.stringify(props);
        this.memo.props.set(k, s);
      }
      return s;
    };
    const b = json("base", x);
    return b !== null && b === json("branch", y);
  }

  /** The props that differ between the two versions of a component. */
  leaves([x, y]: CompPair): Leaf[] {
    const k = `${x}␟${y}`;
    let l = this.memo.leaves.get(k);
    if (!l) {
      l = leafPairs(this.props("base", x), this.props("branch", y));
      this.memo.leaves.set(k, l);
    }
    return l;
  }

  private chainOf(side: Side, node: number | undefined): number[] {
    const f = (side === "base" ? this.base : this.branch).facts.front;
    if (!f || node === undefined) return [];
    const out: number[] = [];
    for (let c = f.owner[node] ?? -1; c >= 0 && out.length < 200; c = f.comps[c]?.parent ?? -1) {
      out.push(c);
    }
    return out;
  }

  /**
   * The two chains matched from the root down by name, leaf first. Empty when the leaves are not
   * the same component in both versions: the element is drawn by other code — not a value change.
   */
  aligned(at: NodePair): CompPair[] {
    const k = `${at.base}␟${at.branch}`;
    const have = this.memo.aligned.get(k);
    if (have) return have;
    const [b, r] = [
      this.chainOf("base", at.base).reverse(),
      this.chainOf("branch", at.branch).reverse(),
    ];
    const out: CompPair[] = [];
    for (let n = 0; n < Math.min(b.length, r.length); n++) {
      const [x, y] = [b[n] as number, r[n] as number];
      if (this.comp("base", x)?.name !== this.comp("branch", y)?.name) break;
      out.push([x, y]);
    }
    const chain = out.length === b.length && out.length === r.length ? out.reverse() : [];
    this.memo.aligned.set(k, chain);
    return chain;
  }

  candidate(at: NodePair): Candidate | null {
    const chain = this.aligned(at);
    for (let n = 0; n < chain.length; n++) {
      const p = chain[n] as CompPair;
      if (this.sameProps(p))
        return { root: p, below: n ? (chain[n - 1] as CompPair) : null, chain };
    }
    return null;
  }

  /** The node both versions have nearest above a node only one has. */
  pairedAbove(at: NodePair): NodePair | null {
    const side: Side = at.base !== undefined ? "base" : "branch";
    const nodes = (side === "base" ? this.base : this.branch).snapshot.nodes;
    for (let x = nodes[at[side] ?? -1]?.parent ?? -1; x >= 0; x = nodes[x]?.parent ?? -1) {
      const other = side === "base" ? this.toBranch.get(x) : this.toBase.get(x);
      if (other !== undefined)
        return side === "base" ? { base: x, branch: other } : { base: other, branch: x };
    }
    return null;
  }

  /**
   * The requests the candidate's own code made (its file in their stacks): the ones whose answer
   * can be the root's «backend» or «input» with a place in the code. None without a source (a
   * production build): a request of the page is not the root's because it differs.
   */
  madeBy(cand: Candidate): RequestPair[] {
    const src = this.comp("branch", cand.root[1])?.src;
    if (!src) return [];
    let own = this.memo.madeBy.get(src.file);
    if (!own) {
      own = this.pairs.filter((p) =>
        this.askedBy(p, "branch", (o) => o.stack.some((s) => s.file === src.file)),
      );
      this.memo.madeBy.set(src.file, own);
    }
    return own;
  }

  /** The files of the root's component and of every component above it in the chain. */
  private chainFiles(cand: Candidate): Set<string> {
    const k = cand.chain.findIndex((p) => p[1] === cand.root[1]);
    return new Set(
      cand.chain
        .slice(Math.max(0, k))
        .map((p) => this.comp("branch", p[1])?.src?.file)
        .filter((f): f is string => !!f),
    );
  }

  /**
   * The requests tied to the chain: the root's component or any above it made them (their files in
   * the stacks). The one set the evidence of a root reads (evidence.ts, the chain). None without
   * sources (a production build): nothing is tied, the page's requests speak instead.
   */
  chainPairs(cand: Candidate): RequestPair[] {
    const files = this.chainFiles(cand);
    if (!files.size) return [];
    return this.pairs.filter((p) =>
      this.askedBy(p, "branch", (o) => o.stack.some((s) => files.has(s.file))),
    );
  }

  /** What the evidence of the candidate's input reads (evidence.ts). */
  seen(cand: Candidate): Seen {
    return {
      chain: this.chainPairs(cand),
      pairs: this.pairs,
      past: { base: this.base.facts.front, branch: this.branch.facts.front },
      started: startedUnread(
        { base: this.base.facts, branch: this.branch.facts },
        this.chainFiles(cand),
      ),
    };
  }

  /**
   * Both versions asked the request on the page of these facts, not on an earlier page of the same
   * document (`SideFacts.pageFrom`).
   */
  askedHere(p: RequestPair): boolean {
    const here = (side: Side) => p[side].t0 >= (this[side].facts.pageFrom ?? -Infinity);
    return here("base") && here("branch");
  }

  /** The requests a front root's input came from (evidence.ts `fedBy`). */
  fedBy(cand: Candidate): RequestPair[] {
    return fedBy({ chain: this.chainPairs(cand), pairs: this.pairs });
  }

  /**
   * A differing answer value that is this differing prop: the same field and numbers, or telling
   * numbers — then `byValue`, and the verdict it gives is probable.
   */
  private matchAnswer<L extends Leaf>(
    leaves: Leaf[],
    answers: Map<string, Array<{ pair: RequestPair; leaf: L }>>,
  ): { pair: RequestPair; leaf: L; byValue: boolean } | null {
    for (const byName of [true, false]) {
      for (const l of leaves) {
        const hit = (answers.get(valueKey(l)) ?? []).find(({ leaf: a }) =>
          byName ? lastKey(a.field) === lastKey(l.field) : telling(a.base) && telling(a.branch),
        );
        if (hit) return { ...hit, byValue: !byName };
      }
    }
    return null;
  }

  /**
   * A value base answers differently itself that the candidate's own code asked for,
   * seen in the element's text in both versions (the candidate keeps it, no prop under it is it).
   */
  private noiseShown(cand: Candidate, own: RequestPair[], s: ScreenDiff): Cause | null {
    if (s.kind !== "value") return null;
    const at = (pairs: RequestPair[], fits: (l: NoisyLeaf) => boolean): Cause | null => {
      for (const pair of pairs) {
        if (pair.again) continue;
        const leaf = pair.noisy.find(
          (l) => fits(l) && shows(s.before ?? "", l.base) && shows(s.after ?? "", l.branch),
        );
        if (leaf) return { kind: "noise", cand, pair, leaf };
      }
      return null;
    };
    // A hook in a file of its own asks for the page (`useJson`), the component only draws: no request is the
    // candidate's, and the page's values that base says differently and that tell by themselves are what it shows.
    return at(own, () => true) ?? at(this.pairs, (l) => telling(l.base) && telling(l.branch));
  }

  /**
   * A text whose changed words are, whole, a value two answers said differently («KTFL» → «GMSC», `id` of
   * `POST /api`): that answer is its root — the noise there, a value the server made anew, the server's answer, or
   * what the versions asked differently. A pair that only carried the value on is its first answer's. Strings that tell
   * by themselves only; never the front's: words alone prove no computation.
   */
  textCause(s: ScreenDiff): Cause | null {
    const [before, after] = [s.before ?? "", s.after ?? ""];
    const says = (l: Leaf) =>
      typeof l.base === "string" &&
      typeof l.branch === "string" &&
      l.base !== l.branch &&
      telling(l.base) &&
      telling(l.branch) &&
      before.replace(l.base, "\u0000") === after.replace(l.branch, "\u0000");
    const same = (a: Leaf, b: Leaf) => valueKey(a) === valueKey(b);
    for (const p of this.pairs) {
      if (p.again || p.answer === "unread") continue;
      const leaf = [...p.answered, ...p.noisy].find(says);
      if (!leaf) continue;
      const pair = this.carried.get(p) ?? p;
      const noisy = pair.noisy.find((l) => same(l, leaf));
      if (noisy) return { kind: "noise", cand: null, pair, leaf: noisy };
      const made = this.made.get(pair);
      if (made && same(made, leaf)) return { kind: "noise", cand: null, pair, leaf: made };
      const own = pair.answered.find((l) => same(l, leaf));
      if (pair.ask === "same" && own)
        return { kind: "backend", cand: null, pair, field: own.field };
      if (pair.ask !== "same") return { kind: "input", cand: null, pair };
    }
    return null;
  }

  /**
   * Why the candidate's output differs: a differing prop under it that is an answer's value; else
   * the requests its own code made — asked differently (input), answered differently (backend);
   * else a value base answers differently itself (noise); else the candidate's own code
   * (front) — for a value only: a lone element or a size alone proves no computation.
   */
  causeOf(cand: Candidate, s: ScreenDiff): Cause | null {
    if (cand.below) {
      const hit = this.matchAnswer(this.leaves(cand.below), this.answers);
      if (hit) {
        const { pair, byValue } = hit;
        if (pair.again) return { kind: "again", cand, pair, again: pair.again, byValue };
        return pair.ask === "same"
          ? { kind: "backend", cand, pair, field: hit.leaf.field, byValue }
          : { kind: "input", cand, pair, byValue };
      }
      // A prop under it that is a value base answers differently itself.
      const noisy = this.matchAnswer(this.leaves(cand.below), this.noisy);
      if (noisy && !noisy.pair.again) return { kind: "noise", cand, ...noisy };
    }
    // An answer nobody read says nothing either way: it is not «answered differently».
    const own = this.madeBy(cand).filter((p) => p.answer !== "unread");
    // Answers of one window only — one from before an action the other version asked again
    // after is not «the server answered differently».
    const now = own.filter((p) => !p.again && p.answer === "differs");
    const asked = now.find((p) => p.ask === "differs");
    if (asked) return { kind: "input", cand, pair: asked };
    const answered = now.find((p) => p.ask === "same");
    if (answered) {
      return {
        kind: "backend",
        cand,
        pair: answered,
        field: answered.answered[0]?.field ?? "response",
      };
    }
    // Asked again in one version only: a row it gained or lost, a size, a value — all the front's.
    const pair = againOf(own);
    if (pair?.again) return { kind: "again", cand, pair, again: pair.again };
    const noise = this.noiseShown(cand, own, s);
    if (noise) return noise;
    if (s.kind !== "value") return null;
    const seen = this.seen(cand);
    const above = this.excusedAbove(cand, seen.chain);
    const blind = blindness(seen, above);
    if (blind) return { kind: "unknown", cand, blind };
    return above.length ? { kind: "front", cand, above } : { kind: "front", cand };
  }

  /**
   * The requests of the candidate's chain asked the same and answered differently
   * (of one window, read) — when the branch changed the candidate's own file. They do not forbid «front»: the change in
   * its own code is the evidence, what changed in them is an item of their own, and the verdict is said as probable.
   * A request its own file made never gets here: it is its backend or input (`causeOf`). The own file unchanged — a
   * function it calls changed, or nothing — none: what came back may be what it draws, by a context or a store.
   */
  private excusedAbove(cand: Candidate, chain: RequestPair[]): RequestPair[] {
    const src = this.comp("branch", cand.root[1])?.src;
    const own = src ? this.locator.fileAt(src.file) : undefined;
    return own?.hunks.some((h) => h.lines > 0) ? chain.filter(reanswered) : [];
  }

  /** What a person calls an element of this pair. */
  label(at: NodePair, fallback: string, sections = true): string {
    return at.branch !== undefined
      ? this.labels.branch.of(at.branch, fallback, sections)
      : this.labels.base.of(at.base, fallback, sections);
  }

  childless(side: Side, i: number): boolean {
    return this.labels[side].childless(i);
  }

  /** The title of the card or list item the element sits in; "" — in none. */
  entity(at: NodePair): string {
    return at.branch !== undefined
      ? this.labels.branch.entity(at.branch)
      : this.labels.base.entity(at.base ?? -1);
  }

  echoOf(s: ScreenDiff): EchoRef {
    const have = this.memo.echo.get(s);
    if (have) return have;
    const label = this.label(s.at, s.item.label);
    const value: ValuePair =
      s.kind === "value" || s.kind === "text"
        ? { what: label, base: s.before ?? "", branch: s.after ?? "" }
        : s.kind === "size"
          ? { what: label, base: "size", branch: "other size" }
          : s.at.base !== undefined
            ? { what: label, base: PRESENT, branch: ABSENT }
            : { what: label, base: ABSENT, branch: PRESENT };
    const echo = { page: this.ctx.page, label, value, keys: [] };
    this.memo.echo.set(s, echo);
    return echo;
  }

  /** A component the element stands in is given this value of the answer, by the field's name. */
  given(at: NodePair, value: Leaf): boolean {
    return this.aligned(at).some((c) =>
      this.leaves(c).some(
        (l) => valueKey(l) === valueKey(value) && lastKey(l.field) === lastKey(value.field),
      ),
    );
  }

  /** The screen element of a root whose own value is exactly this one (an answer's field, a prop). */
  showing(b: Building, value: { base: Json; branch: Json }): ScreenDiff | undefined {
    const k = valueKey(value);
    const text = b.screens.find(
      (s) =>
        s.kind === "text" &&
        typeof value.base === "string" &&
        typeof value.branch === "string" &&
        (s.before ?? "").includes(value.base) &&
        (s.after ?? "").includes(value.branch),
    );
    if (text) return text;
    return b.screens.find((s) => {
      const leaf = s.kind === "value" ? this.aligned(s.at)[0] : undefined;
      return !!leaf && this.leaves(leaf).some((x) => valueKey(x) === k);
    });
  }
}

// ---------- the roots ----------

/** The candidate's component in the branch: the root's, or the one that asked. */
const rootComp = (cand: Candidate | null, pr: Pairing): CompFact | undefined =>
  cand ? pr.comp("branch", cand.root[1]) : undefined;

/**
 * The key of a root in the candidate's code: its place, named by it. Unknown and asked again keep
 * the key they would have as front: read later, it is the same item. A component without its source
 * (a production build) is keyed by the branch's one change in the front, when there is one
 * (`soleFront`): the key a development build gives it — not React's sources, not a minified name.
 * A place in no function (a module's constant) is named by nothing: every
 * component that reads it is the same item — the component's name is not the place's.
 */
function codeKey(cause: { cand: Candidate }, code: CodeRef | null, pr: Pairing): string {
  const comp = rootComp(cause.cand, pr);
  const place = code ?? (comp && !comp.src ? pr.locator.soleFront() : null);
  const name = place ? (place.name ?? "") : (comp?.name ?? "?");
  return `code␟${place?.file ?? "?"}␟${name}`;
}

/** The front's place of the candidate's code; no source in a development build is said differently. */
function frontPlace(c: CompFact, pr: Pairing, o?: { imports?: boolean }): FrontPlace {
  const place = pr.locator.frontCode(c, o);
  // No source in a development build is not a production build: say so differently.
  return place?.noCode && pr.branch.facts.front?.react === "dev"
    ? { code: null, noCode: NO_DEBUG }
    : place;
}

/**
 * Where a request asked again in one version only is in the code — the front's change in
 * the candidate's file (its own requests are the ones compared), named by the candidate: the
 * component that asks, not the nearest function above the hunk (`withScopes` is approximate).
 * Without a change in the front it is no root: the same code asked at another moment.
 */
function againCode(c: CompFact | undefined, pr: Pairing): FrontPlace {
  if (!c) return null;
  const place = frontPlace(c, pr);
  if (!place?.code) return place;
  const own = c.src ? pr.locator.fileAt(c.src.file)?.path : undefined;
  return { code: own === place.code.file ? { ...place.code, name: c.name } : place.code };
}

/** The value the changed code computes: a prop under the root named in the hunk's added lines. */
function frontHeadline(b: Building, pr: Pairing): ScreenDiff | undefined {
  const values = b.screens.filter((s) => s.kind === "value");
  const code = b.code;
  if (!code) return values[0];
  const f = pr.locator.file(code.file);
  const end = code.endLine ?? code.line;
  const words = new Set(
    (f?.addedLines ?? [])
      .filter((l) => l.line >= code.line && l.line <= end)
      .flatMap((l) => l.text.match(/[A-Za-z_$][\w$]*/g) ?? []),
  );
  for (const s of values) {
    for (const p of pr.candidate(s.at)?.chain ?? []) {
      for (const l of pr.leaves(p)) {
        if (!words.has(lastKey(l.field))) continue;
        const target = pr.showing({ ...b, screens: values }, l);
        if (target) return target;
      }
    }
  }
  // No field names it: the value the changed file's own component draws, not one that only reached
  // the file by its imports (a timer's tick) — that one is what follows, or noise, not the cause.
  return values.find((s) => drawnByFile(s, code.file, pr)) ?? values[0];
}

/** The element's candidate component sits in this changed file: its own code, not an import's, computes it. */
function drawnByFile(s: ScreenDiff, file: string, pr: Pairing): boolean {
  const c = pr.candidate(s.at);
  const src = c ? rootComp(c, pr)?.src : undefined;
  return !!src && pr.locator.fileAt(src.file)?.path === file;
}

/**
 * A request's root: the first element that shows one of its values (`leaves`), else the first value
 * on screen — everything on screen is its echo.
 */
const requestHeadline = (b: Building, pr: Pairing, leaves: Leaf[]): ScreenDiff | undefined =>
  leaves.map((l) => pr.showing(b, l)).find(Boolean) ??
  b.screens.find((s) => s.kind === "value" || s.kind === "text");

/** Rows of the list a removed or added element sits in, in each version: «4 → 2». */
function listCount(pr: Pairing, s: ScreenDiff): ValuePair | null {
  const list = pr.pairedAbove(s.at);
  if (!list || list.base === undefined || list.branch === undefined) return null;
  const nodesOf = (side: Side) => (side === "base" ? pr.base : pr.branch).snapshot.nodes;
  const tag = (
    s.at.base !== undefined ? nodesOf("base")[s.at.base] : nodesOf("branch")[s.at.branch ?? -1]
  )?.tag;
  const count = (side: Side, at: number) =>
    nodesOf(side).filter((n) => n.parent === at && n.tag === tag).length;
  const name = pr.label({ branch: list.branch }, nodesOf("base")[list.base]?.testid ?? "List");
  return {
    what: name,
    base: String(count("base", list.base)),
    branch: String(count("branch", list.branch)),
  };
}

interface Described {
  label: string;
  values: ValuePair[];
  sentence: string;
  noEvidence?: string;
  request?: DataRoot["request"];
  path: DataRoot["path"];
  noise?: DataRoot["noise"];
  markable?: DataRoot["markable"];
  table?: AnswerTable;
}

/** Rows of the band's table past which it says «N more». */
const TABLE_ROWS = 40;

/** The request as each version asked it — the method, the path, the query. */
const askedLine = (p: RequestPair): ValuePair => {
  const at = (r: RequestPair["base"]) => `${r.path}${r.query ? `?${r.query}` : ""}`;
  return { what: p.method, base: at(p.base), branch: at(p.branch) };
};
const shown = (v: Json): string => (typeof v === "string" ? v : JSON.stringify(v));
const capped = (rows: ValuePair[]): Pick<AnswerTable, "rows" | "more"> =>
  rows.length > TABLE_ROWS
    ? { rows: rows.slice(0, TABLE_ROWS), more: rows.length - TABLE_ROWS }
    : { rows };

/** A backend root's field in every row of the answer, the rows that did not change too. */
function fieldTable(pair: RequestPair, field: string): AnswerTable {
  const rows = fieldPairs(pair.base.value ?? null, pair.branch.value ?? null, field).map((l) => ({
    what: l.entity ?? l.path,
    base: shown(l.base),
    branch: shown(l.branch),
  }));
  return { asked: askedLine(pair), field, ...capped(rows) };
}

/** An input root's rows — which rows of the answer each version got, by name, base's order first. */
function rowsTable(pair: RequestPair): AnswerTable {
  const base = rowNames(pair.base.value ?? null);
  const branch = rowNames(pair.branch.value ?? null);
  const all = [...base, ...branch.filter((n) => !base.includes(n))];
  const rows = all.map((what) => ({
    what,
    base: base.includes(what) ? PRESENT : ABSENT,
    branch: branch.includes(what) ? PRESENT : ABSENT,
  }));
  return {
    asked: askedLine(pair),
    ...capped(rows),
    counts: { base: base.length, branch: branch.length },
  };
}

/** What a root's words are made of: the root being built, its headline, its own and echo values. */
interface Said {
  b: Building;
  pr: Pairing;
  head: ScreenDiff | undefined;
  /** More elements the root draws itself (Found.ownAt). */
  own: ScreenDiff[];
  /** The echo's values. */
  shown: ValuePair[];
  /** The page's elements whose words changed. */
  texts: readonly ScreenDiff[];
}

/** A root drawn from the candidate's own output: its headline's label and its own values. */
function ownValues(cand: Candidate, { pr, head, own }: Said) {
  const e = head ? pr.echoOf(head) : null;
  const values = (head ? [head, ...own] : []).map((s) => pr.echoOf(s).value);
  return { label: e?.label ?? rootComp(cand, pr)?.name ?? "Value", values };
}

function describeFront(c: Extract<Cause, { kind: "front" }>, s: Said): Described {
  const { label, values } = ownValues(c.cand, s);
  const above = c.above ?? [];
  return {
    label,
    values,
    sentence: above.length ? SENTENCE.frontAbove : SENTENCE.front,
    path: {
      request: {
        state: "same",
        facts: [...s.pr.fedBy(c.cand), ...above].map(requestFact),
      },
      // A response above it changed — by its own item, not by this root: it follows that one.
      response: above.length
        ? { state: "follows", facts: above.flatMap((p) => p.answered.map((l) => asPair(l))) }
        : { state: "same", facts: [] },
      screen: { state: "differs", facts: [...values, ...s.shown] },
    },
  };
}

/** What a probable front root names — the requests above it and their fields that changed. */
function aboveOf(c: Cause): DataRoot["answeredAbove"] | undefined {
  const above = c.kind === "front" ? (c.above ?? []) : [];
  if (!above.length) return undefined;
  return {
    request: [...new Set(above.map(pairName))].join(", "),
    fields: [...new Set(above.flatMap((p) => p.answered.map((l) => lastKey(l.field))))],
  };
}

function describeUnknown(c: Extract<Cause, { kind: "unknown" }>, s: Said): Described {
  const { label, values } = ownValues(c.cand, s);
  const { blind } = c;
  return {
    label,
    values,
    sentence: unknownSentence(blind.why),
    noEvidence: blind.why,
    // The screen is seen to differ; whether it broke there is not known.
    path: {
      request: blind.request,
      response: blind.response,
      screen: { state: "unknown", facts: [...values, ...s.shown] },
    },
  };
}

/**
 * The screen after an answer that differs, when no element is the root's echo. An element whose words the branch changed too
 * («12» → «Like 11») is an item of its own, yet it shows the value: the screen follows. Nothing but a small number says it is
 * the answer's — not known. No element shows it — the same.
 */
function screenSaying(answered: readonly Leaf[], { pr, texts }: Said): LegFacts {
  const says = texts.flatMap((s) => {
    const leaf = answered.find((l) => saysWhole(s.before, l.base) && saysWhole(s.after, l.branch));
    if (!leaf) return [];
    const sure = pr.given(s.at, leaf) || (telling(leaf.base) && telling(leaf.branch));
    return [{ value: pr.echoOf(s).value, sure }];
  });
  const sure = says.filter((x) => x.sure);
  const facts = (sure.length ? sure : says).map((x) => x.value);
  return { state: sure.length ? "follows" : says.length ? "unknown" : "same", facts };
}

/** A request's root after the request: the screen its echo, the list's rows, the answers. */
function afterRequest(pair: RequestPair, s: Said, leaves: readonly Leaf[] = pair.answered) {
  const { b, pr, shown } = s;
  const screen: LegFacts = shown.length
    ? { state: "follows", facts: shown }
    : screenSaying(leaves, s);
  const only = b.screens.find((s) => s.kind === "only");
  const rows = only ? listCount(pr, only) : null;
  const count = (v: Json | undefined) =>
    Array.isArray(v) ? `${v.length} in response` : "different";
  const answers = [
    { what: "response", base: count(pair.base.value), branch: count(pair.branch.value) },
    ...pair.answered.map((l) => asPair(l)),
  ];
  return { screen, rows, answers };
}

function describeAgain(c: Extract<Cause, { kind: "again" }>, s: Said): Described {
  const { pair } = c;
  const { screen, rows, answers } = afterRequest(pair, s);
  const what = pairName(pair);
  const e = s.head ? s.pr.echoOf(s.head) : null;
  const asked = (side: Side) => (side === c.again ? ASKED_AGAIN : NOT_ASKED_AGAIN);
  return {
    // The element that shows the difference, else the list that gained or lost rows, else the request.
    label: e?.label ?? rows?.what ?? what,
    values: e
      ? [e.value]
      : rows
        ? [
            {
              what: rows.what,
              base: rowsWord(Number(rows.base)),
              branch: rowsWord(Number(rows.branch)),
            },
          ]
        : [],
    sentence: againSentence(c.again),
    request: { method: pair.method, path: pair.template, resource: pair.resource },
    path: {
      request: {
        state: "differs",
        facts: [{ what, base: asked("base"), branch: asked("branch") }],
      },
      response: { state: "follows", facts: answers, ...rowsOf(pair) },
      screen,
    },
  };
}

function describeBackend(c: Extract<Cause, { kind: "backend" }>, s: Said): Described {
  const { pair, field } = c;
  const leaves = fieldLeaves(c);
  const { screen } = afterRequest(pair, s, leaves);
  return {
    label: `${pair.method} ${pair.resource} · ${field}`,
    // The numbers as the screen shows them, when an element shows exactly them; else cents as money.
    values: leaves.map((l) => {
      const raw = asPair(l, l.entity ?? field);
      const on = s.pr.showing(s.b, l);
      if (on) return { ...raw, base: on.before ?? raw.base, branch: on.after ?? raw.branch };
      return { ...raw, ...s.pr.money.cents(l) };
    }),
    sentence: SENTENCE.backend,
    ...markableOf(
      pair,
      leaves.map((l) => ({
        field: placeOf(l.path),
        base: typeof l.base === "string" ? l.base : "",
        branch: typeof l.branch === "string" ? l.branch : "",
      })),
      true,
    ),
    request: { method: pair.method, path: pair.template, resource: pair.resource, field },
    table: fieldTable(pair, field),
    path: {
      request: { state: "same", facts: [requestFact(pair)] },
      response: { state: "differs", facts: leaves.map((l) => asPair(l)), ...rowsOf(pair) },
      screen,
    },
  };
}

/**
 * The fields of a request's root a person may mark «always differs» (`DataRoot.markable`): none when one version has no
 * such value — that is a change, not a value made up anew. `randomOnly` — only when the values read as made up.
 */
function markableOf(
  pair: RequestPair,
  values: Array<{ field: string; base: string; branch: string }>,
  randomOnly: boolean,
): Pick<DataRoot, "markable"> {
  if (!values.length || values.some((v) => v.base === ABSENT || v.branch === ABSENT)) return {};
  const random = values.every((v) => looksRandom(v.base, v.branch));
  if (randomOnly && !random) return {};
  const fields = [...new Set(values.map((v) => v.field))];
  return {
    markable: {
      fields: fields.map((field) => ({ request: pair.request, field })),
      ...(random ? { random: true as const } : {}),
    },
  };
}

function describeInput(c: Extract<Cause, { kind: "input" }>, s: Said): Described {
  const { pair } = c;
  const { screen, rows, answers } = afterRequest(pair, s);
  return {
    label: rows
      ? rowsLabel(rows.what, Number(rows.base), Number(rows.branch))
      : sentLabel(
          pairName(pair),
          pair.asked.map((a) => a.what),
        ),
    ...markableOf(
      pair,
      pair.asked.map((a) => ({ field: sentField(a.what), base: a.base, branch: a.branch })),
      // Rows came or went with it: what it asked for is a change to look at, unless it reads as made up.
      rows !== undefined,
    ),
    values: rows ? [...pair.asked, rows] : pair.asked,
    sentence: inputSentence(pair.asked),
    table: rowsTable(pair),
    request: {
      method: pair.method,
      path: pair.template,
      resource: pair.resource,
      param: pair.asked.map((a) => a.what).join(", "),
    },
    path: {
      request: { state: "differs", facts: pair.asked },
      response: { state: "follows", facts: answers, ...rowsOf(pair) },
      screen,
    },
  };
}

/**
 * «GET /api/stats · visitors», the element's values as the
 * screen shows them, «base answers differently each time»; the server response «varies», and the
 * evidence — what base answered there to the same request twice.
 */
function describeNoise(c: Extract<Cause, { kind: "noise" }>, s: Said): Described {
  const { pair, leaf } = c;
  const { screen } = afterRequest(pair, s);
  const [first, again] = leaf.seen ?? [];
  return {
    label: `${pair.method} ${pair.resource} · ${leaf.field}`,
    values: [s.head ? s.pr.echoOf(s.head).value : asPair(leaf, leaf.entity ?? leaf.field)],
    sentence: leaf.minted ? SENTENCE.made : SENTENCE.noise,
    request: {
      method: pair.method,
      path: pair.template,
      resource: pair.resource,
      field: leaf.field,
    },
    path: {
      request: { state: "same", facts: [requestFact(pair)] },
      response: { state: "varies", facts: [asPair(leaf)] },
      screen,
    },
    noise: {
      request: pair.request,
      field: leaf.place,
      ...(leaf.seen
        ? { seen: { first: shortValue(first ?? null), again: shortValue(again ?? null) } }
        : {}),
      ...(leaf.marked ? { marked: true as const } : {}),
      ...(leaf.minted ? { minted: true as const } : {}),
    },
  };
}

/** A backend root's values: its field's in the answer. */
const fieldLeaves = (c: Extract<Cause, { kind: "backend" }>): Leaf[] =>
  c.pair.answered.filter((l) => l.field === c.field);

/**
 * What the root component gave out differently: the differing props of the components right under
 * it, the headline element's first — in each screen's own chain (one root, several outputs).
 */
function rootOutputs(
  b: Building,
  pr: Pairing,
  head: ScreenDiff | undefined,
  cand: Candidate,
): ValuePair[] {
  const out = new Map<string, ValuePair>();
  for (const s of [head, ...b.screens].filter((x): x is ScreenDiff => !!x)) {
    const chain = pr.aligned(s.at);
    const k = chain.findIndex((p) => p[1] === cand.root[1]);
    const below = k > 0 ? (chain[k - 1] as CompPair) : null;
    if (!below) continue;
    const name = pr.comp("branch", below[1])?.name ?? "";
    for (const l of pr.leaves(below)) {
      const v = asPair(l, `${name}.${l.field}`);
      out.set(`${v.what}␟${v.base}␟${v.branch}`, v);
    }
  }
  return [...out.values()].slice(0, 12);
}

function chainLinks(b: Building, pr: Pairing, head: ScreenDiff | undefined): ChainLink[] {
  const { cause } = b;
  const cand = cause.cand;
  const links: ChainLink[] = [];
  const reqLink = (p: RequestPair, role: ChainLink["role"]): ChainLink => ({
    kind: "request",
    name: `${p.method} ${p.base.path}${p.base.query ? `?${p.base.query}` : ""}`,
    code: null,
    role,
    input: p.asked,
    output: p.answered.map((l) => asPair(l)),
    note: pairNote(p),
  });
  const rule = ruleOf(cause);
  // A root drawn from the screen: its requests passed the value on — or, asked the same and answered
  // differently, may have brought it (an unknown root's): a role of their own, not «same».
  const role = (p: RequestPair) => (!rule.screen ? "root" : reanswered(p) ? "new-answer" : "same");
  // In the order of their names, not of the moments they were asked: two requests of one page asked
  // at once come in either order, and the chain is the same chain.
  links.push(
    ...rule
      .requests(cause, pr)
      .map((p) => reqLink(p, role(p)))
      .sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0)),
  );
  if (cand) {
    const c = pr.comp("branch", cand.root[1]);
    if (c) {
      const front = rule.screen;
      // A front root in a function the component calls (`convert` in TotalBanner): named by it.
      const fn = front && b.code?.name && b.code.name !== c.name ? b.code.name : null;
      links.push({
        kind: "component",
        name: fn ? `${fn} · in ${c.name}` : c.name,
        code: front ? b.code : c.src ? pr.locator.codeOfSource(c.src, c.name) : null,
        role: front ? "root" : "echo",
        input: [],
        output: rootOutputs(b, pr, head, cand),
        note: front ? "same input in both versions" : "input came from the server",
      });
    }
    const below = new Set<string>();
    for (const s of b.screens) {
      const chain = pr.aligned(s.at);
      const k = chain.findIndex((p) => p[1] === cand.root[1]);
      for (const p of chain.slice(0, Math.max(0, k)))
        below.add(pr.comp("branch", p[1])?.name ?? "");
    }
    below.delete("");
    if (below.size) {
      links.push({
        kind: "component",
        name: [...below].join(" · "),
        code: null,
        role: "echo",
        input: [],
        output: [],
        note: "input came from above",
      });
    }
  }
  const shown = [head, ...b.screens.filter((s) => s !== head && s.kind === "value")].filter(
    (s): s is ScreenDiff => !!s,
  );
  if (shown.length) {
    links.push({
      kind: "screen",
      name: LEG_WORD.screen,
      code: null,
      role: "echo",
      input: [],
      output: shown.map((s) => pr.echoOf(s).value),
    });
  }
  return links;
}

/** What one kind of root is: its verdict, the stretch that broke, and how it is keyed, placed and said. */
interface Rule<C extends Cause> {
  verdict: Verdict;
  /** The stretch of «Request → Server response → Screen» that broke; null — not known. */
  leg: Leg | null;
  /**
   * Drawn from the candidate's own output (front, or what would be front had the server been seen):
   * its headline is its own value, its component the chain's root, its requests what fed it. Else
   * the root is a request: its headline the first element that shows one of its values, everything
   * on screen its echo.
   */
  screen: boolean;
  /** The root's identity across pages and rounds: read again, the same item. */
  key(c: C, code: CodeRef | null, pr: Pairing): string;
  /** Where in the branch's code; null — no root (not the branch's doing). */
  code(c: C, pr: Pairing): FrontPlace;
  head(c: C, b: Building, pr: Pairing): ScreenDiff | undefined;
  describe(c: C, s: Said): Described;
  /** The requests of the chain: the root's own, or the ones its input came from. */
  requests(c: C, pr: Pairing): RequestPair[];
}

/**
 * Every kind of root in one table:
 * a new kind is a new row.
 */
const RULES: { [K in Cause["kind"]]: Rule<Extract<Cause, { kind: K }>> } = {
  front: {
    verdict: "front",
    leg: "screen",
    screen: true,
    key: codeKey,
    code: (c, pr) => {
      const comp = rootComp(c.cand, pr);
      return comp ? frontPlace(comp, pr) : null;
    },
    head: (_, b, pr) => frontHeadline(b, pr),
    describe: describeFront,
    // What fed it; a request above it answered differently too — named, «same ask · new answer».
    requests: (c, pr) => [...pr.fedBy(c.cand), ...(c.above ?? [])],
  },
  unknown: {
    verdict: "unknown",
    leg: null,
    screen: true,
    key: codeKey,
    code: (c, pr) => {
      const comp = rootComp(c.cand, pr);
      if (!comp) return null;
      // The front did not change, the server did, and what it sent was not seen: the root may be
      // there — an unknown root without a place. Neither changed: not the branch's doing (null).
      // A hunk of imports only is no place a value could have broken in (nothing proves it here).
      const place = frontPlace(comp, pr, { imports: false });
      if (place) return place;
      // The front changed, in imports only: the values differ, so the root stays — placeless.
      if (frontPlace(comp, pr)) return { code: null, noCode: NO_PLACE };
      return pr.locator.serverChanged() ? { code: null, noCode: NO_FRONT_CHANGE } : null;
    },
    head: (_, b, pr) => frontHeadline(b, pr),
    describe: describeUnknown,
    // Every request the chain made, as it was read.
    requests: (c, pr) => pr.chainPairs(c.cand),
  },
  backend: {
    verdict: "backend",
    leg: "response",
    screen: false,
    key: (c) => `api␟${c.pair.method} ${c.pair.resource}␟${c.field}`,
    code: (c, pr) => {
      const code = pr.locator.backendCode(c.field, c.pair.base.path);
      if (code) return { code };
      return { code: null, noCode: pr.locator.serverChanged() ? NO_PLACE : NO_SERVER_CHANGE };
    },
    head: (c, b, pr) => requestHeadline(b, pr, fieldLeaves(c)),
    describe: describeBackend,
    requests: (c) => [c.pair],
  },
  input: {
    verdict: "input",
    leg: "request",
    screen: false,
    key: (c) => `input␟${pairName(c.pair)}␟${c.pair.asked.map((a) => a.what).join(",")}`,
    code: (c, pr) => {
      const origin = pr.askedBy(c.pair, "branch");
      const code = pr.locator.inputCode(origin?.stack ?? []);
      return code ? { code } : { code: null, noCode: NO_CODE.input };
    },
    head: (c, b, pr) => requestHeadline(b, pr, c.pair.answered),
    describe: describeInput,
    requests: (c) => [c.pair],
  },
  again: {
    verdict: "front",
    // Asked again in one version only: the request stretch broke, though the front is the cause.
    leg: "request",
    screen: false,
    key: codeKey,
    code: (c, pr) => againCode(rootComp(c.cand, pr), pr),
    head: (c, b, pr) => requestHeadline(b, pr, c.pair.answered),
    describe: describeAgain,
    requests: (c) => [c.pair],
  },
  noise: {
    verdict: "noise",
    // The server response: base gives it differently each time by itself.
    leg: "response",
    screen: false,
    key: (c) => `noise␟${c.pair.request}␟${c.leaf.place}`,
    // Not the branch's doing: its place only when the branch changed the server there too.
    code: (c, pr) => {
      const code = pr.locator.backendCode(c.leaf.field, c.pair.base.path);
      return code ? { code } : { code: null, noCode: NO_CODE.noise };
    },
    head: (c, b, pr) => requestHeadline(b, pr, [c.leaf]),
    describe: describeNoise,
    requests: (c) => [c.pair],
  },
};

/** The row of a cause's kind (each row takes only its own kind: `RULES` keeps them apart). */
const ruleOf = (c: Cause): Rule<Cause> => RULES[c.kind] as Rule<Cause>;

/**
 * The verdict's gate: the answer a backend root
 * rests on reads a table that a step done in one version only wrote to (`RequestFact.after`, the keeper's word). The
 * versions' databases differ there, and «same request, the server's response changed» may be that write, not the
 * branch's code.
 */
const writtenBefore = (c: Cause): WrittenIn | undefined =>
  c.kind === "backend" ? (c.pair.base.after ?? c.pair.branch.after) : undefined;

/**
 * Such a root without its verdict, the step said instead («click “Pay” — done in branch only», the words of the step's own
 * item): the same item (its key — read again once the databases are reset, it is the backend item again), the way as
 * seen (the response does differ), the request no Root cause but «same ask · new answer», and no place in the code
 * claimed for it.
 */
function withoutVerdict(root: DataRoot, w: WrittenIn): DataRoot {
  const why = ONE_VERSION.line(w.step, w.side);
  const { byValue: _, ...rest } = root;
  return {
    ...rest,
    verdict: "unknown",
    leg: null,
    sentence: unknownSentence(why),
    noEvidence: why,
    writtenIn: w,
    code: null,
    noCode: root.noCode ?? NO_CODE.oneVersion(why),
    chain: root.chain.map((l) =>
      l.kind === "request" && l.role === "root" ? { ...l, role: "new-answer" } : l,
    ),
  };
}

function rootOf(b: Building, pr: Pairing, silent: Silent[], texts: readonly ScreenDiff[]): Found {
  const { cause } = b;
  const rule = ruleOf(cause);
  const head = rule.head(cause, b, pr);
  // A root component that draws the value itself (`Percent`): what it draws on another card is
  // the root again, not its echo (demo/branches/README.md: calc-leaf — «no Effect»). The same
  // component as the root's, its changed code in that component's own file (a helper inside
  // `Percent.tsx` too); a function it calls from elsewhere (`convert`) keeps its echo. A component
  // of the changed file with another name computes its own value just the same: its code is in the
  // diff, so it is no echo of someone else's root. Without a place the name is all there is.
  const drawer = rule.screen ? rootComp(cause.cand, pr) : undefined;
  const drawsItself = (s: ScreenDiff) => {
    const c = drawer ? pr.candidate(s.at) : null;
    const comp = c && !c.below ? pr.comp("branch", c.root[1]) : undefined;
    if (!comp) return false;
    if (!b.code) return comp.name === drawer?.name;
    return !!comp.src && pr.locator.fileAt(comp.src.file)?.path === b.code.file;
  };
  const rest = rule.screen ? b.screens.filter((s) => s !== head) : b.screens;
  const own = rest.filter((s) => s.kind === "value" && drawsItself(s));
  const echoScreens = rest.filter((s) => !own.includes(s));
  const { echo, echoAt } = effectOf(
    pr,
    echoScreens.map((s) => ({ ref: pr.echoOf(s), at: [s.at] })),
    cause.cand ? cause.cand.root[1] : null,
    silent,
    b.screens.concat(head ? [head] : []).map((s) => s.at),
  );
  const d = rule.describe(cause, { b, pr, head, own, shown: echo.map((e) => e.value), texts });
  const above = aboveOf(cause);
  const said: DataRoot = {
    key: b.key,
    verdict: rule.verdict,
    leg: rule.leg,
    path: d.path,
    sentence: d.sentence,
    ...(d.noEvidence ? { noEvidence: d.noEvidence } : {}),
    ...(b.byValue ? { byValue: true } : {}),
    ...(above ? { answeredAbove: above } : {}),
    label: d.label,
    values: d.values,
    code: b.code,
    ...(b.noCode ? { noCode: b.noCode } : {}),
    ...(d.request ? { request: d.request } : {}),
    ...(d.table ? { table: d.table } : {}),
    chain: chainLinks(b, pr, head),
    echo,
    ...(d.noise ? { noise: d.noise } : {}),
    ...(d.markable ? { markable: d.markable } : {}),
  };
  const wrote = writtenBefore(cause);
  const root = wrote ? withoutVerdict(said, wrote) : said;
  // No value on screen, rows gone or added (calc-input): the list they belong to is the root's
  // element — outlined with its number in both versions.
  const only = head ? undefined : b.screens.find((s) => s.kind === "only");
  const list = only ? pr.pairedAbove(only.at) : null;
  return {
    root,
    at: head ? head.at : list,
    ...(head
      ? {
          item: head.item,
          ...(rule.screen && !drawsItself(head) ? { headEcho: pr.echoOf(head) } : {}),
        }
      : {}),
    ownAt: own.map((s) => s.at),
    echoAt,
    items: [],
  };
}

/** The roots of the values that differ between two versions on one page. */
export function compareVersions(base: Version, branch: Version, ctx: PageContext): Found[] {
  const pr = new Pairing(base, branch, ctx);
  const { list, other } = screenDiffs(ctx.diff, base, branch);
  const building = new Map<string, Building>();
  const add = (cause: Cause, screen: ScreenDiff | null) => {
    const rule = ruleOf(cause);
    const place = rule.code(cause, pr);
    if (!place) return null;
    const key = rule.key(cause, place.code, pr);
    let b = building.get(key);
    if (!b) {
      b = {
        cause,
        key,
        code: pr.locator.declared(place.code),
        ...(place.noCode ? { noCode: place.noCode } : {}),
        screens: [],
      };
      building.set(key, b);
    }
    if (screen) {
      // The root's words are the changed file's own component's: the first element grouped here
      // may be one that only reached the file by its imports.
      const file = b.code?.file;
      if (
        file &&
        b.cause.kind === cause.kind &&
        (cause.kind === "front" || cause.kind === "unknown") &&
        drawnByFile(screen, file, pr) &&
        !b.screens.some((x) => drawnByFile(x, file, pr))
      ) {
        b.cause = cause;
      }
      b.screens.push(screen);
      b.byValue = (b.byValue ?? true) && "byValue" in cause && !!cause.byValue;
    }
    return key;
  };

  /** Top item id → the keys its differences grew from (null — one did not). */
  const grew = new Map<string, Set<string | null>>();
  // Values first: they decide the roots; sizes and lone elements join a root they explain.
  const order = [...list].sort((a, b) => Number(a.kind !== "value") - Number(b.kind !== "value"));
  for (const s of order) {
    const at = s.kind === "only" ? (pr.pairedAbove(s.at) ?? {}) : s.at;
    const cand =
      s.kind !== "text" && at.base !== undefined && at.branch !== undefined
        ? pr.candidate(at)
        : null;
    const cause = s.kind === "text" ? pr.textCause(s) : cand ? pr.causeOf(cand, s) : null;
    const key = cause ? add(cause, s) : null;
    grew.set(s.top.id, (grew.get(s.top.id) ?? new Set()).add(key));
  }

  // Answers that differ for the same request, nothing on screen: backend roots of their own — of
  // one window: a request one version asked again after an action is no server's change; and of
  // this page: what an earlier page of the document asked, nothing here showing it, is not this page's.
  // A pair that only carries on an earlier answer's value is that answer's; a value the server made anew is noise.
  for (const p of pr.pairs) {
    if (p.again || !pr.askedHere(p) || pr.carried.has(p)) continue;
    const made = pr.made.get(p);
    if (made) {
      add({ kind: "noise", cand: null, pair: p, leaf: made }, null);
      continue;
    }
    if (p.ask === "same") {
      for (const field of new Set(p.answered.map((l) => l.field))) {
        add({ kind: "backend", cand: null, pair: p, field }, null);
      }
    } else if (p.answer === "differs") add({ kind: "input", cand: null, pair: p }, null);
  }

  const silent = silentOf(pr);
  const texts = list.filter((s) => s.kind === "text");
  const found = [...building.values()].map((b) => rootOf(b, pr, silent, texts));
  for (const [top, keys] of grew) {
    if (other.has(top) || keys.size !== 1 || keys.has(null)) continue;
    const [key] = keys;
    found.find((f) => f.root.key === key)?.items.push(top);
  }
  return found;
}
