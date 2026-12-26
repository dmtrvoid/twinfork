// What `twinfork replay --reasons` sends the keeper to play. Every place to look for is told by its change's lines against everyone
// else's (`CodeOf`): sent whole with each, the lines of a big branch would not fit a request. They go once, and a place names them by
// their number.
import { z } from "zod";
import type { CodeOf, CodePiece } from "../compare/change-numbers.js";
import type { PlayItem } from "../compare/replay.js";

type Look = NonNullable<PlayItem["looks"]>[number];

const line = z.number().int();
const at = z.number().int().min(0);
const PieceSchema: z.ZodType<CodePiece> = z.object({
  file: z.string(),
  start: line,
  end: line,
  oldStart: line,
  oldEnd: line,
  lines: z.array(z.tuple([line, line])).optional(),
});
const PiecesSchema = z.array(PieceSchema).max(20_000);
const CodeSchema = z.object({ own: z.array(at), others: z.array(at) });

export function bodyOf(items: readonly PlayItem[]) {
  const pieces: CodePiece[] = [];
  const numbers = new Map<string, number>();
  const numberOf = (p: CodePiece): number => {
    const key = JSON.stringify(p);
    const n = numbers.get(key) ?? pieces.push(p) - 1;
    numbers.set(key, n);
    return n;
  };
  const told = (c: CodeOf) => ({ own: c.own.map(numberOf), others: c.others.map(numberOf) });
  const look = ({ code, ...x }: Look) => (code ? { ...x, code: told(code) } : x);
  return {
    items: items.map(({ looks, ...i }) => (looks ? { ...i, looks: looks.map(look) } : i)),
    ...(pieces.length ? { pieces } : {}),
  };
}

/** The lines a place of the request names; null — they cannot be read. Said by none — undefined. */
export function codeReader(raw: unknown): (code: unknown) => CodeOf | null | undefined {
  const pieces = PiecesSchema.safeParse(raw ?? []);
  return (code) => {
    if (code === undefined) return undefined;
    const read = CodeSchema.safeParse(code);
    if (!read.success || !pieces.success) return null;
    const of = (ns: number[]) => ns.map((n) => pieces.data[n]);
    const [own, others] = [of(read.data.own), of(read.data.others)];
    const whole = (ps: (CodePiece | undefined)[]): ps is CodePiece[] => !ps.includes(undefined);
    return whole(own) && whole(others) ? { own, others } : null;
  };
}
