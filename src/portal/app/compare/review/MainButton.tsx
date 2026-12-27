// The main button of an item that is not accepted by itself (main-act.ts): the way to an edit nobody saw, the ask to the agent, the
// person's own recording, the one accept of «Nothing differs», the reading of «Cannot be shown». What A does, it does. In the
// item's card, the folded bar, under a lens. It says the key where the key is its own.
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { capOf, type KeyId } from "../../../../compare/keytable.js";
import { EDIT_WORDS } from "../../../../text/edit-words.js";
import { READ, SAME } from "../../../../text/pile-words.js";
import { MARK_PRESS } from "../../../../text/review-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../../text/unavailable-words.js";
import { decides } from "../fresh-press";
import type { Going } from "../ladder";
import { goWay, type MainAct, mainActOf, takeAct } from "../main-act";
import { useCanAccept, useCanDecide, useCompare } from "../model";
import { readButton } from "../panel/pile-lines";
import { toggleRecording, useLayer } from "../scenarios/runs";
import { POINTED, usePointed } from "./pointed";

export function useMainAct(id: string): MainAct {
  const { state } = useCompare();
  const { list } = useLayer();
  return mainActOf(state, id, list ?? []);
}

export function MainButton({ id, act }: { id: string; act: MainAct }) {
  const { state, actions } = useCompare();
  const can = useCanDecide();
  const paused = !useCanAccept();
  const pointed = usePointed("accept", id);
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    await takeAct(act, id, state, actions);
    setBusy(false);
  };
  // Going and recording decide nothing: they are there on an older commit too.
  if (act.kind === "go") return <WayButton uid={act.uid} way={act.way} main pointed={pointed} />;
  if (act.kind === "record") return <RecordWay pointed={pointed} />;
  if (!can || act.kind === "none" || act.kind === "accept" || act.kind === "with-agent")
    return null;
  const look = {
    size: "22" as const,
    className: cn(pointed && POINTED),
    "data-pointed": pointed || undefined,
  };
  if (act.kind === "wait")
    return (
      <Button {...look} disabled title={EDIT_WORDS.onTheWay} data-decision="wait">
        {SAME.accept(1)}
      </Button>
    );
  if (act.kind === "ask")
    return (
      <Button
        {...look}
        disabled={busy}
        data-testid="ask-agent"
        data-decision="remark"
        {...decides(`ask:${act.uid}`)}
        aria-keyshortcuts={capOf("accept")}
        onClick={() => void press()}
      >
        {READ.ask(1)}
        <Cap of="accept" />
      </Button>
    );
  if (act.kind === "accept-same")
    return (
      <Button
        {...look}
        variant={act.accepted ? "soft" : "pri"}
        disabled={busy || (paused && !act.accepted)}
        title={paused && !act.accepted ? PAUSED_ACCEPT_HINT : undefined}
        data-decision="accept-same"
        {...decides(`${act.accepted ? "unaccept" : "accept"}:same:${act.ids.join(" ")}`)}
        aria-keyshortcuts={act.accepted ? undefined : capOf("accept")}
        onClick={() => void press()}
      >
        {act.accepted ? MARK_PRESS.undo : SAME.accept(act.ids.length)}
        {!act.accepted && <Cap of="accept" />}
      </Button>
    );
  const word = readButton(state.review?.readiness.reads ?? [], id);
  if (word === null) return null;
  return (
    <Button
      {...look}
      disabled={busy}
      data-testid="read-next"
      {...decides(`read:${id}`)}
      aria-keyshortcuts={capOf("accept")}
      onClick={() => void press()}
    >
      {word}
      <Cap of="accept" />
    </Button>
  );
}

const Cap = ({ of }: { of: KeyId }) => (
  <Kbd variant="quiet" aria-hidden>
    {capOf(of)}
  </Kbd>
);

/** No way to it is known: the person takes it in both versions, and Twinfork keeps the steps. `keyed` — R is this button's here. */
export function RecordWay({
  keyed = true,
  quiet = false,
  pointed = false,
}: {
  keyed?: boolean;
  /** Beside a main button of the place. */
  quiet?: boolean;
  pointed?: boolean;
}) {
  const { actions } = useCompare();
  return (
    <Button
      size="22"
      variant={quiet ? "soft" : "pri"}
      className={cn(pointed && POINTED)}
      data-testid="record-way"
      data-pointed={pointed || undefined}
      aria-keyshortcuts={keyed ? capOf("record") : undefined}
      onClick={() => toggleRecording(actions, false)}
    >
      <span aria-hidden className="size-2 rounded-full bg-danger" />
      {EDIT_WORDS.record}
      {keyed && <Cap of="record" />}
    </Button>
  );
}

/**
 * The way to an edit not on screen: to the place it was seen at — by the steps that led there —, else the page whose code it
 * is in, else the way the agent left on this page. `main` — nothing of the edit was seen, this is where to look: the card's main
 * button.
 */
export function WayButton({
  uid,
  way,
  className,
  main = false,
  pointed = false,
}: {
  uid: string;
  way: Going;
  className?: string;
  main?: boolean;
  pointed?: boolean;
}) {
  const { state, actions } = useCompare();
  const steps = way.kind === "pressed" ? way.way.steps.length : "steps" in way ? way.steps : 0;
  const page = pageOf(way, state.path);
  const button: ReactNode = (
    <Button
      variant={main ? "pri" : "soft"}
      size="22"
      className={cn("max-w-full", pointed && POINTED)}
      title={page}
      data-testid={`open-edit:${uid}`}
      data-address={page}
      data-steps={steps || undefined}
      data-pointed={pointed || undefined}
      aria-keyshortcuts={main ? capOf("accept") : undefined}
      onClick={() => goWay(uid, way, actions)}
    >
      <span className="truncate">{wayWord(way, page)}</span>
      {steps === 0 && <span aria-hidden>→</span>}
      {main && <Cap of="accept" />}
    </Button>
  );
  return className ? <div className={className}>{button}</div> : button;
}

/** The address the way opens; undefined — it starts where the screen is. */
function pageOf(way: Going, here: string): string | undefined {
  if (way.kind === "state") return way.way.kind === "link" ? way.way.path : here;
  return "page" in way ? way.page : undefined;
}

/** «Open “Website”», «▶ Go there · 3 steps»: an address is opened, steps are taken for the person. */
function wayWord(way: Going, page: string | undefined): string {
  if (way.kind === "agent") return EDIT_WORDS.goAgent(way.steps);
  if (way.kind === "pressed") {
    const { steps, kept } = way.way;
    const last = steps.at(-1);
    return kept && last ? EDIT_WORDS.press(last.name) : EDIT_WORDS.go(steps.length);
  }
  if ("steps" in way && way.steps > 0) return EDIT_WORDS.go(way.steps);
  if (way.kind === "back") return EDIT_WORDS.again;
  return EDIT_WORDS.open(("name" in way && way.name) || page || "");
}
