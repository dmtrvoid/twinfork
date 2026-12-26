// The card of
// a step both versions did with another outcome. The step is decided first — «Intended», «Wrong — comment», «Comment» —
// and its consequences stand under it as a tree: grey while undecided, rows with numbers once intended (one «Accept K»),
// one muted line once its comment is saved. The step's standing is its own review mark (`stepStanding`).

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { stepStanding } from "../../../../compare/consequences.js";
import type { DivergedEntry } from "../../../../compare/list.js";
import { pickedEntry } from "../../../../compare/rows.js";
import { stepTrees } from "../../../../compare/step-cause.js";
import { describeStep } from "../../../../compare/steps.js";
import { STEP_WORDS } from "../../../../text/step-words.js";
import { decides } from "../fresh-press";
import { ItemTile } from "../ItemTile";
import { useCompare } from "../model";
import { AcceptMark } from "../review/AcceptMark";
import { CardComposer } from "../review/Composer";
import { ActionError, useSay } from "../review/ItemActions";
import { StateMark } from "../review/marks";
import { lineOf } from "../review/refusal";
import { markIn, openIn, useMarkOf, useReviewView } from "../review/state";
import { Thread } from "../review/Thread";
import { acceptOpen } from "./decide";
import { isOneVersion, OneVersionCard } from "./OneVersion";
import { Card, CardHead, type CardMode, Line, Num, opens } from "./RowParts";
import { usePanelRows } from "./rows";
import { useStepForm, useStepWrongAsk } from "./step-wrong";

/** How many greyed consequences show before «+ K more». */
const SHOWN = 3;

export function StepCard({ entry, mode }: { entry: DivergedEntry; mode: CardMode }) {
  const { state, actions } = useCompare();
  const view = useReviewView();
  const { numbers } = usePanelRows();
  const mark = useMarkOf(entry.uid);
  const standing = stepStanding(mark);
  const selected = pickedEntry(state.selection) === entry.uid;
  // The form's text outlives the card (step-wrong.ts); it closes after the keeper took the
  // words, not before; a refusal is a line under it, the words stay.
  const { form, open: openForm, set: setForm, close: closeForm } = useStepForm(entry.uid);
  const ready = STEP_WORDS.wrongText(describeStep(entry.step), entry.side);
  const n = numbers.get(entry.uid) ?? 0;
  const select = () => actions.select(entry.uid);
  const kept = state.consequences.find((c) => c.step === entry.uid);
  const after = stepTrees(state.entries).get(entry.uid) ?? [];
  // A key's refusal of the step, or of «accept all» of what follows from it, is said with the buttons' own.
  const { say, error, busy, accepts, held } = useSay(
    ...[entry, ...after].map((e) => lineOf("item", e.uid)),
  );
  const count = standing === "intended" ? after.length : (kept?.what.length ?? 0);
  const open = openIn(
    view,
    after.map((e) => e.uid),
  );

  // C on the step (keys.ts): «✗ Wrong — comment», the form with the ready words — on each new ask.
  const ask = useStepWrongAsk(entry.uid);
  const seenAsk = useRef(ask);
  useEffect(() => {
    if (ask === seenAsk.current) return;
    seenAsk.current = ask;
    // An ask on a form already open keeps what is typed in it: the ready words go only into a form that opens.
    if (standing === "undecided") openForm(ready);
  }, [ask, standing, ready, openForm]);

  const saveWrong = async (text: string) => {
    const said = text.trim();
    if (!said) return;
    if (await say(entry.uid, { type: "remark", text: said })) closeForm();
  };

  return (
    <Card
      data-testid={mode === "aside" ? `selected-item:${entry.uid}` : `item:${entry.uid}`}
      data-step-standing={standing}
      selected={selected}
      done={standing === "intended" && !selected}
    >
      <CardHead
        n={n}
        tile={<ItemTile kind="diverged" />}
        title={
          <>
            {entry.label}
            {standing === "intended" && (
              <span
                data-step-chip
                className="ml-1.5 rounded-full px-1.75 text-caption font-normal text-muted-foreground ring-1 ring-border ring-inset"
              >
                {STEP_WORDS.intendedChip}
              </span>
            )}
          </>
        }
        lines={
          <>
            {entry.reason.split(" · ").map((words) => (
              <Line key={words}>{words}</Line>
            ))}
            {standing === "wrong" && (
              <span data-step-sent className="block">
                <Line className="font-medium text-foreground">{STEP_WORDS.saved}</Line>
              </span>
            )}
          </>
        }
        muted={standing === "intended" && !selected}
        current={selected}
        onSelect={select}
        mark={
          view && (
            <AcceptMark
              id={entry.uid}
              label={entry.label}
              mark={mark}
              shown
              selected={selected}
              onSelect={select}
            />
          )
        }
      />
      {/* The step's own thread, as an item card's: the words saved on it, the agent's answers. */}
      <Thread id={entry.uid} className="mt-1.75" />
      {/* Selected, it says the step as an item card does: what was clicked, where, in which versions — not its buttons. */}
      {selected && opens(mode) && isOneVersion(entry) && <OneVersionCard entry={entry} />}
      {standing === "undecided" && form === null && (
        <div className="mt-1.75 flex flex-wrap items-center gap-1.5">
          <Button
            variant="soft"
            size="22"
            {...decides(`accept:${entry.uid}`)}
            disabled={busy || !accepts}
            title={held}
            onClick={() => void say(entry.uid, { type: "accept" })}
          >
            {STEP_WORDS.intended}
          </Button>
          <Button variant="soft" size="22" onClick={() => openForm(ready)}>
            {STEP_WORDS.wrong}
          </Button>
          <Button variant="ghost" size="22" onClick={() => actions.comment(entry.uid)}>
            {STEP_WORDS.comment}
          </Button>
        </div>
      )}
      {selected && <CardComposer id={entry.uid} />}
      {form !== null && (
        <div data-step-wrong className="mt-1.75 flex flex-col gap-1.5 rounded-md bg-sunk p-2">
          <textarea
            // biome-ignore lint/a11y/noAutofocus: the form opens on the person's click, to write in
            autoFocus
            aria-label={STEP_WORDS.wrong}
            className="min-h-14 rounded-sm border border-border bg-background p-1 text-ui"
            value={form}
            onChange={(e) => setForm(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <Button
              variant="soft"
              size="22"
              disabled={!form.trim() || busy}
              onClick={() => void saveWrong(form)}
            >
              {STEP_WORDS.save}
            </Button>
            <Button variant="ghost" size="22" disabled={busy} onClick={closeForm}>
              {STEP_WORDS.cancel}
            </Button>
          </div>
        </div>
      )}
      <ActionError error={error} />
      {standing === "wrong" && count > 0 && (
        <p data-step-not-counted className="mt-1.75 mb-0 text-meta text-muted-foreground">
          {STEP_WORDS.notCounted(count)}
        </p>
      )}
      {standing === "undecided" && count > 0 && (
        <div data-step-tree className="mt-1.75 text-meta text-muted-foreground">
          <div>
            {STEP_WORDS.consequences(count)} · {STEP_WORDS.decideFirst}
          </div>
          <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 pl-3">
            {(kept?.what ?? []).slice(0, SHOWN).map((c) => (
              <li
                key={c.uid}
                data-consequence={c.uid}
                className="truncate opacity-60"
                title={c.label}
              >
                {c.label}
              </li>
            ))}
            {count > SHOWN && <li>{STEP_WORDS.more(count - SHOWN)}</li>}
          </ul>
        </div>
      )}
      {standing === "intended" && count > 0 && (
        <div data-step-tree className="mt-1.75 text-meta">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span>{STEP_WORDS.consequences(count)}</span>
            {open.length > 0 && (
              <Button
                variant="soft"
                size="22"
                disabled={!accepts}
                title={held}
                onClick={() => void acceptOpen(actions, open)}
              >
                {STEP_WORDS.acceptAll(open.length)}
              </Button>
            )}
          </div>
          <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
            {after.map((e) => {
              const m = markIn(view, e.uid);
              return (
                <li
                  key={e.uid}
                  data-consequence={e.uid}
                  data-current={pickedEntry(state.selection) === e.uid || undefined}
                  className={cn(
                    "flex items-start gap-1.75 rounded-sm",
                    // The selected consequence — J / K walk the tree: where the person is.
                    pickedEntry(state.selection) === e.uid && "bg-muted ring-1 ring-border",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => actions.select(e.uid)}
                    className={cn(
                      "flex min-w-0 flex-1 cursor-pointer items-start gap-1.75 rounded-sm text-left",
                      m.verdict === "accepted" && "text-muted-foreground",
                    )}
                  >
                    <Num n={numbers.get(e.uid)} />
                    <span className="min-w-0 flex-1 truncate">{e.label}</span>
                  </button>
                  {view && (
                    <StateMark label={e.label} mark={m} onClick={() => actions.select(e.uid)} />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
