// The commands the person allowed scenarios to run, as the project's config has them. Until the keeper has said, none is: the card
// asks rather than runs one nobody allowed (the keeper would refuse it all the same).
import { useCallback, useEffect, useState } from "react";
import type { ProjectCommand } from "../../../../compare/steps.js";
import type { AllowedCommands } from "../../../command-routes.js";
import { keeper } from "../../../keeper";

export function useCommands(
  hash: string | undefined,
  /** A way runs a command: with none there is nothing to ask the keeper. */
  wanted: boolean,
  /** The change in focus: the list is read anew with each, the person edits the config by hand too. */
  focus: number | null,
): AllowedCommands & { allow(commands: readonly ProjectCommand[]): Promise<void> } {
  const [said, setSaid] = useState<AllowedCommands>({ allowed: [], databases: false });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `focus` is when to ask again
  useEffect(() => {
    if (!wanted || !hash) return;
    let alive = true;
    keeper.allowedCommands(hash).then(
      (now) => alive && setSaid(now),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [hash, wanted, focus]);
  const allow = useCallback(
    async (commands: readonly ProjectCommand[]) => {
      if (hash) setSaid(await keeper.allowCommands(hash, commands));
    },
    [hash],
  );
  return { ...said, allow };
}
