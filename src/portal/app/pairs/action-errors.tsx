// A refusal of the keeper to an action (stop, remove, start, restart a step, review the new tip) is
// said by a line at the card or the button that was pressed, not by a browser alert. The line stays until the action is
// tried again or the person closes it with «×»; the button stays available to try again. One failure per
// scope (a review, a branch, a step), kept here so that the sidebar's row and the status screen of one review
// show the same line. An exception nobody expected is not this: it falls to the panel's error boundary.
import { CircleAlert, X } from "lucide-react";
import { type HTMLAttributes, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { createStore } from "../store";

interface Failure {
  /** What failed, in the words of the button: «Stop failed». */
  what: string;
  /** The keeper's own reason. */
  message: string;
}

const store = createStore<{ failures: ReadonlyMap<string, Failure> }>({ failures: new Map() });

/** The scope of a review's actions, and of a branch's start. */
export const pairScope = (hash: string) => `pair:${hash}`;
export const branchScope = (branch: string) => `branch:${branch}`;

const put = (scope: string, failure: Failure | null) => {
  const failures = new Map(store.get().failures);
  if (failure) failures.set(scope, failure);
  else failures.delete(scope);
  store.set({ failures });
};

/** The line of a scope goes (the action is tried again, or «×»). */
export const clearFailure = (scope: string) => {
  if (store.get().failures.has(scope)) put(scope, null);
};

/** Say a refusal at `scope`. */
export const reportFailure = (scope: string, what: string, e: unknown) =>
  put(scope, { what, message: e instanceof Error ? e.message : String(e) });

/** Run an action of a scope: the old line goes at once, a refusal puts a new one; false — refused. */
export async function attempt(
  scope: string,
  what: string,
  call: () => Promise<unknown>,
): Promise<boolean> {
  clearFailure(scope);
  try {
    await call();
    return true;
  } catch (e) {
    reportFailure(scope, what, e);
    return false;
  }
}

/**
 * The line of a scope; nothing while the scope has no failure. `dense` — under a row of the sidebar (the
 * caption size, the frame's small red block); otherwise the status screen's line.
 */
export function ActionError({
  scope,
  dense = false,
  className,
  ...rest
}: { scope: string; dense?: boolean } & HTMLAttributes<HTMLDivElement>) {
  const failure = useSyncExternalStore(store.subscribe, () => store.get().failures.get(scope));
  if (!failure) return null;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-1.5 rounded-md bg-danger/10 px-2 py-1.5 break-words text-danger",
        dense ? "text-caption" : "text-ui",
        className,
      )}
      {...rest}
    >
      <CircleAlert className="mt-px size-3 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <b className="font-medium">{failure.what}:</b> {failure.message}
      </span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => clearFailure(scope)}
        className="grid size-4 shrink-0 cursor-pointer place-items-center rounded-sm hover:bg-danger/15"
      >
        <X className="size-3" />
      </button>
    </div>
  );
}
