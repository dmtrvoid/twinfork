// The tab «Comments» lists what its count counts: a comment on a file that no element of the page stands for (a file of
// «Unlinked», «Off the page», a server file) is a review item with a remark, and a record in «Comments N» — without this
// block the tab said «No items» at «Comments 1». One card per file: its name, the words, «Open».
import { isQuestion, lastRemark } from "../../../../review/thread.js";
import { BRANCH_NOTES, COMMENTED_FILES } from "../../../../text/review-words.js";
import { FoldSection } from "../../shell/FoldSection";
import { useCompare } from "../model";
import { isRemarkMark, markIn, useReviewView } from "../review/state";
import { FileName } from "./QuietFiles";

/** The files with a comment and no element in the list: what «Comments N» counts that no card shows. */
export function useCommentedFiles() {
  const { state } = useCompare();
  const view = useReviewView();
  if (!view) return [];
  const shown = new Set(state.entries.map((e) => e.uid));
  return [...view.byId.values()].flatMap((item) => {
    if (item.subject.kind !== "file" || shown.has(item.id)) return [];
    if (!isRemarkMark(markIn(view, item.id))) return [];
    const remark = lastRemark(item);
    return remark ? [{ path: item.subject.path, remark }] : [];
  });
}

export function CommentedFiles() {
  const { actions } = useCompare();
  const files = useCommentedFiles();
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
          </div>
        ))}
      </div>
    </FoldSection>
  );
}
