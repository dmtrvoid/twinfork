// The device the canvas pretends to be: a phone or a tablet size for the two versions, drawn in a frame like the
// device's own. The size is the one the site sees (the iframe's width and height — so media queries and the
// mobile layout switch on for real, not by shrinking a desktop page); the stage scales it to fit its cell (`k`, never
// above 1). The person's choice, kept per project by the keeper (the session knows nothing of it). Desktop — no device: the canvas as before.
import { useSyncExternalStore } from "react";
import {
  CUSTOM_MAX,
  CUSTOM_MIN,
  DEFAULT_DEVICE,
  DEVICES,
  type DeviceChoice,
  type DeviceModel,
  parseChoice,
} from "../../../compare/device-choice.js";
import { keeper } from "../../keeper.js";
import { createStore } from "../store";

export { CUSTOM_MAX, CUSTOM_MIN, DEVICES, type DeviceChoice, type DeviceModel, parseChoice };

let touched = false;
let loaded = false;
const store = createStore<DeviceChoice>(DEFAULT_DEVICE);
const readyStore = createStore({ done: false });
/** The project's choice has come from the keeper (or it could not be asked): the automatic phone waits for it. */
export const useDeviceReady = (): boolean =>
  useSyncExternalStore(readyStore.subscribe, () => readyStore.get().done);
/** The project's choice, asked of the keeper at the first use; a choice made before it came is the person's, and stays. */
const get = (): DeviceChoice => {
  if (!loaded) {
    loaded = true;
    keeper
      .device()
      .then((c) => {
        if (!touched) store.set(parseChoice(JSON.stringify(c)));
      })
      .catch(() => {})
      .finally(() => readyStore.set({ done: true }));
  }
  return store.get();
};

export const deviceChoice = {
  get,
  subscribe: store.subscribe,
  set(patch: Partial<DeviceChoice>) {
    get();
    touched = true;
    // Any choice — a model, desktop, the line closed — is made: nothing chooses over it, and Twinfork's own line goes.
    store.set({ auto: false, ...patch, asked: true });
    keeper.setDevice(store.get()).catch(() => {});
  },
};

export const useDeviceChoice = (): DeviceChoice =>
  useSyncExternalStore(deviceChoice.subscribe, get);

/** The device's screen, or null for desktop. */
export interface DeviceScreen {
  name: string;
  kind: "phone" | "tablet" | "desktop" | "custom";
  /** The whole screen in this orientation, CSS px (the status bar included). */
  w: number;
  h: number;
  frame: boolean;
  /** What is in the screen's top edge (turned on its side: its left edge). */
  cutout: DeviceModel["cutout"];
  /**
   * The status bar's height drawn over the top of the screen, CSS px; 0 — none: no frame (the bare screen, the size as
   * the model's), a custom size, or an iPhone on its side (iOS hides the bar there).
   */
  bar: number;
  home: boolean;
  /** The screen's corner radius, CSS px; 0 without the frame. */
  corner: number;
}

export function screenOf(c: DeviceChoice): DeviceScreen | null {
  if (c.id === "desktop") return null;
  const m = DEVICES.find((d) => d.id === c.id);
  const [w, h] = m
    ? c.landscape
      ? [m.h, m.w]
      : [m.w, m.h]
    : c.landscape
      ? [c.custom.h, c.custom.w]
      : [c.custom.w, c.custom.h];
  if (!m) {
    const corner = c.frame ? 16 : 0;
    return {
      name: "Custom",
      kind: "custom",
      w,
      h,
      frame: c.frame,
      cutout: "none",
      bar: 0,
      home: false,
      corner,
    };
  }
  // A desktop size: the bare window as it is, never on its side.
  if (m.kind === "desktop")
    return {
      name: m.name,
      kind: m.kind,
      w: m.w,
      h: m.h,
      frame: false,
      cutout: "none",
      bar: 0,
      home: false,
      corner: 0,
    };
  // On its side an iPhone hides the status bar; Android and iPad keep it.
  const hidden = c.landscape && m.kind === "phone" && m.cutout !== "punch";
  return {
    name: m.name,
    kind: m.kind,
    w,
    h,
    frame: c.frame,
    cutout: c.frame ? m.cutout : "none",
    bar: c.frame && !hidden ? m.bar : 0,
    home: c.frame && m.home,
    corner: c.frame ? m.corner : 0,
  };
}

export const useDeviceScreen = (): DeviceScreen | null => screenOf(useDeviceChoice());

/** A custom size no wider or no taller than this is a phone's. */
const PHONE_MAX = 500;

/** The screen is touched, not pointed at: a phone, a tablet, a custom size of a phone. */
export const isTouchScreen = (s: DeviceScreen | null): boolean =>
  s !== null &&
  (s.kind === "phone" ||
    s.kind === "tablet" ||
    (s.kind === "custom" && Math.min(s.w, s.h) <= PHONE_MAX));

/** The size the site sees: the screen under the status bar. */
export const viewportOf = (s: Pick<DeviceScreen, "w" | "h" | "bar">) => ({
  w: s.w,
  h: s.h - s.bar,
});

/** The bezel around the screen, CSS px of the stage (not scaled with the site). */
export const BEZEL = 11;
/** The screen's corner radius in the site's own px (scaled with it). */
export const cornerOf = (s: DeviceScreen): number => s.corner;
/** The page's corners in its own px (the iframe is scaled with them): under a status bar its top ones are square. */
export const screenCorners = (s: DeviceScreen): string => {
  const r = `${s.corner}px`;
  return s.bar > 0 ? `0 0 ${r} ${r}` : r;
};
