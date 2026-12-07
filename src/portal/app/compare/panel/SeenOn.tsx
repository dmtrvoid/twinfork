// «Seen on» — the pages an item is on, as chips (for a data item and for one change in the code): the page on screen —
// a dark edge, no fill; one this screen opened — «✓ Name» in an outline; one known and not opened — dashed; a guess — dashed, hatched and «?», one line under the chips says so. One drawing for the data card
// (DataItem.tsx works out its pages) and an element's item.
import { cn } from "@/lib/utils";
import { samePages } from "../../../../branchmap/templates.js";
import type { MapFile } from "../../../../branchmap/types.js";
import { type ElementEntry, pagesOf, routeOfPage } from "../../../../compare/list.js";
import { pagesSeen, type SeenPage } from "../../../../data/head.js";
import { Locator } from "../../../../data/locate.js";
import { SEEN_ON } from "../../../../text/data-words.js";
import { type CompareState, useCompare } from "../model";

/** The chips of «Seen on»; `go` — open a page that is not the one on screen. */
export function SeenOnChips({ pages, go }: { pages: SeenPage[]; go: (page: string) => void }) {
  const chip =
    "max-w-full truncate rounded-full px-1.75 font-mono text-caption leading-chip whitespace-nowrap";
  return (
    <div
      data-seen-on
      className="col-span-full mt-1.75 flex flex-wrap items-center gap-1 border-t border-dashed pt-1.75"
    >
      <span className="w-full text-meta text-muted-foreground">{SEEN_ON.title}</span>
      {pages.map((p) =>
        p.at === "here" ? (
          <span
            key={p.page}
            data-seen="here"
            title={p.page}
            className={cn(chip, "border-pill border-foreground text-foreground")}
          >
            {p.name}
          </span>
        ) : (
          <button
            key={p.page}
            type="button"
            data-seen={p.at}
            title={p.page}
            onClick={(e) => {
              // A chip inside a card is no click on the card (it would select the item, not open the page).
              e.stopPropagation();
              go(p.page);
            }}
            className={cn(
              chip,
              "cursor-pointer border hover:bg-muted",
              p.at !== "opened" && "border-dashed text-muted-foreground",
              p.at === "guess" && GUESS_HATCH,
            )}
          >
            {p.at === "opened"
              ? `${SEEN_ON.opened} ${p.name}`
              : p.at === "guess"
                ? `${p.name} ${SEEN_ON.guess}`
                : p.name}
          </button>
        ),
      )}
      {pages.some((p) => p.at === "guess") && (
        <span data-seen-note className="w-full text-caption text-muted-foreground">
          {SEEN_ON.guessNote}
        </span>
      )}
    </div>
  );
}

/**
 * A guessed page's chip: hatched with thin lines of the border's colour — no colour of its own;
 * the text stays muted on the panel's background between them (the pairs `check:palette` holds).
 */
const GUESS_HATCH =
  "bg-[repeating-linear-gradient(135deg,var(--color-border)_0_1.5px,transparent_1.5px_5px)]";

/**
 * The pages an element's item is on — those it was seen on, the one on screen among them, then the pages
 * of its code's route the screen saw links to and nobody opened yet (the branch map: the route of the file of its code;
 * without a line of code — the route its page fits). One page and nothing known beyond it — nothing to say.
 */
export function elementPages(entry: ElementEntry, state: CompareState): SeenPage[] {
  const found = pagesOf(entry).map((p) => p.page);
  const here = entry.live ? (entry.shown?.page ?? entry.page) : undefined;
  const files = state.branchmap?.files ?? [];
  const route = routeFileOf(entry, files);
  const more = route ? samePages(route, entry.page, state.seen) : [];
  const pages = pagesSeen(found, here, more, state.seen);
  return pages.length > 1 ? pages : [];
}

/** What tells the pages of an element's code: the map's file of its code, else (no line of code) its page's route. */
function routeFileOf(
  entry: ElementEntry,
  files: MapFile[],
): Pick<MapFile, "routes" | "everywhere"> | undefined {
  if (entry.code) return new Locator(files, null).fileAt(entry.code.file);
  if (entry.code !== null) return undefined;
  const route = routeOfPage(entry.page, files);
  return route ? { routes: [route], everywhere: false } : undefined;
}

/**
 * One change in the code with another result on each
 * page — a row per page it was seen on, its name and «~~before~~ → after» there; the page on screen in the text's weight.
 */
export function ByPageRows({ entry }: { entry: ElementEntry }) {
  const { state } = useCompare();
  const pages = pagesOf(entry);
  const here = entry.live ? (entry.shown?.page ?? entry.page) : undefined;
  const names = pagesSeen(
    pages.map((p) => p.page),
    here,
    [],
    state.seen,
  );
  return (
    <div className="mt-1.75 overflow-hidden rounded-md text-meta ring-1 ring-border ring-inset">
      {pages.map((p, k) => {
        const [before, after] = sides(p.detail);
        const now = p.page === here;
        return (
          <div
            key={p.page}
            data-by-page-row={p.page}
            data-here={now || undefined}
            className="flex justify-between gap-2 border-t px-2 py-1 first:border-t-0"
          >
            <span className={cn("min-w-0 truncate", now ? "font-medium" : "text-muted-foreground")}>
              {names[k]?.name ?? p.page}
            </span>
            <span className={cn("shrink-0 text-right", now && "font-medium")}>
              {after === undefined ? (
                before
              ) : (
                <>
                  <s className="font-normal text-muted-foreground">{before || "∅"}</s>
                  {" → "}
                  {after || "∅"}
                </>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** «Expenses → Website» as its two sides (the diff's words, src/compare/labels.ts); one side — the line as it is. */
function sides(detail: string): [string, string | undefined] {
  const at = detail.indexOf(" → ");
  return at < 0 ? [detail, undefined] : [detail.slice(0, at), detail.slice(at + 3)];
}

/** «Seen on» of an element's item: its pages as chips; a chip opens its page. */
export function ElementSeenOn({ entry }: { entry: ElementEntry }) {
  const { state, actions } = useCompare();
  const pages = elementPages(entry, state);
  if (!pages.length) return null;
  return <SeenOnChips pages={pages} go={(page) => actions.open(page)} />;
}
