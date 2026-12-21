// The person's finger, drawn over the page while the portal shows it on a phone's or a tablet's screen: there is no mouse
// there, so nothing is drawn until the screen is touched. A circle of a fingertip where it is pressed, a trail behind it as
// it is led, the circle spreading and fading as it is let go — the same in the version the person is in and in the other one.
// The way the touch indicators of simulators and recorders draw it (mockups/touch, 2026-12-20).
import type { Point } from "../compare/anchor.js";
import { adoptStyles } from "./sheet.js";

/** A fingertip on glass, CSS px of the page: the size a touch target is made for. */
const FINGER_PX = 44;
/** The trail is what the finger passed in this time (ms), at its widest by the finger (px). */
const TRAIL_MS = 500;
const TRAIL_PX = 12;
/** How long the circle spreads and fades once the finger is up. */
const LIFT_MS = 350;

const CSS = `
.finger { position: fixed; left: 0; top: 0; width: ${FINGER_PX}px; height: ${FINGER_PX}px; margin: ${-FINGER_PX / 2}px 0 0 ${-FINGER_PX / 2}px;
  box-sizing: border-box; border: 2px solid rgba(255,255,255,.95); border-radius: 50%; background: rgba(160,160,168,.4);
  box-shadow: 0 0 0 1.25px rgba(0,0,0,.45), 0 2px 8px rgba(0,0,0,.25); pointer-events: none; }
.finger.approx { opacity: .5; }
.finger.up { animation: finger-up ${LIFT_MS}ms ease-out forwards; }
@keyframes finger-up { to { opacity: 0; scale: 1.6; } }
.trail { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.trail.up { opacity: 0; transition: opacity ${LIFT_MS}ms ease-out; }
.trail path { fill: rgba(255,255,255,.5); stroke: rgba(0,0,0,.3); stroke-width: 1; }
`;

/** The mouse over a touch screen: no arrow, a small ring to aim with. */
const AIM = `*, *::before, *::after { cursor: url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><circle cx="11" cy="11" r="8.5" fill="rgba(160,160,168,.35)" stroke="#000" stroke-opacity=".45" stroke-width="3"/><circle cx="11" cy="11" r="8.5" fill="none" stroke="#fff" stroke-width="1.5"/></svg>',
)}") 11 11, default !important; }`;

type Passed = Point & { t: number };

/** The trail as a ribbon: nothing at its tail, `TRAIL_PX` wide at the finger. */
export function ribbon(points: readonly Point[]): string {
  if (points.length < 2) return "";
  const left: string[] = [];
  const right: string[] = [];
  for (const [k, p] of points.entries()) {
    const a = points[Math.max(0, k - 1)] ?? p;
    const b = points[Math.min(points.length - 1, k + 1)] ?? p;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const w = (TRAIL_PX / 2) * (k / (points.length - 1));
    const n = { x: (-(b.y - a.y) / len) * w, y: ((b.x - a.x) / len) * w };
    left.push(`${(p.x + n.x).toFixed(1)} ${(p.y + n.y).toFixed(1)}`);
    right.unshift(`${(p.x - n.x).toFixed(1)} ${(p.y - n.y).toFixed(1)}`);
  }
  return `M${[...left, ...right].join("L")}Z`;
}

export class Touch {
  /** The finger on the screen now; null — none. */
  private finger: HTMLElement | null = null;
  private passed: Passed[] = [];
  private trail: SVGSVGElement;
  private path: SVGPathElement;
  private frame = 0;
  private aim: CSSStyleSheet | null = null;

  constructor(
    root: ShadowRoot,
    private layer: HTMLElement,
  ) {
    adoptStyles(root, CSS);
    const ns = "http://www.w3.org/2000/svg";
    this.trail = document.createElementNS(ns, "svg");
    this.trail.setAttribute("class", "trail");
    this.path = document.createElementNS(ns, "path");
    this.trail.append(this.path);
    layer.append(this.trail);
  }

  /** The page is on a touch screen: the mouse's arrow gives way to a ring. */
  setScreen(on: boolean) {
    if (on === (this.aim !== null)) return;
    if (this.aim) {
      const gone = this.aim;
      this.aim = null;
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== gone);
      this.up();
      return;
    }
    this.aim = new CSSStyleSheet();
    this.aim.replaceSync(AIM);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.aim];
  }

  /** The finger is at this point of the window: it touched there, or was led there. `approx` — somewhere near it. */
  at(p: Point, approx = false) {
    if (!this.finger) {
      this.finger = document.createElement("div");
      this.passed = [];
      this.trail.classList.remove("up");
      this.layer.append(this.finger);
    }
    this.finger.className = approx ? "finger approx" : "finger";
    this.finger.style.translate = `${p.x}px ${p.y}px`;
    const last = this.passed.at(-1);
    if (last?.x === p.x && last.y === p.y) return;
    this.passed.push({ ...p, t: performance.now() });
    if (!this.frame) this.fade();
  }

  /** The finger is off the screen. */
  up() {
    const el = this.finger;
    if (!el) return;
    this.finger = null;
    el.classList.add("up");
    this.trail.classList.add("up");
    setTimeout(() => el.remove(), LIFT_MS);
  }

  /** The trail follows the finger, up to its edge, and is gone `TRAIL_MS` after it stopped. */
  private fade() {
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const now = performance.now();
      this.passed = this.passed.filter((p) => now - p.t < TRAIL_MS);
      const tip = this.passed.at(-1);
      const behind = this.passed.filter(
        (p) => tip && Math.hypot(p.x - tip.x, p.y - tip.y) >= FINGER_PX / 2,
      );
      this.path.setAttribute("d", ribbon(behind));
      if (this.passed.length) this.fade();
    });
  }
}
