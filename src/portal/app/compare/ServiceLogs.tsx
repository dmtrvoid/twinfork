// What the services wrote to their log at the last step of a change's way (compare/service-log.ts), under the windows: each version's
// under its own page, which stays in sight; what differs is marked. Gone once the person goes on.
import { useRef } from "react";
import { SERVICE_LOG_WORDS } from "../../../text/service-log-words.js";
import { SIDES, type Side } from "../../../types.js";
import { type CellBox, type DeviceBox, type ViewLayout, visibleBox } from "./geometry";
import { useCompare } from "./model";
import { DiffRows, scrollTogether } from "./TextAnswers";

/** The line «the site's window ends here» stands between the window and the log. */
const UNDER_WINDOW = 36;
/** Less than this under the window is no room: the log stands over the window's foot, on at most this share of the cell. */
const ROOM_MIN = 96;
const OVER_SHARE = 0.4;

const placeOf = (cell: CellBox, window: DeviceBox): React.CSSProperties => {
  const foot = cell.top + cell.h;
  const top = window.top + window.height + UNDER_WINDOW;
  const across = { left: window.left, width: window.width };
  return foot - top >= ROOM_MIN
    ? { ...across, top, maxHeight: foot - top }
    : { ...across, top: foot, transform: "translateY(-100%)", maxHeight: cell.h * OVER_SHARE };
};

export function ServiceLogs({ layout }: { layout: ViewLayout }) {
  const { state } = useCompare();
  const { logs } = state.scenarios;
  const panes = useRef<Partial<Record<Side, HTMLElement | null>>>({});
  if (!logs) return null;
  const head = (service: string) => SERVICE_LOG_WORDS.head(service, logs.after);
  return (state.mode === "split" ? SIDES : [state.top]).map((side, i) => {
    const n = i === 0 ? 0 : 1;
    return (
      <section
        key={side}
        ref={(el) => {
          panes.current[side] = el;
        }}
        data-service-log={side}
        aria-label={`${side}: ${logs.of.map((l) => head(l.path)).join(", ")}`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolled by the keyboard
        tabIndex={0}
        onScroll={() => scrollTogether(panes.current, side)}
        className="absolute z-5 overflow-y-auto rounded-md bg-sheet font-mono text-meta text-sheet-foreground"
        style={placeOf(layout.cells[n], visibleBox(layout, n))}
      >
        {logs.of.map((l) => (
          <DiffRows
            key={l.path}
            of={l}
            side={side}
            head={head(l.path)}
            nothing={SERVICE_LOG_WORDS.nothing}
          />
        ))}
      </section>
    );
  });
}
