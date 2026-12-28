// The commands of scenarios, mounted under /api/pairs/:hash:
//   GET  commands      those the person allowed (`commands:` of the project's config) → AllowedCommands
//   POST commands      {commands}: the person's yes, from the card of the change that runs them → AllowedCommands
//   POST command-step  {side, run, cwd?}: a scenario's command step in one version, from the portal's player: answered once it ended,
//                      cut short when the asker goes; 403 — it is not allowed, 422 — it failed, in its words
import type { ProjectCommand } from "../compare/steps.js";
import { allowCommands } from "../config/commands.js";
import { loadConfig } from "../config/load.js";
import type { PairManager } from "../pairs/manager.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { CommandSchema } from "../scenarios/format.js";
import { PAIR_PATH } from "./pair-route.js";
import type { Writing } from "./points-routes.js";

export interface AllowedCommands {
  allowed: ProjectCommand[];
  /** The versions work on databases Twinfork made. */
  databases: boolean;
}

/** More than any change needs. */
const COMMANDS_MAX = 20;

export function commandRoutes(
  manager: Pick<PairManager, "runCommandStep">,
  root: string,
  writing: Writing,
): Route<PairCtx>[] {
  const allowed = (): AllowedCommands => {
    const { commands = [], database } = loadConfig(root);
    return { allowed: commands, databases: !!database };
  };
  return [
    {
      method: "GET",
      path: `${PAIR_PATH}/commands`,
      handler: async ({ res }) => send(res, 200, allowed()),
    },
    {
      method: "POST",
      path: `${PAIR_PATH}/commands`,
      handler: async ({ req, res }) => {
        const { commands } = ((await readJson(req)) ?? {}) as { commands?: unknown };
        const read = CommandSchema.array().min(1).max(COMMANDS_MAX).safeParse(commands);
        if (!read.success)
          return send(res, 400, { error: read.error.issues[0]?.message ?? "not commands" });
        allowCommands(root, read.data);
        send(res, 200, allowed());
      },
    },
    {
      method: "POST",
      path: `${PAIR_PATH}/command-step`,
      handler: async ({ req, res, pair }) => {
        const body = ((await readJson(req)) ?? {}) as { side?: unknown };
        const { side } = body;
        const step = CommandSchema.safeParse(body);
        if (side !== "base" && side !== "branch")
          return send(res, 400, { error: "side — base or branch" });
        if (!step.success)
          return send(res, 400, { error: step.error.issues[0]?.message ?? "not a command" });
        const gone = new AbortController();
        res.on("close", () => gone.abort());
        const wrote = writing(pair.hash, side);
        await manager.runCommandStep(pair.hash, side, step.data, gone.signal).finally(wrote);
        send(res, 200, {});
      },
    },
  ];
}
