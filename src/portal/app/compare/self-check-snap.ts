// The screen as the self-checks see it (src/compare/self-check.ts): read only, nothing of the screen changes. The
// portal hangs it on `window.__twinforkSelfCheck` (controller.ts); the probe (scripts/self-check.ts) reads it after
// each step of its walk.
import { codeOfEntry } from "../../../branchmap/entry-code.js";
import { type EditIndex, editRows, isBeingTold } from "../../../compare/edit-rows.js";
import type { SelfCheckEntry, SelfCheckFile, SelfCheckSnap } from "../../../compare/self-check.js";
import { fileWaitOf, rootsOf } from "../../../review/counting.js";
import { verdictOf } from "../../../review/thread.js";
import type { CompareState } from "./model";
import {
  countedStandings,
  decideUnits,
  listCounts,
  markIn,
  matchesMark,
  newestPersonMessage,
  viewOf,
} from "./review/state";

/** Why the list may still move by itself: a snapshot taken then is not compared. */
function unstableOf(s: CompareState, edits: EditIndex | null | undefined): string[] {
  const out: string[] = [];
  if (s.status !== "ready") out.push(`status ${s.status}`);
  if (s.diff.state === "loading") out.push("loading");
  if (s.held) out.push("held");
  if (s.paused.length) out.push(`paused ${s.paused.join(",")}`);
  if (s.diverged) out.push("diverged");
  if (s.look) out.push("second look");
  if (s.requests === "reading") out.push("reading requests");
  if (s.run?.status.state === "running") out.push("run");
  if (!s.review) out.push("no review yet");
  if (edits && s.entries.some((e) => isBeingTold(e, edits))) out.push("edits not told");
  return out;
}

/** The changed files as the panel judges them: the one rule of what waits for the person, with the round's roots. */
function filesOf(s: CompareState, round: number): SelfCheckFile[] | undefined {
  if (!s.branchmap) return undefined;
  const roots = rootsOf(s.review?.review.items ?? [], round);
  return s.branchmap.files.map((f) => ({
    path: f.path,
    group: f.at.group,
    wait: fileWaitOf(f.at, f.path, roots.files, roots.same),
    ...("unshown" in f.at && f.at.unshown?.length
      ? { unshown: f.at.unshown.map((u): [number, number] => [u.line, u.end]) }
      : {}),
  }));
}

export function selfCheckSnap(s: CompareState, step = ""): SelfCheckSnap {
  const items = s.review?.review.items ?? [];
  const verdicts = new Map(items.map((i) => [i.id, verdictOf(i)]));
  const said = new Map(items.map((i) => [i.id, newestPersonMessage(i.thread)?.id]));
  // «Decide» as the tab lists it: the mark of each entry by the review, the going round's.
  const view = viewOf(s.review, s.branchmap?.round);
  // The records the chip counts, read once: the units and the records of «Decide» both stand on them.
  const held = countedStandings(s.entries, view);
  const byUid = new Map(s.entries.map((e) => [e.uid, e]));
  const here = new Set(
    view?.edits
      ? editRows(s.entries, view.edits, s.path, undefined, s.alone, s.landed).here.flatMap((r) =>
          r.here === "sure" ? r.uid : [],
        )
      : [],
  );
  const entries: SelfCheckEntry[] = s.entries
    // A stand-in for a data item still to be found («Checking the page’s requests…») is not an item of the review.
    .filter((e) => !("checking" in e && e.checking))
    .map((e) => {
      const verdict = verdicts.get(e.uid);
      const word = said.get(e.uid);
      return {
        uid: e.uid,
        kind: e.kind,
        label: e.label,
        ...(e.detail ? { detail: e.detail } : {}),
        page: e.page,
        state: e.state,
        ...("live" in e && e.live ? { live: true } : {}),
        ...(e.gone ? { gone: true } : {}),
        ...(verdict && verdict !== "unseen" ? { verdict } : {}),
        open: matchesMark("unseen", markIn(view, e.uid)),
        ...(word ? { said: word } : {}),
        code: codeOfEntry(e, s.branchmap?.files ?? []),
        ...("under" in e && e.under ? { under: e.under } : {}),
        ...(view?.edits?.itself.has(e.uid) ? { itself: true as const } : {}),
      };
    });
  const sha = (side: "base" | "branch") => s.view?.sides[side]?.sha.slice(0, 12) ?? "?";
  const round = s.review?.review.rounds.at(-1)?.n ?? 0;
  return {
    t: Date.now(),
    step,
    path: s.path,
    app: s.app,
    epoch: `${sha("base")}…${sha("branch")}·r${round}`,
    unstable: unstableOf(s, view?.edits),
    entries,
    ...(view?.edits ? { byEdit: true as const } : {}),
    files: filesOf(s, round),
    ...(s.branchmap?.edits ? { edits: s.branchmap.edits } : {}),
    ...(s.branchmap?.loose ? { loose: s.branchmap.loose } : {}),
    decide: listCounts(s.entries, view).unseen,
    decideSet: {
      records: [...held].map(([uid, standing]) => {
        const subject = view?.byId.get(uid)?.subject ?? byUid.get(uid);
        const verdict = verdicts.get(uid);
        const word = said.get(uid);
        return {
          uid,
          kind: subject?.kind ?? "?",
          label: subject?.label ?? uid,
          page:
            !subject || !("page" in subject)
              ? ""
              : typeof subject.page === "string"
                ? subject.page
                : subject.page.path,
          standing,
          ...(verdict && verdict !== "unseen" ? { verdict } : {}),
          ...(word ? { said: word } : {}),
          ...(here.has(uid) ? { here: true as const } : {}),
          ...(subject?.kind === "edit" ? { detail: subject.detail } : {}),
        };
      }),
      units: decideUnits(s.entries, view, held).map((u) => ({ id: u.id, uids: u.members })),
    },
  };
}
