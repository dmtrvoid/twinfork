// Values base itself says differently when its page
// is opened again are no items: nothing to accept, the merge is free of them, and they are shown as they are, no click
// needed: two of base's and the branch's. The pointer on the block frames their elements in both versions. More than three:
// the rest under «Noisy fields». A real edit of such a value is not lost here: the branch's file holds the merge.
// A value that changes on the page by itself in both versions (an animation, a timer — src/compare/self-change.ts) is
// no item either: a block of its own, «Changes by itself», with what each version showed by itself.
import { useState } from "react";
import type { PageNoise as Noise } from "../../../../compare/second-look.js";
import type { ServerMade } from "../../../../compare/session.js";
import type { DataRoot } from "../../../../data/types.js";
import { NOISE } from "../../../../text/data-words.js";
import { useCompare } from "../model";
import { NoiseButton, NoisySheet } from "./NoisyFields";
import { usePanelRows } from "./rows";

/** Rows of the block; the rest are in the list of noisy fields. */
const SHOWN = 3;
const SHORT = 10;

const short = (v: string) => (v.length > SHORT ? `${v.slice(0, SHORT)}…` : v);

/** An empty value (a class the element did not have) is said «∅», as the item lines say it. */
function Value({ text }: { text: string }) {
  return <span title={text}>{text ? short(text) : "∅"}</span>;
}

/** What the block says of a value; `again` null — base said another one, which is not kept. */
type Said = Pick<Noise, "id" | "first" | "branch" | "branchAgain"> & {
  again: string | null;
  /** A value of a request: which, and the person's «don't compare it». */
  root?: DataRoot;
};

/** The values on screen no change of the branch explains that differ each time: said here, no items. */
function useAnotherEachTime(): Said[] {
  const { state } = useCompare();
  const { edits } = usePanelRows();
  return state.entries.flatMap((e) => {
    if (e.kind !== "data" || !e.live || !edits?.index.itself.has(e.uid)) return [];
    const [v] = e.root.values;
    const { seen } = e.root.noise ?? {};
    return v
      ? [
          {
            id: e.uid,
            first: seen?.first ?? v.base,
            again: seen?.again ?? null,
            branch: v.branch,
            root: e.root,
          },
        ]
      : [];
  });
}

function Row({ n }: { n: Said }) {
  const noise = n.root?.noise;
  return (
    <dl
      data-page-noise-row={n.id}
      className="mt-1.5 grid grid-cols-[52px_1fr] gap-x-1.5 gap-y-0.5 text-meta first:mt-1.5 [&+dl]:border-t [&+dl]:pt-1.5"
    >
      {n.root && (
        <>
          <dt className="text-muted-foreground">{NOISE.madeRequest}</dt>
          <dd className="m-0 min-w-0 truncate font-mono text-caption">
            {noise
              ? `${noise.request} → ${noise.field || NOISE.wholeAnswer}`
              : `${n.root.request?.method ?? ""} ${n.root.request?.path ?? n.root.label}`.trim()}
          </dd>
        </>
      )}
      <dt className="text-muted-foreground">base</dt>
      <dd className="m-0 min-w-0 truncate font-mono text-caption">
        <Value text={n.first} />
        {n.again !== null && (
          <>
            {" "}
            <span className="text-muted-foreground">{NOISE.pageThen}</span> <Value text={n.again} />
          </>
        )}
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
      {n.root && (
        <dd className="col-span-2 m-0">
          <NoiseButton root={n.root} />
        </dd>
      )}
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
  rows: Said[];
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

/** The values of the page on screen the server made anew: the request and field, the two values, «Compare it». */
function MadeRow({ n }: { n: ServerMade }) {
  const { actions } = useCompare();
  const [busy, setBusy] = useState(false);
  return (
    <dl
      data-server-made-row={n.key}
      className="mt-1.5 grid grid-cols-[52px_1fr] gap-x-1.5 gap-y-0.5 text-meta first:mt-1.5 [&+dl]:border-t [&+dl]:pt-1.5"
    >
      <dt className="text-muted-foreground">{NOISE.madeRequest}</dt>
      <dd className="m-0 min-w-0 truncate font-mono text-caption">
        {n.request} → {n.field || NOISE.wholeAnswer}
      </dd>
      <dt className="text-muted-foreground">base</dt>
      <dd className="m-0 min-w-0 truncate font-mono text-caption">
        <Value text={n.base} />
      </dd>
      <dt className="text-muted-foreground">branch</dt>
      <dd className="m-0 min-w-0 truncate font-mono text-caption">
        <Value text={n.branch} />
      </dd>
      <dt />
      <dd className="m-0">
        <button
          type="button"
          data-compare-it
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void actions
              .markNoise({ request: n.request, field: n.field, compare: true }, true)
              .finally(() => setBusy(false));
          }}
          className="cursor-pointer bg-transparent p-0 text-meta text-foreground underline decoration-border underline-offset-3 disabled:opacity-50"
        >
          {NOISE.compareIt}
        </button>
      </dd>
    </dl>
  );
}

/** What the server made anew on this page: no item, the values shown, a way back. */
function MadeBlock({ rows }: { rows: ServerMade[] }) {
  const { actions } = useCompare();
  if (!rows.length) return null;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only frames what the block says
    <section
      data-page-noise="made"
      onMouseEnter={() => actions.pointNoise(true)}
      onMouseLeave={() => actions.pointNoise(false)}
      className="mx-1 mt-2 mb-1 rounded-lg bg-sunk px-2.5 py-2.25"
    >
      <div className="flex items-start gap-2">
        <span className="grid size-4.5 shrink-0 place-items-center rounded-[5px] bg-background font-mono text-caption font-semibold text-muted-foreground ring-1 ring-border ring-inset">
          ≈
        </span>
        <div className="min-w-0 grow">
          <div className="text-ui font-medium">{NOISE.madeTitle}</div>
          <div className="mt-px text-meta text-muted-foreground">{NOISE.madeLine}</div>
          {rows.map((n) => (
            <MadeRow key={n.key} n={n} />
          ))}
        </div>
      </div>
    </section>
  );
}

export function PageNoiseBlock() {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const opened: Said[] = [
    ...state.pageNoise.filter((n) => n.kind !== "itself"),
    ...useAnotherEachTime(),
  ];
  const itself = state.pageNoise.filter((n) => n.kind === "itself");
  const made = state.serverMade;
  if (!opened.length && !itself.length && !made.length) return null;
  return (
    <>
      <MadeBlock rows={made} />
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
