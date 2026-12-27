// Where the lens stands for the open change of a branch told as reasons: the branch alone with «NEW» (a place base has none
// of), and a reason's parts as rows — each commented, shown and, once it was, accepted apart.
import { useEffect, useState } from "react";
import { decides } from "../fresh-press";
import { useCanDecide } from "../model";
import { type About, CommentBox } from "./CommentBox";
import { Decided } from "./Decided";
import { useAcceptWaits } from "./ReasonMainButton";
import { partHandsNow, useNewPlace } from "./reason-mode";

/** A quiet mark: nothing in base to set beside it. */
export const NewChip = () => (
  <b className="rounded bg-emerald-950 px-1.25 text-caption text-emerald-300">NEW</b>
);

/** What a card and the lens say of a reason before its words: base has none of it, how many changes it is. */
export const newWords = (isNew: boolean, parts: number): string =>
  [
    isNew && "nothing to compare in base",
    parts > 0 && `${parts} ${parts === 1 ? "change" : "changes"}`,
  ]
    .filter(Boolean)
    .join(" · ");

/** Where the lens stands for a reason: the branch alone with «NEW», and a reason's parts as rows. */
export function NewInBranch() {
  const place = useNewPlace();
  const can = useCanDecide();
  const waits = useAcceptWaits();
  const [writing, setWriting] = useState<number | null>(null);
  const [about, setAbout] = useState<About | null>(null);
  const write = (part: number | null, on: About | null = null) => {
    setWriting(part);
    setAbout(on);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: another reason — its rows start with no box open
  useEffect(() => write(null), [place?.name]);
  if (!place || (!place.isNew && !place.parts)) return null;
  const parts = place.parts;
  return (
    <div
      data-new-place={place.isNew ? "" : undefined}
      data-reason-lens
      // Under the site, in the canvas's own column: laid over it, it covered the page's lower part and what stood there.
      className="z-20 max-h-[45%] shrink-0 overflow-y-auto border-t bg-background px-4 py-3"
    >
      <div className="flex items-center gap-2">
        {place.isNew && (
          <span className="inline-grid size-4.5 place-items-center rounded bg-emerald-600 text-ui text-white">
            ＋
          </span>
        )}
        <b className="text-item">{place.name}</b>
        {place.isNew && <NewChip />}
        <span className="text-meta text-muted-foreground">
          {newWords(place.isNew, parts?.length ?? 0)}
        </span>
        {place.isNew && (
          <span className="ml-auto rounded-md bg-violet-950 px-2 text-meta text-violet-200">
            Branch only
          </span>
        )}
      </div>
      {parts ? (
        <ol className="m-0 mt-2 list-none p-0">
          {parts.map((p, j) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one telling never move
            <li key={j} data-part={j + 1} data-accepted={p.accepted ? "" : undefined}>
              <div className="flex items-center gap-2 rounded-md px-1 text-meta leading-6 hover:bg-sunk">
                <span className="inline-grid h-4.5 min-w-4.5 place-items-center rounded-full bg-emerald-700 text-caption font-bold text-white">
                  {j + 1}
                </span>
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                {p.here ? (
                  !p.lost && (
                    <span className="text-caption text-muted-foreground">on this screen</span>
                  )
                ) : (
                  <button
                    type="button"
                    data-part-show
                    onClick={() => partHandsNow()?.show(j)}
                    className="text-violet-300 hover:text-violet-200"
                  >
                    ▸ Show
                  </button>
                )}
                <span className="ml-2.5 flex items-center gap-1">
                  {p.accepted ? (
                    <span data-part-accepted className="text-foreground">
                      ✓ Accepted
                    </span>
                  ) : can && p.shown !== "no" ? (
                    <button
                      type="button"
                      data-part-accept
                      disabled={!!waits(p.shown)}
                      title={waits(p.shown)}
                      {...decides(`accept ${place.name} ${p.name}`)}
                      onClick={() => partHandsNow()?.accept(j)}
                      className="text-foreground hover:underline disabled:pointer-events-none disabled:opacity-50"
                    >
                      ✓ Accept
                    </button>
                  ) : null}
                  {can && (
                    <>
                      {(p.accepted || p.shown !== "no") && (
                        <span className="text-muted-foreground">·</span>
                      )}
                      <button
                        type="button"
                        data-part-comment
                        onClick={() => write(writing === j ? null : j)}
                        className="text-foreground hover:underline"
                      >
                        ✎ Comment
                      </button>
                    </>
                  )}
                </span>
              </div>
              <Decided
                decisions={p.decisions}
                about={writing === j ? about : null}
                onPick={(decision) => write(j, { decision })}
                className="mt-0 mb-1.5 border-t-0 pt-0 pl-7.5"
              />
              {writing === j && can && (
                <CommentBox
                  label={`Comment on «${p.name}»`}
                  about={about}
                  onWhole={() => setAbout(null)}
                  onSend={(said) =>
                    partHandsNow()?.comment(j, said, about) ?? Promise.resolve(false)
                  }
                  onDone={() => write(null)}
                />
              )}
            </li>
          ))}
        </ol>
      ) : (
        <>
          {place.what && <div className="mt-2 text-meta text-foreground">{place.what}</div>}
          {place.look && (
            <div className="mt-1 text-meta text-muted-foreground">Look at «{place.look}»</div>
          )}
        </>
      )}
    </div>
  );
}
