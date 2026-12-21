// Who the versions are opened as: the test user from config.yml (the default) or an anonymous
// visitor — for a branch that changes the login page or other pages outside the login. The menu
// switches and reloads both versions where the screen is; each mode keeps its own cookies.
// The chip is the user's letter in a circle and a chevron; «Logged out» is a
// dashed «?» instead of the letter, and the words are in the hint and in the menu (title «Logged out» /
// «Logged in: <user>»). The «?» too while the auto login did not get through: the mode is the test user's, nobody is in.
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FOCUS_OUTLINE } from "@/components/ui/work";
import { cn } from "@/lib/utils";
import { NOT_LOGGED_IN } from "../../../text/review-words.js";
import { SIDES } from "../../../types.js";
import { setLoginInAddress } from "../router";
import { useCompare } from "./model";

export function LoginMenu() {
  const { state } = useCompare();
  const login = state.view?.login;
  if (!login) return null;
  const guest = login.on && SIDES.some((s) => ["guest", "failed"].includes(state.login[s]));
  const signedIn = login.on && !guest;
  const options: Array<[boolean, string, string]> = [
    [
      false,
      "Logged out",
      "As a guest: auto-login is off; you can view, go through and record the login page",
    ],
    [true, login.user, "Test user from config.yml"],
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Login mode"
          data-login={login.on ? "on" : "off"}
          title={guest ? NOT_LOGGED_IN.chip : login.on ? `Logged in: ${login.user}` : "Logged out"}
          className={cn(
            "inline-flex h-5.5 shrink-0 items-center gap-0.5 rounded-md px-0.5 text-muted-foreground hover:bg-muted",
            FOCUS_OUTLINE,
          )}
        >
          <span
            className={cn(
              "grid size-4.5 shrink-0 place-items-center rounded-full text-caption font-semibold",
              signedIn
                ? "bg-foreground text-background"
                : "border-pill border-dashed border-muted-foreground/60 text-muted-foreground",
            )}
          >
            {signedIn ? (login.user[0] ?? "?").toUpperCase() : "?"}
          </span>
          <ChevronDown className="size-3!" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuRadioGroup
          value={String(login.on)}
          onValueChange={(v) => setLoginInAddress(v === "true")}
        >
          {options.map(([on, title, hint]) => (
            <DropdownMenuRadioItem
              key={String(on)}
              value={String(on)}
              className="h-auto flex-col items-start gap-0 py-1.5 pr-2 pl-6.5 text-ui"
            >
              <span className="font-medium">{title}</span>
              <span className="text-meta text-muted-foreground">{hint}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <p className="mt-1 border-t px-2 pt-2 pb-1 text-meta text-muted-foreground">
          Both versions reload at {state.path}. The login of the other mode is kept.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
