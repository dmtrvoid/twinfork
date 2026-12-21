// The device the canvas pretends to be, the part the keeper and the portal share: the models, the choice and how a
// stored choice is read back. Per project: the keeper keeps it in `.twinfork/state/settings/device.json`
// (src/pairs/device-setting.ts); the screen draws it (src/portal/app/compare/device.ts). No browser, no node here.

export interface DeviceModel {
  id: string;
  name: string;
  /** A desktop size is a bare window: no bezel, no status bar, not turned on its side (2026-12-14). */
  kind: "phone" | "tablet" | "desktop";
  /** Portrait size of the whole screen, CSS px. */
  w: number;
  h: number;
  /**
   * What sits in the screen's top edge: the Dynamic Island (iPhone 14 Pro and later, 15), a punch-hole camera (Pixel,
   * Galaxy), or nothing (iPhone SE — the camera is in the bezel above the screen; iPad — in the bezel too).
   */
  cutout: "island" | "punch" | "none";
  /**
   * The status bar's height in portrait, CSS px: the band of time, network and battery the browser fills with the
   * page's colour — the page itself begins under it, so the site sees `h − bar`. Published values: iPhone with the
   * Dynamic Island 59 (the top safe area), iPhone SE 20, iPad 24, Android 24 (the platform's default; a cutout makes it
   * at least the cutout's height).
   */
  bar: number;
  /** A home indicator (gesture bar) at the bottom; the SE has a home button instead, in the bezel. */
  home: boolean;
  /** The screen's corner radius, CSS px: the SE's screen is square, a tablet's barely round. */
  corner: number;
}

/** A desktop window of a given size: no bezel, no status bar. */
const desktop = (id: string, name: string, w: number, h: number): DeviceModel => ({
  id,
  name,
  kind: "desktop",
  w,
  h,
  cutout: "none",
  bar: 0,
  home: false,
  corner: 0,
});

export const DEVICES: readonly DeviceModel[] = [
  // The width the site sees on a laptop and on monitors (beta.3 P7, 2026-12-14): beside «the canvas», the window's own size.
  desktop("laptop", "Laptop", 1280, 800),
  desktop("desktop-1440", "Desktop", 1440, 900),
  desktop("wide", "Wide desktop", 1920, 1080),
  {
    id: "iphone-se",
    name: "iPhone SE",
    kind: "phone",
    w: 375,
    h: 667,
    cutout: "none",
    bar: 20,
    home: false,
    corner: 0,
  },
  {
    id: "iphone-15",
    name: "iPhone 15",
    kind: "phone",
    w: 393,
    h: 852,
    cutout: "island",
    bar: 59,
    home: true,
    corner: 55,
  },
  {
    id: "iphone-15-pro-max",
    name: "iPhone 15 Pro Max",
    kind: "phone",
    w: 430,
    h: 932,
    cutout: "island",
    bar: 59,
    home: true,
    corner: 55,
  },
  {
    id: "pixel-8",
    name: "Pixel 8",
    kind: "phone",
    w: 412,
    h: 915,
    cutout: "punch",
    bar: 24,
    home: true,
    corner: 38,
  },
  {
    id: "galaxy-s23",
    name: "Galaxy S23",
    kind: "phone",
    w: 360,
    h: 780,
    cutout: "punch",
    bar: 24,
    home: true,
    corner: 32,
  },
  {
    id: "ipad-mini",
    name: "iPad mini",
    kind: "tablet",
    w: 744,
    h: 1133,
    cutout: "none",
    bar: 24,
    home: true,
    corner: 18,
  },
  {
    id: "ipad",
    name: "iPad",
    kind: "tablet",
    w: 820,
    h: 1180,
    cutout: "none",
    bar: 24,
    home: true,
    corner: 18,
  },
];

/** The custom size's limits: a site is not asked to lay itself out narrower than a watch or wider than a monitor. */
export const CUSTOM_MIN = 200;
export const CUSTOM_MAX = 3000;

/** The choice: `desktop` (none), a model of `DEVICES`, or `custom` (its own width and height). */
export interface DeviceChoice {
  id: string;
  /** Turned on its side: width and height swapped. */
  landscape: boolean;
  /** The device's bezel around each version; off — the bare screen. */
  frame: boolean;
  /** The device has been chosen — by the person, or by Twinfork for a phone's app: it is not chosen again (MobileHint.tsx). */
  asked: boolean;
  /** Twinfork chose the phone itself and the person has not answered: the line with «Show desktop» is on screen. */
  auto: boolean;
  custom: { w: number; h: number };
}

export const DEFAULT_DEVICE: DeviceChoice = {
  id: "desktop",
  landscape: false,
  frame: true,
  asked: false,
  auto: false,
  custom: { w: 390, h: 844 },
};

const clamp = (n: unknown, fallback: number): number =>
  typeof n === "number" && Number.isFinite(n)
    ? Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Math.round(n)))
    : fallback;

/** What was stored, or the default: an old build's word or a hand edit reads as «desktop». */
export function parseChoice(raw: string | null | undefined): DeviceChoice {
  if (!raw) return DEFAULT_DEVICE;
  try {
    const v = JSON.parse(raw) as Partial<DeviceChoice> | null;
    if (!v || typeof v !== "object") return DEFAULT_DEVICE;
    const known = v.id === "desktop" || v.id === "custom" || DEVICES.some((d) => d.id === v.id);
    return {
      id: known ? (v.id as string) : "desktop",
      landscape: v.landscape === true,
      frame: v.frame !== false,
      asked: v.asked === true,
      auto: v.auto === true,
      custom: {
        w: clamp(v.custom?.w, DEFAULT_DEVICE.custom.w),
        h: clamp(v.custom?.h, DEFAULT_DEVICE.custom.h),
      },
    };
  } catch {
    return DEFAULT_DEVICE;
  }
}
