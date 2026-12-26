// The code of the open change of a branch told as reasons, under the site: base on the left and the branch on the right, under
// their versions, and only the lines this change made (review/change-code.ts) — what other changes did in the same file is counted in
// a line of words. Its files are tabs: the main ones first; what they need and the tests — a tab each. The lines come from git.
// The versions above make room and keep the change's place in sight (geometry.ts `aboveStrip`).
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { capOf } from "../../../compare/keytable.js";
import { firstLines, linesOf, type ReasonFile, tabsOf } from "../../../review/change-code.js";
import type { CodeFile } from "../../../review/code.js";
import type { LinesAt } from "../../../review/types.js";
import { CHANGE_CODE, codeNote, tabNames } from "../../../text/change-code-words.js";
import { Hunks, SidesHead } from "./code-hunk";
import { useLinePick } from "./line-pick";

/** How many lines are drawn at once, and how many files are asked of git: more as the person comes to the end of them. */
const LINES_STEP = 400;
const FILES_STEP = 20;

interface Tab {
  id: string;
  label: ReactNode;
  title?: string;
  files: ReasonFile[];
}

function tabsFor(files: readonly ReasonFile[]): Tab[] {
  const { main, needed, tests } = tabsOf(files);
  const names = tabNames(main.map((f) => f.path));
  return [
    ...main.map((f, i) => ({
      id: f.path,
      title: f.path,
      label: (
        <>
          <span className="font-mono">{names[i]}</span>
          {/* One file is no choice: its size says nothing here. */}
          {files.length > 1 && <Size file={f} />}
        </>
      ),
      files: [f],
    })),
    ...(needed.length
      ? [{ id: "needed", label: CHANGE_CODE.needed(needed.length), files: needed }]
      : []),
    ...(tests.length
      ? [{ id: "tests", label: CHANGE_CODE.tests(tests.length), files: tests }]
      : []),
  ];
}

function Size({ file }: { file: ReasonFile }) {
  return (
    <span className="font-mono">
      {file.added > 0 && <span className="text-kind-added-ink">+{file.added}</span>}
      {file.added > 0 && file.removed > 0 && " "}
      {file.removed > 0 && <span className="text-kind-removed-ink">−{file.removed}</span>}
      {file.is === "new" && ` ${CHANGE_CODE.isNew}`}
      {file.is === "deleted" && ` ${CHANGE_CODE.deleted}`}
    </span>
  );
}

const noteOf = (f: ReasonFile) => codeNote({ ...f, places: f.pieces.length });

export interface ChangeCodeProps {
  /** The change: another one starts at its own first tab. */
  id: string;
  files: readonly ReasonFile[];
  /** «branch», or the older commit it stands on. */
  branch: string;
  /** Where the strip's top stands, the stage's px. */
  top: number;
  codeOf: (paths: readonly string[]) => Promise<CodeFile[]>;
  /** The lines a comment is being written about; null — none. */
  lines: LinesAt | null;
  /** A line's number was pressed, or several dragged over; null — no card to comment in. */
  onPick: ((at: LinesAt) => void) | null;
  onClose: () => void;
}

export function ChangeCode(p: ChangeCodeProps) {
  const { id, files, branch, top, codeOf, lines, onPick, onClose } = p;
  const tabs = useMemo(() => tabsFor(files), [files]);
  const [picked, setPicked] = useState({ id, tab: "" });
  const tab = tabs.find((t) => picked.id === id && t.id === picked.tab) ?? tabs[0];
  const alone = tab?.files.length === 1 && tab.files[0]?.role === "main" ? tab.files[0] : null;
  const note = alone && noteOf(alone);
  return (
    <section
      data-testid="change-code"
      // A section, not a dialog: A, C, R and D are the open change's here too.
      aria-label={CHANGE_CODE.name}
      className="absolute inset-x-1 bottom-1 z-20 flex min-h-0 flex-col overflow-hidden rounded-lg border bg-background shadow-lift"
      style={{ top }}
    >
      <div className="flex shrink-0 items-start gap-2 px-3 py-1.5 text-ui">
        <b className="leading-6 font-semibold">{CHANGE_CODE.title}</b>
        <div
          role="tablist"
          aria-label={CHANGE_CODE.tabs}
          className="flex max-h-20 min-w-0 flex-1 flex-wrap gap-x-1 overflow-y-auto"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              title={t.title}
              aria-selected={t === tab}
              data-code-tab={t.id}
              onClick={() => setPicked({ id, tab: t.id })}
              className={cn(
                "flex min-h-6 cursor-pointer items-center gap-1.5 rounded-md px-2 text-meta whitespace-nowrap",
                t === tab
                  ? "bg-muted text-foreground ring-1 ring-muted-foreground ring-inset"
                  : "text-muted-foreground hover:bg-sunk",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          data-code-close
          aria-keyshortcuts={capOf("code")}
          onClick={onClose}
          className="flex min-h-6 shrink-0 cursor-pointer items-center gap-1.5"
        >
          {CHANGE_CODE.close}
          <Kbd variant="quiet" aria-hidden>
            {capOf("code")}
          </Kbd>
        </button>
      </div>
      {note && (
        <p data-code-note className="m-0 shrink-0 px-3 pb-1.5 text-meta text-muted-foreground">
          {note}
        </p>
      )}
      {tab ? (
        <Lines
          key={`${id} ${tab.id}`}
          files={tab.files}
          named={!alone}
          {...{ branch, codeOf, lines, onPick }}
        />
      ) : (
        <p className="m-0 border-t p-3 text-meta text-muted-foreground">{CHANGE_CODE.noCode}</p>
      )}
    </section>
  );
}

/** The files of a tab one under another; `named` — each says its name and what of it is this change's. */
function Lines({
  files,
  named,
  branch,
  codeOf,
  lines: chosen,
  onPick,
}: Pick<ChangeCodeProps, "branch" | "codeOf" | "lines" | "onPick"> & {
  files: ReasonFile[];
  named: boolean;
}) {
  const { now, hands } = useLinePick(chosen, onPick);
  const [code, setCode] = useState<ReadonlyMap<string, CodeFile>>(new Map());
  const [asked, setAsked] = useState(FILES_STEP);
  const [read, setRead] = useState(0);
  const [failed, setFailed] = useState(false);
  const [most, setMost] = useState(LINES_STEP);
  // Another commit of the branch: the same change's lines are read anew.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the files are what was read
  useEffect(() => {
    setCode(new Map());
    setRead(0);
    setAsked(FILES_STEP);
  }, [files]);
  useEffect(() => {
    if (read >= Math.min(asked, files.length)) return;
    let live = true;
    setFailed(false);
    codeOf(files.slice(read, asked).map((f) => f.path))
      .then((got) => {
        if (!live) return;
        setCode((was) => new Map([...was, ...got.map((f) => [f.path, f] as const)]));
        setRead(asked);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [files, read, asked, codeOf]);

  const own = useMemo(
    () =>
      files.slice(0, read).map((f) => {
        const of = code.get(f.path);
        return { f, hunks: of ? linesOf(f, of) : [] };
      }),
    [files, read, code],
  );
  const { drawn, cut } = useMemo(() => {
    let left = most;
    const drawn = own.flatMap(({ f, hunks }) => {
      if (left <= 0) return [];
      const lines = hunks.reduce((n, h) => n + h.length, 0);
      const shown = firstLines(hunks, left);
      left -= Math.max(1, lines);
      return [{ f, hunks: shown }];
    });
    return { drawn, cut: left < 0 || drawn.length < own.length };
  }, [own, most]);
  const more = useCallback(() => {
    if (cut) setMost((n) => n + LINES_STEP);
    else setAsked((n) => (read >= n && n < files.length ? n + FILES_STEP : n));
  }, [cut, read, files.length]);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the lines are scrolled by the keyboard too
    <div tabIndex={0} data-code-lines className="min-h-0 flex-1 overflow-auto border-t">
      {drawn.length > 0 && <SidesHead branch={branch} />}
      {drawn.map(({ f, hunks }) => (
        <div key={f.path} data-code-file={f.path}>
          {named && (
            <div className="flex flex-wrap gap-x-2 border-b bg-sunk px-3 py-1 text-meta text-muted-foreground">
              <span className="font-mono text-foreground">{f.path}</span>
              <Size file={f} />
              {noteOf(f)}
            </div>
          )}
          {hunks.length ? (
            <Hunks
              hunks={hunks}
              file={f.path}
              hands={hands}
              chosen={now?.file === f.path ? now : null}
            />
          ) : (
            <p className="m-0 p-3 text-meta text-muted-foreground">{CHANGE_CODE.noLines}</p>
          )}
        </div>
      ))}
      {failed ? (
        <p role="alert" className="m-0 p-3 text-meta text-danger">
          {CHANGE_CODE.failed}
        </p>
      ) : cut || read < files.length ? (
        <End key={`${most} ${read}`} onSeen={more} />
      ) : null}
    </div>
  );
}

/** The end of what is drawn: seen, or nearly — more is. */
function End({ onSeen }: { onSeen: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((seen) => seen.some((x) => x.isIntersecting) && onSeen(), {
      root: el.parentElement,
      rootMargin: "600px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [onSeen]);
  return (
    <p ref={ref} className="m-0 p-3 text-meta text-muted-foreground">
      {CHANGE_CODE.reading}
    </p>
  );
}
