// The tab «Comments» lists what its count counts: a comment on a file that no element of the page stands for (a file of
// «Unlinked», «Off the page», a server file) is a review item with a remark, and a record in «Comments N» — without this
// block the tab said «No items» at «Comments 1». One card per file: its name, the words, «Open».
import { isQuestion } from "../../../../review/notes.js";
import { lastRemark } from "../../../../review/thread.js";
import { fileUid } from "../../../../review/uid.js";
import { BRANCH_NOTES, COMMENTED_FILES } from "../../../../text/review-words.js";
import { FoldSection } from "../../shell/FoldSection";
import { useCompare } from "../model";
import { ItemActions } from "../review/ItemActions";
import { isRemarkMark, markIn, split, useReviewView } from "../review/state";

/**
 * The files with a comment and no element in the list: what «Comments N» counts that no card shows. `fixed` — those the agent
 * says it fixed since: in a review made of edits nothing else shows such a file, and it waits for the person again.
 */
export function useCommentedFiles(fixed = false) {
  const { state } = useCompare();
  const view = useReviewView();
  if (!view) return [];
  const shown = new Set(state.entries.map((e) => e.uid));
  return [...view.byId.values()].flatMap((item) => {
    if (item.subject.kind !== "file" || shown.has(item.id)) return [];
    const mark = markIn(view, item.id);
    if (!(fixed ? !!view.edits && mark.verdict === "fixed" : isRemarkMark(mark))) return [];
    const remark = lastRemark(item);
    return remark ? [{ path: item.subject.path, remark }] : [];
  });
}

export function CommentedFiles({ fixed = false }: { fixed?: boolean }) {
  const { actions } = useCompare();
  const files = useCommentedFiles(fixed);
  if (!files.length) return null;
  return (
    <FoldSection id="commented-files" title={COMMENTED_FILES.title} count={files.length}>
      <div className="flex flex-col gap-1.25 pb-1" data-testid="commented-files">
        {files.map(({ path, remark }) => (
          <div
            key={path}
            className="rounded-lg border px-2.5 py-2 text-ui"
            data-testid={`commented-file:${path}`}
          >
            <div className="flex items-center gap-2">
              <FileName path={path} />
              <span className="flex-1" />
              <button
                type="button"
                className="shrink-0 cursor-pointer text-meta underline decoration-border underline-offset-3"
                onClick={() => actions.openFile(path)}
              >
                {COMMENTED_FILES.open}
              </button>
            </div>
            <div className="mt-0.75 whitespace-pre-wrap">
              <span className="text-muted-foreground">
                You: {isQuestion(remark) && `${BRANCH_NOTES.question} · `}
              </span>
              {remark.text}
            </div>
            {fixed && <ItemActions id={fileUid(path)} />}
          </div>
        ))}
      </div>
    </FoldSection>
  );
}

/** A file's path, its folder quiet and its name in full. */
function FileName({ path }: { path: string }) {
  const { dir, name } = split(path);
  return (
    <span className="min-w-0 truncate font-mono text-caption" title={path}>
      <span className="text-muted-foreground">{dir}</span>
      <span className="font-medium">{name}</span>
    </span>
  );
}
