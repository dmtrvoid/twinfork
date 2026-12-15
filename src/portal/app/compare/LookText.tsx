// A look change said in colours, not codes: the words of look-words.ts — «text colour #1a5fb4 → #0b3d91
// darker» — with each colour drawn as a swatch of what it paints: a text colour, a background or a fill as a
// dot filled with it, a border or a stroke as a ring of it. The code stays in the swatch's title and its accessible name: the agent's
// words (`feedback.md`) and a search keep it. Any other text is drawn as it is.
import { Fragment, type ReactNode } from "react";
import { COLOUR, type LookPart, PART_WORDS, SWATCH_OF } from "../../../text/look-words.js";

const PARTS = Object.entries(PART_WORDS) as [LookPart, string][];

/** A colour as what it paints: a text colour, a background or a fill — a dot filled with it; a border or a stroke — a ring of it. */
function Swatch({ colour, part }: { colour: string; part: LookPart }) {
  const kind = SWATCH_OF[part];
  return (
    <span
      data-swatch={kind}
      role="img"
      aria-label={colour}
      title={colour}
      className="inline-flex size-4 shrink-0 rounded-full align-middle ring-1 ring-border"
      style={kind === "frame" ? { boxShadow: `inset 0 0 0 3px ${colour}` } : { background: colour }}
    />
  );
}

/** One «part colours → colours word» piece: its colours as swatches. */
function Piece({ text }: { text: string }) {
  const part = PARTS.find(([, w]) => text.startsWith(`${w} `))?.[0];
  if (!part) return <>{text}</>;
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(COLOUR)) {
    const i = m.index ?? 0;
    out.push(text.slice(at, i));
    out.push(<Swatch key={i} colour={m[0]} part={part} />);
    at = i + m[0].length;
  }
  out.push(text.slice(at));
  return <span className="inline-flex flex-wrap items-center gap-1">{out}</span>;
}

/** A line or a side of a look change with its colours as swatches; another text as it is. */
export function LookText({ text }: { text: string }) {
  if (!hasLook(text)) return <>{text}</>;
  const pieces = text.split(" · ");
  return (
    <>
      {pieces.map((p, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one fixed line, in order
        <Fragment key={i}>
          {i > 0 && " · "}
          <Piece text={p} />
        </Fragment>
      ))}
    </>
  );
}

/** Does a text say a look change's colours («text colour #…», «background none → #…»): one finder, built once. */
const LOOK = new RegExp(
  `(?:^|· )(?:${PARTS.map(([, w]) => w).join("|")}) (?:none|#[0-9a-f]{6}|[a-z]+\\()`,
  "i",
);
const hasLook = (text: string): boolean => LOOK.test(text);
