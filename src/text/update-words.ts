// The words of the update: the line a person sees, the paragraph an agent gets, what `twinfork update` says.

export const UPDATE = {
  /** The line of the CLI and the portal. */
  line: (installed: string, latest: string) =>
    `Twinfork ${latest} is available (this is ${installed}): npx twinfork update`,
  /** The portal's sidebar: the version, then the command. */
  portal: (latest: string) => `Update available: ${latest}`,
  portalCommand: "npx twinfork update",
  /** What a session start tells the agent: ask the person, never update by itself. */
  forAgent: (installed: string, latest: string) =>
    [
      `Twinfork update: ${installed} is installed, ${latest} is published.`,
      "Tell the person this in one sentence and ask whether to update now (it stops the running reviews; worktrees and data stay). Ask when they are between tasks: if a review round is under way, after it.",
      "If yes, run `npx --no-install twinfork update` and tell them what it printed. If no or later, run `npx --no-install twinfork update --skip` (this version is not offered again) and do not ask again. Never update without their answer.",
    ].join("\n"),
  upToDate: (v: string) => `Twinfork ${v} is up to date.`,
  offline: "Could not reach the npm registry to see the latest version; try again later.",
  nothingToSkip: "No newer version is waiting: nothing to skip.",
  skipped: (v: string) => `Version ${v} is not offered again; the next one will be.`,
  npx: (latest: string) =>
    `Twinfork runs through npx here, nothing is installed to update. Use \`npx twinfork@${latest}\`.`,
  source:
    "This Twinfork is run from a clone (npm link): update it there — git pull, npm ci, npm run build.",
  stopping: "Stopping the reviews of this repository before the new version replaces the old one…",
  installFailed: (code: number | null) =>
    `npm failed (exit ${code ?? "signal"}); Twinfork is as it was.`,
  wrongVersion: (got: string, want: string) =>
    `npm finished, but the package folder says ${got}, not ${want}: check the install by hand.`,
  done: (v: string) =>
    `Twinfork is now ${v}. Reviews start again with the new version when opened.`,
  plugin:
    "The Claude Code plugin calls this package, so its hooks run the new version at once. If the release notes mention the plugin, update it too: `claude plugin update twinfork`, then start the session anew.",
} as const;
