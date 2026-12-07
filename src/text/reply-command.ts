// The command the agent answers a review item with, as every text that tells it so spells it (`feedback.md`,
// `tasks.md`, the item's «Commands» line, the usage of `twinfork reply`, the block in AGENTS.md): one place.
// `--no-install`: the plugin's hooks and the agent find a global install or an `npm link`, never fetch one.
// A leaf: a plain string.

/** `<REPLY_COMMAND> <id> taken|done|answer [text]` — the id is quoted for the shell where it is a real one. */
export const REPLY_COMMAND = "npx --no-install twinfork reply";
