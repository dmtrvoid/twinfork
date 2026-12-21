// «This looks like a phone's app»: such an app opens on a phone by itself, once per project, with a line over the top of
// the canvas that says so and takes it back («Show desktop»). The app's own signs decide (src/compare/mobile-hint.ts) —
// unless its page has rules for a desktop's width (`state.wide`, from the agent: a site that also installs on a phone),
// so nothing is chosen before both versions' pages have been read (`state.compared`). Any choice made before — in the
// device menu or here — is kept for the project (device.ts `asked`) and is never chosen over.
import { Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { keeper } from "../../keeper.js";
import { DEVICES, deviceChoice, useDeviceChoice, useDeviceReady } from "./device";
import { useCompare } from "./model";

/** The phone such an app is shown on. */
const PHONE = "iphone-15";
const PHONE_NAME = DEVICES.find((d) => d.id === PHONE)?.name;

/** The choice itself, apart from the line: asked for by the screen whatever it draws over the canvas. */
export function useAutoPhone(): void {
  const { state } = useCompare();
  const choice = useDeviceChoice();
  const ready = useDeviceReady();
  const hash = state.view?.hash;
  const service = state.app;
  // A page laid out for a desktop's width too is a site that also installs on a phone (`state.wide`).
  const wanted =
    ready && !choice.asked && choice.id === "desktop" && !!hash && !!service && !state.wide;
  const [phone, setPhone] = useState(false);
  const read = state.compared !== null;

  useEffect(() => {
    if (!wanted || !hash || !service) return;
    let live = true;
    keeper
      .mobileHint(hash, service)
      .then((r) => live && setPhone(r.reason !== null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted, hash, service]);

  useEffect(() => {
    if (wanted && phone && read) deviceChoice.set({ id: PHONE, auto: true });
  }, [wanted, phone, read]);
}

export function MobileHint() {
  const choice = useDeviceChoice();
  if (!choice.auto || choice.id === "desktop") return null;
  return (
    <div
      data-testid="mobile-hint"
      role="status"
      className="absolute inset-x-2 top-2 z-30 flex items-center gap-3 rounded-xl bg-pane p-2.5 text-ui shadow-lift"
    >
      <Smartphone className="size-5 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 leading-snug">
        <b className="font-semibold">Shown on {PHONE_NAME}.</b>{" "}
        <span className="text-muted-foreground">This looks like a phone’s app.</span>
      </p>
      <Button variant="soft" size="24" onClick={() => deviceChoice.set({ id: "desktop" })}>
        Show desktop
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
