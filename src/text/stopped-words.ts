// The card of a review whose comments an agent took and left: it stopped, with no commit and no answer
// (portal/app/compare/review/StoppedCard.tsx).

export const STOPPED = {
  title: (agent: string) => `${agent} stopped without an answer`,
  /** `answered` of the `sent` comments; `start` — Twinfork can continue its session. */
  text: ({ sent, answered }: { sent: number; answered: number }, start: boolean): string => {
    const left =
      answered > 0
        ? `It answered ${answered} of ${sent} comments and left no commit.`
        : `It took your ${sent > 1 ? "comments" : "comment"} and left no commit and no answer.`;
    return `${left} ${start ? "Start it again, or answer it in its chat." : "Answer it in its chat."}`;
  },
  start: "Start agent",
} as const;
