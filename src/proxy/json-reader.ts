// JSON read as it comes, piece by piece, never whole: the proxy's copy of a JSON answer (json-copy.ts)
// gives its shape and its masked value from the stream, so an answer of any size has them without
// being held («a JSON answer over 1 MB has no shape»). Strict: it accepts what
// JSON.parse accepts and refuses what it refuses (json-reader.test.ts holds the two side by side);
// a refusal is a SyntaxError, thrown from `write` or `end`. Strings are decoded by JSON.parse itself.
// No recursion: any depth of nesting is a stack of frames.

/** What a reader tells, in document order. */
export interface JsonEvents {
  /** An object (`array` false) or an array starts. */
  open(array: boolean): void;
  /** The key of the next value of the open object. */
  key(name: string): void;
  /** A string, a number, a boolean or null. */
  value(v: string | number | boolean | null): void;
  /** The open object or array ends. */
  close(): void;
}

/** What may come next. */
const Want = {
  /** A value (the root, after `:`, after `,` in an array). */
  Value: 0,
  /** A value or `]` — right after `[`. */
  ValueOrEnd: 1,
  /** A key or `}` — right after `{`. */
  KeyOrEnd: 2,
  /** A key — after `,` in an object. */
  Key: 3,
  Colon: 4,
  /** `,` or the end of the open container. */
  Next: 5,
  /** Nothing but white space: the root value is complete. */
  Done: 6,
} as const;
type Want = (typeof Want)[keyof typeof Want];

const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const NUMBER_RUN = /[-+.eE0-9]*/y;
const PLAIN = /[^"\\]*/y;
const LITERALS: Record<string, [string, boolean | null]> = {
  t: ["true", true],
  f: ["false", false],
  n: ["null", null],
};

const fail = (): never => {
  throw new SyntaxError("not JSON");
};

export class JsonReader {
  private readonly sinks: JsonEvents[];
  private want: Want = Want.Value;
  /** Open containers: true — an array. */
  private readonly stack: boolean[] = [];
  /** Text of a token cut by the end of a piece: a number, a literal, an escape. */
  private carry = "";
  /** The raw text of the string being read (without its quotes), or null — not in a string. */
  private parts: string[] | null = null;
  private stringIsKey = false;

  constructor(sinks: JsonEvents[]) {
    this.sinks = sinks;
  }

  /** The next piece of the text. */
  write(piece: string): void {
    this.read(this.carry + piece, false);
  }

  /** The text is complete: a SyntaxError unless it was one whole JSON value. */
  end(): void {
    this.read(this.carry, true);
    if (this.parts !== null || this.want !== Want.Done) fail();
  }

  private read(s: string, final: boolean) {
    this.carry = "";
    let i = 0;
    if (this.parts !== null) {
      i = this.string(s, 0, final);
      if (i < 0) return;
    }
    const n = s.length;
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) {
        i++;
        continue;
      }
      const ch = s[i] as string;
      if (ch === '"') {
        if (this.want === Want.Key || this.want === Want.KeyOrEnd) this.stringIsKey = true;
        else if (this.wantsValue()) this.stringIsKey = false;
        else fail();
        this.parts = [];
        i = this.string(s, i + 1, final);
        if (i < 0) return;
      } else if (ch === "{" || ch === "[") {
        if (!this.wantsValue()) fail();
        const array = ch === "[";
        for (const k of this.sinks) k.open(array);
        this.stack.push(array);
        this.want = array ? Want.ValueOrEnd : Want.KeyOrEnd;
        i++;
      } else if (ch === "}" || ch === "]") {
        const array = ch === "]";
        const ok =
          this.stack.at(-1) === array &&
          (this.want === Want.Next || this.want === (array ? Want.ValueOrEnd : Want.KeyOrEnd));
        if (!ok) fail();
        this.stack.pop();
        for (const k of this.sinks) k.close();
        this.afterValue();
        i++;
      } else if (ch === ",") {
        if (this.want !== Want.Next) fail();
        this.want = this.stack.at(-1) ? Want.Value : Want.Key;
        i++;
      } else if (ch === ":") {
        if (this.want !== Want.Colon) fail();
        this.want = Want.Value;
        i++;
      } else if (ch === "-" || (c >= 0x30 && c <= 0x39)) {
        if (!this.wantsValue()) fail();
        NUMBER_RUN.lastIndex = i;
        NUMBER_RUN.exec(s);
        const end = NUMBER_RUN.lastIndex;
        if (end === n && !final) {
          this.carry = s.slice(i);
          return;
        }
        const text = s.slice(i, end);
        if (!NUMBER.test(text)) fail();
        this.emit(Number(text));
        i = end;
      } else if (ch in LITERALS) {
        if (!this.wantsValue()) fail();
        const [word, v] = LITERALS[ch] as [string, boolean | null];
        if (n - i < word.length && !final && word.startsWith(s.slice(i))) {
          this.carry = s.slice(i);
          return;
        }
        if (!s.startsWith(word, i)) fail();
        this.emit(v);
        i += word.length;
      } else {
        fail();
      }
    }
  }

  private wantsValue(): boolean {
    return this.want === Want.Value || this.want === Want.ValueOrEnd;
  }

  private afterValue() {
    this.want = this.stack.length ? Want.Next : Want.Done;
  }

  private emit(v: string | number | boolean | null) {
    for (const k of this.sinks) k.value(v);
    this.afterValue();
  }

  /**
   * Reads string text from `i` (just past the opening quote, or where the last piece stopped):
   * the index after the closing quote, or -1 — the piece ended inside the string.
   */
  private string(s: string, i: number, final: boolean): number {
    const parts = this.parts as string[];
    const from = i;
    for (;;) {
      PLAIN.lastIndex = i;
      PLAIN.exec(s);
      i = PLAIN.lastIndex;
      if (i >= s.length) {
        parts.push(s.slice(from));
        return -1;
      }
      if (s[i] === '"') {
        parts.push(s.slice(from, i));
        this.parts = null;
        // JSON.parse decodes the escapes and refuses what JSON refuses (control characters, `\x`).
        const text = JSON.parse(`"${parts.join("")}"`) as string;
        if (this.stringIsKey) {
          for (const k of this.sinks) k.key(text);
          this.want = Want.Colon;
        } else this.emit(text);
        return i + 1;
      }
      // A backslash: its escape must be whole in this piece, or it waits for the next one.
      const len = s[i + 1] === "u" ? 6 : 2;
      if (i + len > s.length) {
        if (final) fail();
        parts.push(s.slice(from, i));
        this.carry = s.slice(i);
        return -1;
      }
      i += len; // the escape stays in the raw text
    }
  }
}
