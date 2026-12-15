// The bezel of the device chosen in the toolbar (device.ts), drawn around one version's screen: behind the iframe (the
// bezel) and over it (the island, the home bar) — never in its way: the page keeps every click. Black in both themes, a
// device's own colour, not the portal's.
import { BEZEL, cornerOf, type DeviceScreen } from "./device";
import type { DeviceBox } from "./geometry";

const BLACK = "#15161a";
const EDGE = "#3a3b42";

/** The bezel behind the screen, `outer` is the device's box in the stage. */
export function DeviceBezel({
  outer,
  screen,
  side,
  k,
}: {
  outer: DeviceBox;
  screen: DeviceScreen;
  side: string;
  k: number;
}) {
  if (!screen.frame) return null;
  return (
    <div
      aria-hidden
      data-device-bezel={side}
      className="pointer-events-none absolute z-0"
      style={{
        left: outer.left,
        top: outer.top,
        width: outer.width,
        height: outer.height,
        borderRadius: cornerOf(screen) * k + BEZEL,
        background: BLACK,
        boxShadow: `0 0 0 2px ${EDGE}, 0 14px 30px rgba(0,0,0,.25)`,
      }}
    />
  );
}

/** The status bar's colour: the page's own (the agent's `tint`), white until it is heard. */
export interface Tint {
  color: string;
  dark: boolean;
}

/**
 * What the device draws over its screen, each by the model (src/compare/device-choice.ts): the status bar the browser
 * paints with the page's colour (the page begins under it), the cutout in its top edge — the Dynamic Island, a
 * punch-hole camera, or none (iPhone SE, iPad: the camera is in the bezel) — and the home indicator.
 */
export function DeviceDetails({
  outer,
  screen,
  k,
  tint,
}: {
  outer: DeviceBox;
  screen: DeviceScreen;
  k: number;
  tint: Tint | null;
}) {
  if (!screen.frame) return null;
  const landscape = screen.w > screen.h;
  const left = outer.left + BEZEL;
  const top = outer.top + BEZEL;
  const w = screen.w * k;
  const h = screen.h * k;
  const ink = tint?.dark ? "#ffffff" : "#000000";
  const r = screen.corner * k;
  const iphone = screen.cutout === "island" || (screen.kind === "phone" && screen.bar === 20);
  // The island: 126 × 37 pt, 11 pt from the edge (Apple's published size for the iPhone 15).
  const island = { long: 126 * k, short: 37 * k, inset: 11 * k };
  // A punch-hole camera: ~12 px round, in the middle of the status bar.
  const hole = 12 * k;
  const barH = screen.bar * k;
  const font = (screen.cutout === "island" ? 17 : screen.bar === 20 ? 12 : 13) * k;
  return (
    <>
      {screen.bar > 0 && (
        <div
          aria-hidden
          data-device-statusbar
          className="pointer-events-none absolute z-3 flex items-center font-semibold tabular-nums"
          style={{
            left,
            top,
            width: w,
            height: barH,
            background: tint?.color ?? "#ffffff",
            color: ink,
            borderTopLeftRadius: r,
            borderTopRightRadius: r,
            fontSize: font,
            fontFamily: iphone
              ? "-apple-system, system-ui, sans-serif"
              : "Roboto, system-ui, sans-serif",
            letterSpacing: iphone ? "-0.02em" : undefined,
          }}
        >
          {screen.cutout === "island" ? (
            // Both ears of the island: the time on the left, the icons on the right, level with the island.
            <>
              <span className="flex flex-1 justify-center">9:41</span>
              <span style={{ width: island.long }} />
              <span className="flex flex-1 justify-center">
                <StatusIcons ink={ink} k={k} />
              </span>
            </>
          ) : screen.kind === "phone" && iphone ? (
            // The SE: the network on the left, the time in the middle, the battery on the right.
            <>
              <span className="flex-1" style={{ paddingLeft: 6 * k }}>
                <Signal ink={ink} k={k} />
              </span>
              <span>9:41 AM</span>
              <span className="flex flex-1 justify-end" style={{ paddingRight: 6 * k }}>
                <Battery ink={ink} k={k} />
              </span>
            </>
          ) : (
            // Android and iPad: the time on the left, the icons on the right.
            <>
              <span
                className="flex-1"
                style={{ paddingLeft: (screen.kind === "tablet" ? 20 : 16) * k }}
              >
                9:41
              </span>
              <span
                className="flex"
                style={{ paddingRight: (screen.kind === "tablet" ? 20 : 16) * k }}
              >
                <StatusIcons ink={ink} k={k} />
              </span>
            </>
          )}
        </div>
      )}
      {screen.cutout === "island" && (
        <div
          aria-hidden
          data-device-island
          className="pointer-events-none absolute z-3 rounded-full bg-black"
          style={
            landscape
              ? {
                  left: left + island.inset,
                  top: top + (h - island.long) / 2,
                  width: island.short,
                  height: island.long,
                }
              : {
                  left: left + (w - island.long) / 2,
                  top: top + island.inset,
                  width: island.long,
                  height: island.short,
                }
          }
        />
      )}
      {screen.cutout === "punch" && (
        <div
          aria-hidden
          data-device-punch
          className="pointer-events-none absolute z-3 rounded-full bg-black"
          style={
            landscape
              ? { left: left + 8 * k, top: top + (h - hole) / 2, width: hole, height: hole }
              : {
                  left: left + (w - hole) / 2,
                  top: top + (barH - hole) / 2,
                  width: hole,
                  height: hole,
                }
          }
        />
      )}
      {screen.home && (
        <div
          aria-hidden
          data-device-home
          className="pointer-events-none absolute z-3 rounded-full"
          style={{
            left: left + (w - (landscape ? 200 : 134) * k) / 2,
            top: top + h - 8 * k - 5 * k,
            width: (landscape ? 200 : 134) * k,
            height: Math.max(2, 5 * k),
            background: BLACK,
            opacity: 0.85,
          }}
        />
      )}
    </>
  );
}

const Signal = ({ ink, k }: { ink: string; k: number }) => (
  <svg width={17 * k} height={11 * k} viewBox="0 0 17 11" fill={ink} aria-hidden>
    <rect x="0" y="7" width="3" height="4" rx="1" />
    <rect x="4.5" y="5" width="3" height="6" rx="1" />
    <rect x="9" y="2.5" width="3" height="8.5" rx="1" />
    <rect x="13.5" y="0" width="3" height="11" rx="1" />
  </svg>
);

const Wifi = ({ ink, k }: { ink: string; k: number }) => (
  <svg width={15 * k} height={11 * k} viewBox="0 0 15 11" fill={ink} aria-hidden>
    <path d="M7.5 2.2c2.2 0 4.2.8 5.7 2.2l1.2-1.2A9.7 9.7 0 0 0 7.5.5 9.7 9.7 0 0 0 .6 3.2l1.2 1.2a8.1 8.1 0 0 1 5.7-2.2Z" />
    <path d="M7.5 5.4c1.3 0 2.5.5 3.4 1.3l1.2-1.2a6.6 6.6 0 0 0-9.2 0l1.2 1.2c.9-.8 2.1-1.3 3.4-1.3Z" />
    <path d="M7.5 8.5c.5 0 .9.2 1.2.5L7.5 10.6 6.3 9c.3-.3.7-.5 1.2-.5Z" />
  </svg>
);

const Battery = ({ ink, k }: { ink: string; k: number }) => (
  <svg width={25 * k} height={12 * k} viewBox="0 0 25 12" fill="none" aria-hidden>
    <rect x="0.5" y="0.5" width="21" height="11" rx="3" stroke={ink} strokeOpacity=".4" />
    <rect x="2" y="2" width="18" height="8" rx="1.8" fill={ink} />
    <path d="M23 4v4a2 2 0 0 0 0-4Z" fill={ink} fillOpacity=".4" />
  </svg>
);

/** Network, Wi-Fi, battery: the right side of the status bar. */
function StatusIcons({ ink, k }: { ink: string; k: number }) {
  return (
    <span className="flex items-center" style={{ gap: 5 * k }}>
      <Signal ink={ink} k={k} />
      <Wifi ink={ink} k={k} />
      <Battery ink={ink} k={k} />
    </span>
  );
}
