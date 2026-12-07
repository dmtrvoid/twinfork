// A review's status as the narrow window's own page, `/pair/<hash>` (the wide window shows the same body in the
// workspace's canvas, shell/ + compare/Unavailable.tsx `CanvasStatus`): the shell's tint, a top line with the way back
// to the list and the repository's name, then the body (PairStatusBody.tsx) — buttons in its head, the steps one
// under the other. The body has no page chrome of its own.
import { ArrowLeft } from "lucide-react";
import { useEffect } from "react";
import { STATUS_WORD } from "../../../text/shell-words.js";
import { Link } from "../router";
import { PairStatusBody } from "./PairStatusBody";
import { Column, Repo, TopBar } from "./parts";
import { usePairs } from "./store";

export function PairStatusPage({ hash }: { hash: string }) {
  const { pairs, meta } = usePairs();
  const pair = pairs.get(hash);
  useEffect(() => {
    document.title = pair ? `${pair.branch} · Twinfork` : "Twinfork";
  }, [pair]);
  return (
    <Column>
      <TopBar>
        <Link href="/" aria-label={STATUS_WORD.back} className="text-muted-foreground">
          <ArrowLeft className="size-4" />
        </Link>
        <Repo name={meta.repo} />
      </TopBar>
      <main className="mx-1.5 mb-1.5 flex min-h-0 flex-1 flex-col rounded-xl bg-pane shadow-edge">
        <PairStatusBody hash={hash} />
      </main>
    </Column>
  );
}
