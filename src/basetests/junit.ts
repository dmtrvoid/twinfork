// The reader of a JUnit XML report (what `node --test --test-reporter=junit` and `vitest run --reporter=junit`
// write). Pure: text in, cases out. ~Forty lines because the format's one corner we need is small: a
// `<testcase>` with or without a `<failure>`/`<error>` child. Anything else in the file is not ours to judge.
import type { TestCase } from "./types.js";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1]?.toLowerCase() === "x" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
  });

/** The inside of a tag: a `>` in a quoted attribute (node writes `name="a &lt;b>"`) does not end it. */
const INSIDE = `(?:[^>"]|"[^"]*")*`;
const TESTCASE = new RegExp(String.raw`<testcase\b(${INSIDE}?)(/>|>([\s\S]*?)</testcase>)`, "g");
const FAILURE = new RegExp(String.raw`<(failure|error)\b(${INSIDE}?)(/>|>([\s\S]*?)</\1>)`);
const SKIPPED = /<skipped\b/;

const attr = (tag: string, name: string): string => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? decode(m[1] ?? "") : "";
};

/**
 * The cases in a report. `file` is the test file the command was asked to run: a case that is the runner's record of the
 * file itself — named by its path, or by its name — is marked `fileLevel` (the file did not load; there is no test to name).
 * Skipped and todo cases are `ok` — they said nothing against the code — and marked `skipped`: not a pass (a test
 * turned off in the branch is «silenced», never «✓ passes»). A report with no `<testcase>` at all gives no cases.
 */
export function parseJunit(xml: string, file?: string): TestCase[] {
  const out: TestCase[] = [];
  const name = file?.split("/").pop();
  for (const m of xml.matchAll(TESTCASE)) {
    const tag = m[1] ?? "";
    const body = m[3] ?? "";
    const caseName = attr(tag, "name");
    const failure = FAILURE.exec(body);
    const message = failure
      ? (
          attr(failure[2] ?? "", "message") ||
          decode((failure[4] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "")).trim()
        )
          .split("\n")
          .slice(0, 12)
          .join("\n")
          .trim()
      : "";
    const fileLevel = !!file && (caseName === name || caseName.endsWith(`/${name}`));
    const skipped = !failure && SKIPPED.test(body);
    out.push({
      name: caseName,
      ok: !failure,
      message,
      ...(fileLevel ? { fileLevel } : {}),
      ...(skipped ? { skipped } : {}),
    });
  }
  return out;
}
