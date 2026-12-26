// What is wrong with a file a person or an agent wrote, in Twinfork's words: by the kind of the fault and its path, never
// the sentence of a parser or of the schema library.
import type { z } from "zod";

/**
 * How such a file is parsed: the library words nothing — a message the schema itself gives stays — and each issue keeps
 * what was found, so that `formFault` tells a missing field from a wrong one. Its words hold only after such a parse.
 */
export const OWN_WORDS = { error: () => "", reportInput: true };

const TYPES: Partial<Record<string, string>> = {
  string: "a string",
  number: "a number",
  array: "a list",
  object: "an object",
  record: "an object",
  boolean: "true or false",
};

/** The words of one kind of fault, to go after its path. */
export function kindWords(issue: z.core.$ZodIssue | undefined): string {
  if (issue?.code === "invalid_type") {
    const type = TYPES[issue.expected];
    if (type) return `must be ${type}`;
  }
  if (issue?.code === "unrecognized_keys") return "unknown field";
  if (issue?.code === "invalid_value") {
    const values = issue.values.map(String).join(", ");
    return issue.values.length === 1 ? `must be ${values}` : `must be one of ${values}`;
  }
  return "is not in the form Twinfork reads";
}

/** A required field that is not there, or holds nothing. */
function missing(issue: z.core.$ZodIssue): boolean {
  if (issue.code === "too_small")
    return issue.input === "" || (Array.isArray(issue.input) && !issue.input.length);
  return (
    issue.input === undefined &&
    ["invalid_type", "invalid_value", "invalid_union"].includes(issue.code)
  );
}

/** One fault of the form, whole; `at` — where the value parsed stands in the file. */
export function formFault(issue: z.core.$ZodIssue | undefined, at: PropertyKey[] = []): string {
  const steps = [...at, ...(issue?.path ?? [])];
  const path = steps.map(String).join(".");
  if (issue?.message) return path ? `${path}: ${issue.message}` : issue.message;
  if (issue && path && missing(issue)) return `it has no ${path}`;
  if (issue?.code === "unrecognized_keys")
    return issue.keys.map((k) => `${[...steps, k].join(".")}: ${kindWords(issue)}`).join(", ");
  return path ? `${path}: ${kindWords(issue)}` : `it ${kindWords(issue)}`;
}

/** A file that does not parse; `line` — where, when known. */
export const unreadable = (file: string, format: "JSON" | "YAML", line?: number): string =>
  `${file} is cut off or is not ${format}${line ? ` (line ${line})` : ""}`;

/** The line of `text` at the position the error of `JSON.parse` names; undefined — it names none. */
export function jsonLine(text: string, error: unknown): number | undefined {
  // At the end of the message only: what stands before may quote the file.
  const at = /JSON at position (\d+)(?: \(line \d+ column \d+\))?$/.exec((error as Error).message);
  return at ? text.slice(0, Number(at[1])).split("\n").length : undefined;
}
