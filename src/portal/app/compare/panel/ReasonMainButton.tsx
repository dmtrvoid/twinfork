// The one button that takes the open change of a branch told as reasons on (shown-of.ts `Main`): in its card, under the lens and on
// the card at its place. «✓ Accept» once it was shown — waiting while its way is walked —, else what brings the person to that. A
// does what it does, but for the data put back: what the person entered goes with it, and no key takes that by the way. An item's of
// Twinfork's own list — review/MainButton.tsx.
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SHOW_WORDS } from "../../../../compare/show-words.js";
import { EDIT_WORDS } from "../../../../text/edit-words.js";
import { MERGE } from "../../../../text/pile-words.js";
import { LADDER_WORDS } from "../../../../text/place-words.js";
import { OLD_DATA_WORDS } from "../../../../text/points-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../../text/unavailable-words.js";
import { decides } from "../fresh-press";
import { useCanAccept, useCanDecide } from "../model";
import { CardButton } from "./CardButton";
import type { Main, Shown } from "./shown-of";

/** Why «Accept» takes no press now; undefined — it does. */
export function useAcceptWaits(): (shown: Shown) => string | undefined {
  const paused = !useCanAccept();
  return (shown) =>
    paused ? PAUSED_ACCEPT_HINT : shown === "on-the-way" ? EDIT_WORDS.onTheWay : undefined;
}

export function ReasonMainButton({
  at,
  main,
  accept,
  what,
  way,
  soft = false,
  pointed,
  busy = false,
  onPress,
}: {
  /** Where it stands: in the change's card, or over the site. */
  at: "card" | "lens";
  main: Main;
  /** The words of its accept. */
  accept: string;
  /** What is decided: a press meant for another is not taken (fresh-press.ts). */
  what: string;
  /** What the button that shows the whole change is called (`wayWords`). */
  way: string | null;
  /** Another button beside it is the main one. */
  soft?: boolean;
  pointed: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const waits = useAcceptWaits()(main.is === "wait" ? "on-the-way" : "yes");
  const can = useCanDecide();
  const variant = soft ? "soft" : "pri";
  if (main.is === "put-back")
    return (
      <Button
        size="22"
        variant={variant}
        data-put-back
        onClick={onPress}
        {...decides(`put back ${what}`)}
      >
        {OLD_DATA_WORDS.button}
      </Button>
    );
  if (!can || main.is === "none") return null;
  const press = { variant, pointed, onClick: onPress } as const;
  if (main.is === "show")
    return main.part === undefined ? (
      <CardButton of="record" data-show-reason {...press} {...decides(`show ${what}`)}>
        <Play className="fill-current" /> {way ?? SHOW_WORDS.slow}
      </CardButton>
    ) : (
      <CardButton of="accept" data-show-next {...press} {...decides(`show ${what} ${main.part}`)}>
        <Play className="fill-current" /> {MERGE.showNext}
      </CardButton>
    );
  if (main.is === "ask")
    return (
      <CardButton
        of="accept"
        data-ask-reason
        disabled={busy}
        {...press}
        {...decides(`ask ${what}`)}
      >
        ✎ {LADDER_WORDS.askShow}
      </CardButton>
    );
  return (
    <CardButton
      of="accept"
      {...{ [at === "card" ? "data-accept-reason" : "data-lens-accept"]: "" }}
      disabled={!!waits}
      title={waits}
      {...press}
      {...decides(`accept ${what}`)}
    >
      {accept}
    </CardButton>
  );
}
