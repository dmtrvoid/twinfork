// «Refactoring» as the agent says it: the section `## Refactoring` of the branch's `.twinfork/intent.md`, a line per place —
// «- `apps/api/src/money.ts:38` — one rounding helper instead of three». It is the agent's word on a change nothing on screen can
// show: the person reads it beside what Twinfork saw for itself, and a difference found says the word did not hold. Pure: no git here.

/** One line of the section: the place and the reason. */
export interface RefactoringNote {
  file: string;
  /** A line of the branch's version inside the change; absent — every change of the file. */
  line?: number;
  why: string;
}

const HEADING = /^#{1,6}\s/;
const OURS = /^#{1,6}\s+refactoring\s*:?\s*$/i;
const LINE = /^\s*[-*]\s+`([^`]+?)(?::(\d+))?`\s*(?:[—–:-]+\s*)?(.*)$/;

/** A line without a reason says nothing to a person: it is left out, as one that names no place. */
export function refactoringNotes(intent: string | null): RefactoringNote[] {
  const notes: RefactoringNote[] = [];
  let ours = false;
  for (const text of intent?.split(/\r?\n/) ?? []) {
    if (HEADING.test(text)) ours = OURS.test(text);
    const [, file, line, why] = (ours && LINE.exec(text)) || [];
    if (file && why?.trim())
      notes.push({ file, ...(line ? { line: Number(line) } : {}), why: why.trim() });
  }
  return notes;
}

/** The agent's word on an edit: each of its parts is under a note; the reasons, each once. Undefined — it did not say so. */
export function refactoringOf(
  parts: ReadonlyArray<{ file: string; start: number; end: number }>,
  notes: readonly RefactoringNote[],
): string | undefined {
  const of = (p: (typeof parts)[number]) =>
    notes.find(
      (n) =>
        n.file === p.file &&
        (n.line === undefined || (n.line >= p.start && n.line <= Math.max(p.start, p.end))),
    );
  const said = parts.map(of);
  // A line names one place of the change, and the rest of it is the same cause: its files named are enough.
  const files = new Set(said.flatMap((n) => (n ? [n.file] : [])));
  if (!parts.length || parts.some((p) => !files.has(p.file))) return undefined;
  return [...new Set(said.flatMap((n) => (n ? [n.why] : [])))].join(" · ");
}
