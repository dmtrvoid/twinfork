// What the app's services wrote to their log while a change's way was at its last step: no page shows it. The agent names words of the
// line (`ReasonScenario.log`), and the way is shown when the versions differ in the lines with these words — a log is full of what
// differs by itself (a time taken, another order), so a difference elsewhere in it says nothing of the change. Pure.
import { maskIds } from "../text/normalize.js";
import { LOG_READ_MS, LOG_REST_MS } from "../text/rules.js";
import { SIDES, type Side } from "../types.js";
import { sameLine, type TextDiff, textDiff } from "./text-answer.js";

/** By service: where its log ended, bytes; `text` — what was written since the place asked about. */
export type ServiceLogs = Record<string, { end: number; text?: string }>;
export type PairLogs = Record<Side, ServiceLogs>;
/** From where each log is read. */
export type LogMarks = Record<Side, Record<string, number>>;

/** The logs under the pages: `after` — the step they were written at, `of` — by service (`TextDiff.path`). */
export interface ShownLogs {
  after: string;
  of: readonly TextDiff[];
}

/** Colours and other codes of a terminal: no words of the line. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the codes
const CODES = /\u001b\[[0-9;?]*[ -/]*[@-~]|[\u0000-\u0008\u000b-\u001f\u007f]/g;
const plain = (text: string): string => text.replace(/\r\n/g, "\n").replace(CODES, "");

const NO_IDS: ReadonlySet<string> = new Set();
/** A line without what each run writes otherwise: a time, how long it took, the process, a generated id. */
const settled = (line: string): string =>
  maskIds(
    sameLine(
      line
        .replace(/\b1\d{12}\b/g, "⟨t⟩")
        .replace(/("pid":\s*)\d+/g, "$1⟨n⟩")
        .replace(/\b\d+(?:\.\d+)?\s?(?:ms|µs|μs|ns)\b/g, "⟨t⟩"),
    ),
    NO_IDS,
  );

/** The lines of one log with the words, in any order: two requests at once are written as they come. */
const saying = (text: string, words: string): string =>
  text
    .split("\n")
    .filter((l) => l.includes(words))
    .map(settled)
    .sort()
    .join("\n");

const textsOf = (logs: PairLogs, service: string): Record<Side, string> => ({
  base: plain(logs.base[service]?.text ?? ""),
  branch: plain(logs.branch[service]?.text ?? ""),
});
const servicesOf = (logs: PairLogs): string[] => [
  ...new Set(SIDES.flatMap((side) => Object.keys(logs[side]))),
];

/** What the versions wrote otherwise: of the services whose lines with the words differ, the whole of what they wrote. */
export const logDiffs = (logs: PairLogs, words: string): TextDiff[] =>
  servicesOf(logs).flatMap((service) => {
    const texts = textsOf(logs, service);
    if (saying(texts.base, words) === saying(texts.branch, words)) return [];
    const diff = textDiff(service, texts, settled);
    return diff ? [diff] : [];
  });

/** `unread` — the keeper did not tell; `silent` — neither wrote a line with the words; `alike` — both the same. */
export type LogFound = { diffs: TextDiff[] } | { not: "unread" | "silent" | "alike" };

/** One way's log: marked before its last step, read after it until what is said there has come to rest. */
export class LogWatch {
  private marks: LogMarks | null = null;
  private asked: { n: number; by: number } | null = null;
  private last: { logs: PairLogs; key: string; since: number } | null = null;

  constructor(
    readonly words: string,
    /** The step the log is read of, in words. */
    readonly after: string,
    private readonly ask: (since: LogMarks | null) => number,
  ) {}

  mark(now: number): void {
    this.asked = { n: this.ask(null), by: now + LOG_READ_MS };
  }

  /** Where the logs end is still being told: the step waits, or its first lines would be missed. */
  marking(now: number): boolean {
    return !this.marks && !!this.asked && now < this.asked.by;
  }

  /** The keeper's reply to `n`; null — it did not tell. */
  told(n: number, logs: PairLogs | null, now: number): void {
    if (this.asked?.n !== n) return;
    this.asked = null;
    if (!logs) return;
    if (!this.marks) {
      const ends = (of: ServiceLogs) =>
        Object.fromEntries(Object.entries(of).map(([service, { end }]) => [service, end]));
      this.marks = { base: ends(logs.base), branch: ends(logs.branch) };
      return;
    }
    const key = JSON.stringify(
      servicesOf(logs).map((s) => {
        const texts = textsOf(logs, s);
        return [s, ...SIDES.map((side) => saying(texts[side], this.words))];
      }),
    );
    this.last = { logs, key, since: this.last?.key === key ? this.last.since : now };
  }

  /**
   * What is there, asked again until `until`; null — not told yet. A difference counts once it stood for a while: one version
   * writes a line a moment before the other.
   */
  look(now: number, until: number): LogFound | null {
    if (!this.marks) return { not: "unread" };
    if (this.asked && now < this.asked.by) return null;
    const { last } = this;
    if (last) {
      const diffs = logDiffs(last.logs, this.words);
      const rested = now - last.since >= LOG_REST_MS;
      if (diffs.length && rested) return { diffs };
      if (now >= until && rested) {
        const some = servicesOf(last.logs).some((s) =>
          Object.values(textsOf(last.logs, s)).some((t) => saying(t, this.words)),
        );
        return { not: some ? "alike" : "silent" };
      }
    }
    if (now >= until + LOG_READ_MS) return { not: last ? "alike" : "unread" };
    this.asked = { n: this.ask(this.marks), by: now + LOG_READ_MS };
    return null;
  }
}
