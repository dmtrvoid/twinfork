// The window the site sees (device.ts; beta.3 P7, 2026-12-14 — the width is chosen here): a button with its name and size —
// «Canvas · 896×858», «Laptop · 1280×800», «iPhone 15 · 393×852» — and the list: the canvas and desktop sizes, phones and
// tablets, a custom size, the bezel on or off, the turn on its side. In the toolbar, between the view and the address. The
// zoom is not here: it never changes the window (Toolbar.tsx).
import { Check, ChevronDown, Monitor, RotateCw, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ZOOM_WORDS } from "../../../text/zoom-words.js";
import { IconTool } from "./chrome-parts";
import {
  CUSTOM_MAX,
  CUSTOM_MIN,
  DEVICES,
  type DeviceModel,
  deviceChoice,
  screenOf,
  useDeviceChoice,
} from "./device";
import { canvasScreen, useStageSize } from "./geometry";

const size = (d: Pick<DeviceModel, "w" | "h">) => `${d.w}×${d.h}`;

function Row({ d }: { d: DeviceModel }) {
  const c = useDeviceChoice();
  return (
    <DropdownMenuItem onSelect={() => deviceChoice.set({ id: d.id })}>
      <Check className={cn("size-3!", c.id !== d.id && "invisible")} />
      {d.name}
      <span className="ml-auto font-mono text-caption text-muted-foreground">{size(d)}</span>
    </DropdownMenuItem>
  );
}

/** Width and height of the custom size, two small fields right of the button; kept in the limits. */
function CustomSize() {
  const c = useDeviceChoice();
  const field = (key: "w" | "h", label: string) => (
    <input
      aria-label={label}
      type="number"
      min={CUSTOM_MIN}
      max={CUSTOM_MAX}
      value={c.custom[key]}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n))
          deviceChoice.set({
            custom: {
              ...c.custom,
              [key]: Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Math.round(n))),
            },
          });
      }}
      className="h-5.5 w-14 rounded-md bg-sunk px-1.5 text-center font-mono text-caption outline-none ring-1 ring-border ring-inset focus-visible:outline-2 focus-visible:outline-ring"
    />
  );
  return (
    <span className="flex shrink-0 items-center gap-1 text-caption text-muted-foreground">
      {field("w", "Custom width")}×{field("h", "Custom height")}
    </span>
  );
}

export function DeviceMenu() {
  const c = useDeviceChoice();
  const screen = screenOf(c);
  const canvas = canvasScreen(useStageSize());
  const shown = screen ?? { name: "Canvas", kind: "desktop" as const, w: canvas.w, h: canvas.h };
  const Icon = shown.kind === "desktop" ? Monitor : Smartphone;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant={screen ? "soft" : "ghost"}
            size="22"
            aria-label="Device"
            title={`The window the site sees: ${shown.name} · ${shown.w}×${shown.h}`}
            data-testid="device-menu"
            className="shrink-0"
          >
            <Icon className="size-3.25!" />
            {/* The name where the toolbar has the room; the size is what says the window. */}
            <span className="hidden @min-[1000px]:inline">{shown.name}</span>
            {/* On a canvas this narrow the toolbar's last button lay past the window's edge. */}
            <span className="hidden font-normal text-muted-foreground tabular-nums @min-[640px]:inline @max-[979px]:group-data-crowded/toolbar:hidden">
              <span className="hidden @min-[1000px]:inline">· </span>
              {shown.w}×{shown.h}
            </span>
            <ChevronDown className="size-3!" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>Desktop</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => deviceChoice.set({ id: "desktop" })}>
            <Check className={cn("size-3!", c.id !== "desktop" && "invisible")} />
            {ZOOM_WORDS.canvas}
            <span className="ml-auto font-mono text-caption text-muted-foreground">
              {size(canvas)}
            </span>
          </DropdownMenuItem>
          {DEVICES.filter((d) => d.kind === "desktop").map((d) => (
            <Row key={d.id} d={d} />
          ))}
          <DropdownMenuLabel>Phones</DropdownMenuLabel>
          {DEVICES.filter((d) => d.kind === "phone").map((d) => (
            <Row key={d.id} d={d} />
          ))}
          <DropdownMenuLabel>Tablets</DropdownMenuLabel>
          {DEVICES.filter((d) => d.kind === "tablet").map((d) => (
            <Row key={d.id} d={d} />
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => deviceChoice.set({ id: "custom" })}>
            <Check className={cn("size-3!", c.id !== "custom" && "invisible")} />
            Custom size…
            <span className="ml-auto font-mono text-caption text-muted-foreground">W × H</span>
          </DropdownMenuItem>
          <DropdownMenuCheckboxItem
            checked={c.frame}
            disabled={!screen || screen.kind === "desktop"}
            onCheckedChange={(frame) => deviceChoice.set({ frame })}
            onSelect={(e) => e.preventDefault()}
          >
            Device frame
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {c.id === "custom" && <CustomSize />}
      {screen && screen.kind !== "desktop" && (
        <IconTool
          label="Rotate the device"
          pressed={c.landscape}
          onClick={() => deviceChoice.set({ landscape: !c.landscape })}
        >
          <RotateCw />
        </IconTool>
      )}
    </>
  );
}
