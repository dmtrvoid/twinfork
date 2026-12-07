// Values base itself says differently when its page
// is opened again are no items: nothing to accept, the merge is free of them, and they are shown as they are, no click
// needed: two of base's and the branch's. The pointer on the block frames their elements in both versions. More than three:
// the rest under «Noisy fields». A real edit of such a value is not lost here: the branch's file holds the merge.
// A value that changes on the page by itself in both versions (an animation, a timer — src/compare/self-change.ts) is
// no item either: a block of its own, «Changes by itself», with what each version showed by itself.
import { useState } from "react";
import type { PageNoise as Noise } from "../../../../compare/second-look.js";
import { NOISE } from "../../../../text/data-words.js";
import { useCompare } from "../model";
import { NoisySheet } from "./NoisyFields";

/** Rows of the block; the rest are in the list of noisy fields. */
const SHOWN = 3;
const SHORT = 10;

const short = (v: string) => (v.length > SHORT ? `${v.slice(0, SHORT)}…` : v);

/** An empty value (a class the element did not have) is said «∅», as the item lines say it. */
function Value({ text }: { text: string }) {
  return <span title={text}>{text ? short(text) : "∅"}</span>;
}

function Row({ n }: { n: Noise }) {
  return (
    <dl
      data-page-noise-row={n.id}
      className="mt-1.5 grid grid-cols-[42px_1fr] gap-x-1.5 gap-y-0.5 text-meta first:mt-1.5 [&+dl]:border-t [&+dl]:pt-1.5"
    >
      <dt className="text-muted-foreground">base</dt>
      <dd className="m-0 min-w-0 truncate font-mono text-caption">
        <Value text={n.first} /> <span className="text-muted-foreground">{NOISE.pageThen}</span>{" "}
        <Value text={n.again} />
      </dd>
      <dt className="text-muted-foreground">branch</dt>
      <dd className="m-0 min-w-0 truncate font-mono text-caption">
        <Value text={n.branch} />
        {n.branchAgain ? (
          <>
            {" "}
            <span className="text-muted-foreground">{NOISE.pageThen}</span>{" "}
            <Value text={n.branchAgain} />
          </>
        ) : null}
      </dd>
    </dl>
  );
}

/** One block under the list: what base says differently on another open, or what changes by itself in both versions. */
function Block({
  rows,
  title,
  line,
  which,
  onMore,
}: {
  rows: Noise[];
  title: string;
  line: string;
  which: "open" | "itself";
  onMore: () => void;
}) {
  const { actions } = useCompare();
  if (!rows.length) return null;
  const more = rows.length - SHOWN;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only frames what the block says; nothing to do here
    <section
      data-page-noise={which}
      onMouseEnter={() => actions.pointNoise(true)}
      onMouseLeave={() => actions.pointNoise(false)}
      className="mx-1 mt-2 mb-1 rounded-lg bg-sunk px-2.5 py-2.25"
    >
      <div className="flex items-start gap-2">
        <span className="grid size-4.5 shrink-0 place-items-center rounded-[5px] bg-background font-mono text-caption font-semibold text-muted-foreground ring-1 ring-border ring-inset">
          ≈
        </span>
        <div className="min-w-0 grow">
          <div className="text-ui font-medium">{title}</div>
          <div className="mt-px text-meta text-muted-foreground">{line}</div>
          {rows.slice(0, SHOWN).map((n) => (
            <Row key={n.id} n={n} />
          ))}
          {more > 0 && (
            <div className="mt-1.5 text-meta text-muted-foreground">
              {NOISE.pageMore(more)} ·{" "}
              <button
                type="button"
                data-noisy-open
                onClick={() => {
                  actions.loadNoise();
                  onMore();
                }}
                className="cursor-pointer bg-transparent p-0 text-foreground underline decoration-border underline-offset-3"
              >
                {NOISE.link}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function PageNoiseBlock() {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const opened = state.pageNoise.filter((n) => n.kind !== "itself");
  const itself = state.pageNoise.filter((n) => n.kind === "itself");
  if (!opened.length && !itself.length) return null;
  return (
    <>
      <Block
        rows={opened}
        title={NOISE.pageTitle}
        line={NOISE.pageLine}
        which="open"
        onMore={() => setOpen(true)}
      />
      <Block
        rows={itself}
        title={NOISE.itselfTitle}
        line={NOISE.itselfLine}
        which="itself"
        onMore={() => setOpen(true)}
      />
      <NoisySheet open={open} onOpenChange={setOpen} />
    </>
  );
}
