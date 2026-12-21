// The band «Data» of a
// data item over the canvas, like the lens — three columns: the code the value came from (its lines base → branch, from git:
// src/review/code.ts), the request and the server's answer row by row (the rows that did not change too — `DataRoot.table`),
// what of it is on screen. J / K walk the screen's values and the canvas lights the element; Z or Esc closes it; at its foot
// the item's own «Accept» · «Comment» · «Question». The view of the advanced reader: the panel stays short.
import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { type DataEntry, pageOf } from "../../../compare/list.js";
import { headlineOn } from "../../../data/head.js";
import type { DataRoot, ValuePair } from "../../../data/types.js";
import type { CodeFile } from "../../../review/code.js";
import { ABSENT, DATA_BAND, HEAD_TITLE, ORIGIN_WORD } from "../../../text/data-words.js";
import { groupThousands } from "../../../text/thousands.js";
import { Hunk } from "./code-hunk";
import { setCodeStepper } from "./code-step";
import { elementsOf } from "./echo-elements";
import { drop, escTop, raise } from "./esc-order";
import { useCompare } from "./model";
import { NoiseButton } from "./panel/NoisyFields";
import { ItemActions } from "./review/ItemActions";

const COL =
  "flex min-h-0 min-w-0 flex-col gap-1.5 overflow-auto border-r px-3 py-2 last:border-r-0";
const HEAD = "flex items-baseline gap-2 text-caption tracking-wide text-muted-foreground uppercase";
const MONO = "font-mono text-caption";

/** The band's own entry: the open data item, while it is in the list. */
export function useDataBand(): DataEntry | null {
  const { state } = useCompare();
  const uid = state.dataBand;
  return useMemo(() => {
    const e = uid ? state.entries.find((x) => x.uid === uid) : undefined;
    return e?.kind === "data" ? e : null;
  }, [uid, state.entries]);
}

const grouped = groupThousands;

/** The hunks of the root's file, the one that holds its line first. */
function causeHunks(file: CodeFile | undefined, line: number) {
  const hunks = file?.hunks ?? [];
  const holds = (h: (typeof hunks)[number]) => h.some((l) => l.branch === line || l.base === line);
  return [...hunks.filter(holds), ...hunks.filter((h) => !holds(h))].slice(0, 3);
}

function CodeColumn({ root }: { root: DataRoot }) {
  const { actions } = useCompare();
  const code = root.code;
  const path = code?.file ?? null;
  const [file, setFile] = useState<CodeFile | null | undefined>(undefined);
  // By the file's path, not the root's object: a new analysis of the same root reads git again for nothing.
  useEffect(() => {
    if (!path) return;
    let live = true;
    setFile(undefined);
    void actions.codeOf([path]).then((f) => live && setFile(f[0] ?? null));
    return () => {
      live = false;
    };
  }, [path, actions]);
  const hunks = code ? causeHunks(file ?? undefined, code.line) : [];
  const changed = hunks.flat().filter((l) => l.kind === "+").length;
  return (
    <div className={COL} data-testid="data-band-code">
      <div className={HEAD}>
        <span>{DATA_BAND.code}</span>
        {code && <span className="ml-auto normal-case">{DATA_BAND.lines(changed || 1)}</span>}
      </div>
      {code ? (
        <>
          <div className={MONO}>
            {code.file} · line {code.line}
            {code.name && ` · ${code.name}`}
          </div>
          {file === undefined ? (
            <p className="m-0 text-meta text-muted-foreground">{DATA_BAND.reading}</p>
          ) : (
            hunks.map((h) => (
              <div
                key={`${h[0]?.base}:${h[0]?.branch}`}
                className="overflow-x-auto rounded-md border"
              >
                <Hunk lines={h} unified />
              </div>
            ))
          )}
        </>
      ) : (
        <p className="m-0 text-meta text-muted-foreground">{root.noCode ?? DATA_BAND.noCode}</p>
      )}
      <p className="m-0 text-meta text-muted-foreground">{root.sentence}</p>
    </div>
  );
}

/** A row base → branch: the same — muted once; differing — base struck, the branch's in the data colour. */
function Row({ p, picked = false }: { p: ValuePair; picked?: boolean }) {
  const same = p.base === p.branch;
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 border-b py-0.5 text-meta",
        picked && "bg-muted",
      )}
      data-band-row={p.what}
      data-same={same ? "" : undefined}
    >
      <span className={cn("min-w-0 truncate", same && "text-muted-foreground")}>{p.what}</span>
      <span
        className={cn(MONO, same ? "text-muted-foreground" : "text-muted-foreground line-through")}
      >
        {grouped(p.base)}
      </span>
      <span
        className={cn(MONO, same ? "text-muted-foreground" : "font-semibold text-kind-data-ink")}
      >
        {grouped(p.branch)}
      </span>
    </div>
  );
}

/** An input root's row: in both answers, in one only. */
const presence = (p: ValuePair): string =>
  p.base === p.branch
    ? DATA_BAND.both
    : p.branch === ABSENT
      ? DATA_BAND.baseOnly
      : DATA_BAND.branchOnly;

function ResponseColumn({ root, lit }: { root: DataRoot; lit: string | null }) {
  const t = root.table;
  const requests = root.path.request.facts;
  // An input root of one address: what each version sent in it is the difference. Its answers' rows — when there are any.
  const sent =
    root.verdict === "input" && t?.asked.base === t?.asked.branch ? root.path.request.facts : [];
  const rows = t?.counts ? t.counts.base + t.counts.branch > 0 : true;
  const head =
    t?.field ?? (t?.counts && rows ? DATA_BAND.rows(t.counts.base, t.counts.branch) : "");
  return (
    <div className={COL} data-testid="data-band-response">
      {sent.length > 0 && (
        <>
          <div className={HEAD}>{DATA_BAND.sent}</div>
          <div data-testid="data-band-sent">
            {sent.map((p) => (
              <Row key={p.what} p={p} />
            ))}
          </div>
        </>
      )}
      {t && sent.length === 0 && t.asked.base !== t.asked.branch && (
        <>
          <div className={HEAD}>{DATA_BAND.request}</div>
          <div
            className={cn(MONO, "rounded-md border px-2 py-1 break-all")}
            data-testid="data-band-asked"
          >
            <div className="text-muted-foreground line-through">
              {t.asked.what} {t.asked.base}
            </div>
            <div className="bg-kind-added-soft">
              {t.asked.what} {t.asked.branch}
            </div>
          </div>
        </>
      )}
      <div className={HEAD}>
        <span>{DATA_BAND.response}</span>
        <span className="ml-auto normal-case">{head}</span>
      </div>
      {t ? (
        <div data-testid="data-band-rows">
          {t.rows.map((p) =>
            t.field ? (
              <Row key={p.what} p={p} picked={!!lit?.startsWith(p.what)} />
            ) : (
              <div
                key={p.what}
                className="flex items-baseline gap-3 border-b py-0.5 text-meta"
                data-band-row={p.what}
              >
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    p.branch === ABSENT && "line-through text-muted-foreground",
                  )}
                >
                  {p.what}
                </span>
                <span className="text-muted-foreground">{presence(p)}</span>
              </div>
            ),
          )}
          {t.more ? (
            <p className="m-0 text-meta text-muted-foreground">{DATA_BAND.more(t.more)}</p>
          ) : null}
          {!rows && <p className="m-0 text-meta text-muted-foreground">{DATA_BAND.noList}</p>}
          {sent.length === 0 && t.asked.base === t.asked.branch && (
            <p className="m-0 mt-1 text-meta text-muted-foreground">
              {DATA_BAND.sameRequest(`${t.asked.what} ${t.asked.base}`)}
            </p>
          )}
        </div>
      ) : requests.length ? (
        <div>
          <p className="m-0 text-meta text-muted-foreground">{DATA_BAND.fedBy}</p>
          {requests.map((r) => (
            <div key={r.what} className={cn(MONO, "py-0.5")}>
              {r.what}
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 text-meta text-muted-foreground">{DATA_BAND.noRequest}</p>
      )}
    </div>
  );
}

/** What of the root is on screen: its own values (a root of the screen) and what follows from it. */
export function screenRows(root: DataRoot): ValuePair[] {
  const own = root.verdict === "front" || root.verdict === "unknown" ? root.values : [];
  const echo = root.echo.map((e) => ({ ...e.value, what: e.label }));
  const seen = new Set<string>();
  return [...own, ...echo].filter((p) => {
    const k = `${p.what}␟${p.base}␟${p.branch}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function ScreenColumn({
  rows,
  at,
  none = DATA_BAND.notDrawn,
}: {
  rows: ValuePair[];
  at: number;
  none?: string;
}) {
  return (
    <div className={COL} data-testid="data-band-screen">
      <div className={HEAD}>
        <span>{DATA_BAND.screen}</span>
        <span className="ml-auto normal-case">{rows.length}</span>
      </div>
      {rows.length ? (
        // `screenRows` keeps each what · base · branch once: the key is unique.
        rows.map((p, i) => <Row key={`${p.what}␟${p.base}␟${p.branch}`} p={p} picked={i === at} />)
      ) : (
        <p className="m-0 text-meta text-muted-foreground" data-testid="data-band-not-drawn">
          {none}
        </p>
      )}
    </div>
  );
}

export function DataBand() {
  const { state, actions } = useCompare();
  const entry = useDataBand();
  const open = !!entry;
  const root = entry?.root;
  const rows = useMemo(() => (root ? screenRows(root) : []), [root]);
  const [at, setAt] = useState(-1);

  useEffect(() => {
    if (!open) return;
    raise("data");
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escTop() !== "data") return;
      e.preventDefault();
      actions.openData(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      drop("data");
    };
  }, [open, actions]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another item starts at its first value
  useEffect(() => setAt(-1), [entry?.uid]);

  // The band is of the page it was opened on: another address closes it, as the lens's element leaves with its page.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return setOpenedOn(null);
    if (openedOn === null) return setOpenedOn(state.path);
    if (state.path !== openedOn) actions.openData(null);
  }, [open, state.path, openedOn, actions]);

  // J / K: the screen's values one by one; the canvas lights the element of the one the band stands on.
  useEffect(() => {
    if (!open || !rows.length) return;
    setCodeStepper((by) => setAt((i) => Math.max(0, Math.min(rows.length - 1, i + by))));
    return () => setCodeStepper(null);
  }, [open, rows.length]);
  const lit = at >= 0 ? (rows[at] ?? null) : null;
  // The elements of the value J / K stand on, once per value: a new list of entries with the same ones is no new light.
  const litUids = useMemo(() => {
    const echo = lit && root ? root.echo.find((e) => e.label === lit.what) : undefined;
    return echo ? elementsOf(state.entries, [echo]).join("\n") : "";
  }, [lit, root, state.entries]);
  // Lit only while the band stands on a value: a group the panel points at is not put out by the band opening.
  useEffect(() => {
    if (!open || !litUids) return;
    actions.pointGroup({ uids: litUids.split("\n"), label: lit?.what ?? "", chosen: true });
    return () => actions.pointGroup(null);
  }, [open, litUids, lit?.what, actions]);

  if (!entry || !root) return null;
  const { label } = headlineOn(root, entry.page, pageOf(entry));
  const shown = rows.length;
  return (
    <section
      data-testid="data-band"
      // A section, not a dialog: a dialog's keys are its own (compare/typing.ts), and J / K, Z, A are the screen's here.
      aria-label={DATA_BAND.button}
      className="absolute inset-x-1 top-[38%] bottom-1 z-20 flex min-h-0 flex-col overflow-hidden rounded-lg border bg-background shadow-lg"
    >
      <div className="flex shrink-0 items-baseline gap-2 border-b px-3 py-1.5">
        <span className="text-ui font-semibold"># {HEAD_TITLE[root.verdict](label)}</span>
        <span className="min-w-0 flex-1 truncate text-meta text-muted-foreground">
          {ORIGIN_WORD[root.verdict]} ·{" "}
          {shown
            ? DATA_BAND.onScreen(shown)
            : root.verdict === "input"
              ? DATA_BAND.sameOnScreen
              : DATA_BAND.notDrawnHead}
        </span>
        <Button size="22" variant="soft" aria-label="Close" onClick={() => actions.openData(null)}>
          <X /> esc
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-3">
        <CodeColumn root={root} />
        <ResponseColumn root={root} lit={lit?.what ?? null} />
        <ScreenColumn
          rows={rows}
          at={at}
          {...(root.verdict === "input" ? { none: DATA_BAND.nothingOnScreen } : {})}
        />
      </div>
      <div className="flex shrink-0 items-center gap-3 border-t px-3 py-1">
        <div className="min-w-0 flex-1">
          <ItemActions id={entry.uid} />
          <NoiseButton root={root} />
        </div>
        {shown > 0 && <span className="text-meta text-muted-foreground">{DATA_BAND.walk}</span>}
      </div>
    </section>
  );
}
