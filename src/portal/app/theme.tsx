// The chrome's theme: dark by default, whatever the system
// says; the button switches it and the browser remembers that choice. `.dark` on <html> turns the
// tokens of index.css; the page under review keeps its own colours.
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { remembered } from "./lib/remembered";

type Theme = "light" | "dark";

/** The button's choice (another tab's too); null — the default, dark. */
const choice = remembered<Theme, null>("twinfork.theme", ["light", "dark"], null, {
  crossTab: true,
});
const current = (): Theme => choice.get() ?? "dark";

function apply() {
  document.documentElement.classList.toggle("dark", current() === "dark");
}

/** Before the first render, so a dark chrome does not flash light. */
export function initTheme() {
  apply();
  choice.subscribe(apply);
}

const subscribe = (l: () => void) => choice.subscribe(l);

/** The switch without its button (a menu's item): the word for the theme it goes to — «Dark theme» / «Light theme». */
export function useThemeToggle(): { label: string; toggle: () => void } {
  const theme = useSyncExternalStore(subscribe, current);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return { label: next === "dark" ? "Dark theme" : "Light theme", toggle: () => choice.set(next) };
}

export function ThemeButton({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, current);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? "Dark theme" : "Light theme";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        choice.set(next);
      }}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted",
        className,
      )}
    >
      {theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  );
}
