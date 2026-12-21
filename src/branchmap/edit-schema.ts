// The pieces of a changed database (edit-piece.ts): a statement of a migration, a model or a field of a Prisma schema — tied by
// the table's or the column's name however it is written (`audit_log`, `AuditLog`, `auditLog`). A leaf for edits.ts.
import {
  type Around,
  changedLines,
  type EditedFile,
  newPiece,
  type Piece,
  plain,
  wordsOf,
} from "./edit-piece.js";

export const SCHEMA_FILE = /\.(?:sql|prisma)$/;
/** Code in a folder of migrations: `migrations/…`, `db/migrate/…` of JS or TS (not the types of one). */
export const MIGRATION_CODE = /(^|\/)(migrations?|migrate)\/(?:.*\/)?[^/]+(?<!\.d)\.[cm]?[jt]s$/i;
/** A migration itself, not a helper beside: its name starts with its number or its time, `20240201_delivery.js`. */
const ONE_MIGRATION = /(^|\/)\d+[^/]*$/;
export const isMigrationCode = (path: string): boolean =>
  MIGRATION_CODE.test(path) && ONE_MIGRATION.test(path);
/** What the database keeps is written there. */
export const keepsSchema = (path: string): boolean =>
  SCHEMA_FILE.test(path) || isMigrationCode(path);

interface Block {
  from: number;
  to: number;
  gives: string[];
  takes: string[];
  /** The table it changes or reads, when it stands there already. */
  on?: string[];
  /** What of the database it says something of, the same in a migration and in the schema: `item.category`. */
  of: string[];
}

export function schemaPieces(f: EditedFile, around: Around): Piece[] {
  const pieces: Piece[] = [];
  for (const side of ["+", "-"] as const) {
    const text = (side === "+" ? f.branch : f.base) ?? "";
    const lines = text.split("\n");
    const changed = changedLines(f, side);
    const blocks = f.path.endsWith(".sql") ? statementsOf(text) : modelsOf(lines, changed);
    const of = new Map<Block | number, Piece>();
    for (const [line, hunk] of changed) {
      if (!lines[line - 1]?.trim()) continue;
      const block = blocks.find((b) => b.from <= line && b.to >= line);
      const key = block ?? hunk;
      const p = of.get(key) ?? newPiece(f.path);
      of.set(key, p);
      (side === "+" ? p.now : p.was).add(line);
      const fresh = (names: string[]) =>
        names.filter((n) => around.fresh(side, n)).map((n) => `${side}t:${plain(n)}`);
      for (const n of fresh(block?.gives ?? [])) p.gives.add(n);
      for (const n of fresh(block?.takes ?? [])) p.takes.add(n);
      for (const n of block?.of ?? [])
        if (n.includes("–")) p.with.add(`relation:${f.path}:${n}`);
        else (f.path.endsWith(".sql") ? p.gives : p.takes).add(`db:${n}`);
      if (f.path.endsWith(".sql"))
        for (const n of block?.gives ?? []) p.gives.add(`made:${f.path}:${plain(n)}`);
      for (const n of block?.on ?? []) p.takes.add(`made:${f.path}:${plain(n)}`);
    }
    pieces.push(...of.values());
  }
  // A line of base and the line it became.
  f.hunks.forEach((h, i) => {
    for (const p of pieces)
      if (h.oldEnd - h.oldStart === h.end - h.start && h.end >= h.start)
        for (let n = 0; n <= h.end - h.start; n++)
          if (p.now.has(h.start + n) || p.was.has(h.oldStart + n))
            p.with.add(`line:${f.path}:${i}:${n}`);
  });
  return pieces;
}

/** Words of the language, not names. */
const SQL_WORD =
  /^(?:alter|table|type|add|drop|column|constraint|foreign|primary|unique|key|references|on|delete|update|insert|into|set|null|not|default|cascade|restrict|index|create|using|with|to|rename|value|values|before|after|if|exists|only|from|where|and|or|text|integer|boolean|timestamp|data|check)$/i;

const NAME = '["`\\[]?(?:\\w+["`\\]]?\\.["`\\[]?)?(\\w+)["`\\]]?';

/** The statements of an SQL text with the comment above each; what each creates or drops, and what it only names. */
function statementsOf(text: string): Block[] {
  const out: Block[] = [];
  const clean = text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/--[^\n]*/g, (m) => " ".repeat(m.length))
    .replace(/\$(\w*)\$[\s\S]*?\$\1\$|'(?:[^']|'')*'/g, (m) =>
      // A value of an enum is a name; any other text is not.
      /^'\w+'$/.test(m) ? m : m.replace(/[^\n]/g, "x"),
    );
  let line = 1;
  let from = 1;
  let start = 0;
  const all = (said: string, re: string) =>
    [...said.matchAll(new RegExp(re, "gi"))].map((m) => m[1] ?? "").filter(Boolean);
  const close = (end: number) => {
    const said = clean.slice(start, end);
    if (!said.trim()) return;
    const made = `(?:create|drop|add)\\s+(?:unique\\s+)?(?:table|type|view|index|function|sequence|trigger|constraint|policy)\\s+(?:if\\s+(?:not\\s+)?exists\\s+)?${NAME}`;
    const column = `\\b(?:add|drop|rename|alter)\\s+column\\s+(?:if\\s+(?:not\\s+)?exists\\s+)?${NAME}`;
    // A statement on the table another statement of this file makes or renames is a part of that.
    const table = all(
      said,
      `\\b(?:alter\\s+(?:table|type)|on|into|update)\\s+(?:only\\s+)?(?:if\\s+exists\\s+)?${NAME}`,
    )[0];
    const whole = all(
      said,
      `\\b(?:create|drop)\\s+(?:table|type|view)\\s+(?:if\\s+(?:not\\s+)?exists\\s+)?${NAME}`,
    )[0];
    const home = table ?? whole;
    out.push({
      on: table ? [table] : [],
      of: home
        ? [...new Set([home, ...(whole ? [] : wordsOf(said).filter((w) => !SQL_WORD.test(w)))])]
            .map((w) => (w === home ? (whole ? plain(home) : "") : `${plain(home)}.${plain(w)}`))
            .filter(Boolean)
        : [],
      from,
      to: line,
      gives: [
        ...all(said, made),
        ...all(said, column),
        ...all(said, `\\brename\\s+[^;]*?\\bto\\s+${NAME}`),
      ],
      takes: wordsOf(said),
    });
  };
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === ";") {
      close(i);
      start = i + 1;
      from = line + 1;
    }
    if (clean[i] === "\n") line++;
  }
  close(clean.length);
  return out;
}

/** The models of a Prisma schema: one that came or went whole, or the fields of one that only changed inside. */
function modelsOf(lines: readonly string[], changed: ReadonlyMap<number, number>): Block[] {
  const out: Block[] = [];
  const models = new Set(lines.flatMap((l) => /^\s*model\s+(\w+)/.exec(l)?.[1] ?? []));
  /** Both ends of a relation: `notes Note[]` in one model, `user User` in the other. */
  const relation = (model: string, line: string): string[] => {
    const type = /^\s*\w+\s+(\w+)/.exec(line)?.[1] ?? "";
    return models.has(type) ? [`${[plain(model), plain(type)].sort().join("–")}`] : [];
  };
  lines.forEach((l, i) => {
    const head = /^\s*(?:model|enum|type|view)\s+(\w+)\s*\{/.exec(l);
    if (!head?.[1]) return;
    let to = i;
    while (to < lines.length - 1 && !/^\s*\}/.test(lines[to] ?? "")) to++;
    const body = lines.slice(i + 1, to);
    const whole = lines.slice(i, to + 1).every((b, k) => !b.trim() || changed.has(i + 1 + k));
    const table = [
      head[1],
      ...body.flatMap((b) => /@@map\(\s*(?:name:\s*)?"([^"]+)"/.exec(b)?.[1] ?? []),
    ];
    if (whole) {
      const mapped = body.flatMap((b) => /@@map\(\s*(?:name:\s*)?"([^"]+)"/.exec(b)?.[1] ?? []);
      let from = i;
      while (/^\s*\/\//.test(lines[from - 1] ?? "")) from--;
      out.push({
        from: from + 1,
        to: to + 1,
        gives: [head[1], ...mapped],
        takes: [],
        of: table.map(plain),
      });
    } else
      body.forEach((b, k) => {
        out.push({
          from: i + 2 + k,
          to: i + 2 + k,
          gives: fieldOf(b),
          takes: [],
          of: [
            ...table.flatMap((t) =>
              [...fieldOf(b), ...listedIn(b)].map((x) => `${plain(t)}.${plain(x)}`),
            ),
            ...relation(head[1] ?? "", b),
          ],
        });
      });
    // The head of a model that stood there: it was renamed.
    if (!whole)
      out.push({ from: i + 1, to: i + 1, gives: [head[1]], takes: [], of: [plain(head[1])] });
  });
  return out;
}

/** The fields an index or a relation is on: `@@index([projectId])`, `@relation(fields: [noteId], …)`; an enum's value. */
function listedIn(line: string): string[] {
  const lists = [...line.matchAll(/(?:@@\w+\(\s*|fields:\s*)\[([^\]]*)\]/g)].map((m) => m[1] ?? "");
  const value = /^\s*(\w+)\s*$/.exec(line)?.[1];
  return [...lists.flatMap(wordsOf), ...(value ? [value] : [])];
}

/** A field's names: in the code and in the base (`@map`). */
function fieldOf(line: string): string[] {
  const name = /^\s*(\w+)\s+\w/.exec(line)?.[1];
  const map = /@map\(\s*(?:name:\s*)?"([^"]+)"/.exec(line)?.[1];
  return name ? [name, ...(map ? [map] : [])] : [];
}
