// «This looks like a phone's app»: over the top of the canvas, once per project, while the versions are shown at the
// desktop's width. The app's own signs decide (src/compare/mobile-hint.ts: its manifest asks for a portrait screen, or it
// is an installed app with the pinch zoom off) — unless its page has rules for a desktop's width (`state.wide`, from the
// agent: a site that also installs on a phone); the person decides what to do — show it on a phone, or say it is not one.
// Either answer, and any choice made in the device menu, is kept for the project (device.ts `asked`) and the hint never
// comes back.
import { Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { MobileReason } from "../../../compare/mobile-hint.js";
import { keeper } from "../../keeper.js";
import { deviceChoice, useDeviceChoice, useDeviceReady } from "./device";
import { useCompare } from "./model";

/** The phone the hint offers. */
const OFFER = { id: "iphone-15", name: "iPhone 15" };

const WHY: Record<MobileReason, string> = {
  orientation: "Its manifest asks for a portrait screen.",
  "app-like": "It is an installed app and its page turns the pinch zoom off.",
};

export function MobileHint() {
  const { state } = useCompare();
  const choice = useDeviceChoice();
  const ready = useDeviceReady();
  const hash = state.view?.hash;
  const service = state.app;
  // A page laid out for a desktop's width too is a site that also installs on a phone (`state.wide`).
  const wanted =
    ready && !choice.asked && choice.id === "desktop" && !!hash && !!service && !state.wide;
  const [reason, setReason] = useState<MobileReason | null>(null);

  useEffect(() => {
    if (!wanted || !hash || !service) return;
    let live = true;
    keeper
      .mobileHint(hash, service)
      .then((r) => live && setReason(r.reason))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted, hash, service]);

  if (!wanted || !reason) return null;
  return (
    <div
      data-testid="mobile-hint"
      role="status"
      className="absolute inset-x-2 top-2 z-30 flex items-center gap-3 rounded-xl bg-pane p-2.5 text-ui shadow-lift"
    >
      <Smartphone className="size-5 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 leading-snug">
        <b className="font-semibold">This looks like a phone’s app.</b>{" "}
        <span className="text-muted-foreground">{WHY[reason]} Show it on a phone?</span>
      </p>
      <Button variant="pri" size="24" onClick={() => deviceChoice.set({ id: OFFER.id })}>
        Show on {OFFER.name}
      </Button>
      <Button variant="soft" size="24" onClick={() => deviceChoice.set({})}>
        No, it’s a site
      </Button>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => deviceChoice.set({})}
        className="grid size-5.5 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
