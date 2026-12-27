// The one question a chat is asked about Twinfork, when no review goes on in it: the words for the agent. The card is
// the agent's own (its question tool); the person sees it in their language. A leaf: plain strings.

/**
 * `files` — what changed on a screen; `onMain` — the main branch, when the work stands on it; `again` — the review asked for
 * in this chat is over (merged or stopped), and this is work done since.
 */
export const offer = ({
  files,
  onMain,
  again,
}: {
  files: string[];
  onMain?: string;
  again?: boolean;
}): string =>
  [
    again
      ? "The review asked for in this chat is over, so Twinfork has started nothing for the work since. It could show this change, the app"
      : "Nobody asked for a review in this chat, so Twinfork has started nothing. It could show the person this change, the app",
    `before and after side by side: ${files.join(", ")}.`,
    "If what you changed in this chat cannot be seen on a screen of the app, ask nothing and stop.",
    "Else ask them once, now, with your question tool (AskUserQuestion), in their language, and add nothing to it:",
    again
      ? "“Open a review in Twinfork again?” — “Show”: both versions start and you give the link; “No”: not asked again about this work."
      : "“Show before and after in Twinfork?” — “Show”: both versions start and you give the link; “No”: this chat is not asked again.",
    ...(onMain
      ? [
          `“Show”: this work is on ${onMain}, and a review compares a branch with it — move it first: \`git switch -c <short-name-of-the-work>\`.`,
        ]
      : []),
    "“Show”: run `npx --no-install twinfork review --reasons-follow` and give the address it prints.",
    "“No”, another answer or none: start nothing, stop, and do not speak of Twinfork in this chat again unless they do.",
  ].join("\n");
