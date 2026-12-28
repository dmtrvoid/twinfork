// The narrow window's «⋯» menu: what the one line on
// top has no room for — mirroring, the site in use, recording, the databases' reset, «About environments», the sheet of
// keys, the theme, the environment's status — and then, after a separator, what is not about the canvas: the
// decision on the branch. The same words as the toolbar's hints, so a
// person finds each control by the name it has on a wide window. «Reset DBs» and «About environments» open their
// own menu under the button, as in the toolbar (the item only says which).
import { MoreHorizontal } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { capOf } from "../../../compare/keytable.js";
import { POINTS_WORDS } from "../../../text/points-words.js";
import { SITE_USE } from "../../../text/site-use-words.js";
import { navigate } from "../router";
import { toggleShortcuts } from "../shell/shortcuts-state";
import { useThemeToggle } from "../theme";
import { toggleAutoLens, useAutoLens } from "./auto-lens";
import { ENVIRONMENTS_WIDTH, EnvironmentsInfo } from "./chrome-parts";
import { useCompare } from "./model";
import { ResetDbsAnchored, useHasDbs } from "./ResetDbs";
import { toggleRecording } from "./scenarios/runs";
import { takeSite } from "./site-hint";

/** What a popover under the «⋯» button shows, opened by an item; none — closed. */
type Under = "reset" | "environments" | null;

function Items({ hash, ask }: { hash: string; ask: (under: Under) => void }) {
  const { state, actions } = useCompare();
  const hasDbs = useHasDbs();
  const theme = useThemeToggle();
  const recording = state.recording !== null;
  const autoLens = useAutoLens();
  return (
    <>
      <DropdownMenuCheckboxItem
        checked={state.mirror}
        onCheckedChange={() => actions.toggleMirror()}
        className="h-6.5 py-0 pr-2.25 pl-6.5 text-ui"
      >
        Mirror clicks
        <DropdownMenuShortcut>{capOf("toggle-mirror")}</DropdownMenuShortcut>
      </DropdownMenuCheckboxItem>
      <DropdownMenuCheckboxItem
        checked={!state.highlight}
        onCheckedChange={() => takeSite(actions)}
        className="h-6.5 py-0 pr-2.25 pl-6.5 text-ui"
      >
        {SITE_USE.use}
        <DropdownMenuShortcut>{capOf("toggle-highlight")}</DropdownMenuShortcut>
      </DropdownMenuCheckboxItem>
      <DropdownMenuCheckboxItem
        checked={autoLens}
        onCheckedChange={toggleAutoLens}
        className="h-6.5 py-0 pr-2.25 pl-6.5 text-ui"
      >
        Open the lens automatically
      </DropdownMenuCheckboxItem>
      <DropdownMenuItem
        disabled={state.status !== "ready" && !recording}
        onSelect={() => toggleRecording(actions, recording)}
      >
        {recording ? "Stop recording" : "Record scenario"}
        <DropdownMenuShortcut>{capOf("record")}</DropdownMenuShortcut>
      </DropdownMenuItem>
      {hasDbs && (
        <DropdownMenuItem
          disabled={state.status !== "ready"}
          onSelect={() => ask("reset")}
          data-testid="menu-reset-dbs"
        >
          {POINTS_WORDS.button}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      {state.view && (
        <DropdownMenuItem onSelect={() => ask("environments")}>About environments</DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={toggleShortcuts}>
        Keyboard shortcuts
        <DropdownMenuShortcut>{capOf("help")}</DropdownMenuShortcut>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={theme.toggle}>{theme.label}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => navigate(`/pair/${hash}`)}>
        Environment status
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => window.open(`/?pair=${hash}`, "_blank")}>
        Open side by side in the full portal
      </DropdownMenuItem>
    </>
  );
}

/**
 * «⋯» and its menu. `children` are the decision's items (put after the canvas's own ones); the menus an item opens
 * hang under the button, which is why the button, the menu and those two live here together.
 */
export function CanvasMenu({ hash, children }: { hash: string; children?: ReactNode }) {
  const { state } = useCompare();
  const [under, setUnder] = useState<Under>(null);
  // An item closes the menu, and the menu gives the focus back to its button — a popover opened by then would be
  // dismissed as «focus went outside»: it opens as the menu has let go of the focus.
  const asked = useRef<Under>(null);
  const button = (
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon-22" className="shrink-0" aria-label="More">
        <MoreHorizontal />
      </Button>
    </DropdownMenuTrigger>
  );
  return (
    <ResetDbsAnchored
      open={under === "reset"}
      onOpenChange={(o) => setUnder(o ? "reset" : null)}
      anchor={
        <span className="inline-flex shrink-0">
          <Popover
            open={under === "environments"}
            onOpenChange={(o) => setUnder(o ? "environments" : null)}
          >
            <PopoverAnchor asChild>
              <span className="inline-flex">
                <DropdownMenu>
                  {button}
                  <DropdownMenuContent
                    align="end"
                    onCloseAutoFocus={(e) => {
                      if (!asked.current) return;
                      e.preventDefault();
                      setUnder(asked.current);
                      asked.current = null;
                    }}
                  >
                    <Items
                      hash={hash}
                      ask={(u) => {
                        asked.current = u;
                      }}
                    />
                    {children && <DropdownMenuSeparator />}
                    {children}
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </PopoverAnchor>
            {state.view && (
              <PopoverContent align="end" className={ENVIRONMENTS_WIDTH}>
                <EnvironmentsInfo view={state.view} />
              </PopoverContent>
            )}
          </Popover>
        </span>
      }
    />
  );
}
