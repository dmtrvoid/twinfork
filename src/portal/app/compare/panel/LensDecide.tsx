// The buttons over the site that decide the open change of a branch told as reasons (or the part of it they stand at): under the
// lens, and — with the panel folded — on the card at the change's place (ChangeCard.tsx). Under the lens the change's name stands
// before them: the lens's own head names the element. With the panel folded there is no card in the panel: the head names the change
// itself (Lens.tsx), and that card's «Show the way» and «Code» stand here too. Any other branch — the list's item in the lens.
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CHANGE_WORDS } from "../../../../text/change-words.js";
import { PAUSED_ACCEPT_HINT } from "../../../../text/unavailable-words.js";
import { decides } from "../fresh-press";
import { useCanAccept, useCanDecide, useCompare } from "../model";
import { ItemActions, usePointed } from "../review/ItemActions";
import { CardButton } from "./CardButton";
import { CommentBox } from "./CommentBox";
import { CodeButton, WayButton } from "./ReasonCard";
import { type SiteDecision, siteHandsNow, useReasonsOn, useSiteDecision } from "./reason-mode";

/** The decision's own row: «✓ Accept» and «✎ Comment», or, accepted, «Undo accept». `at` — where it stands now, for one that moves. */
export function DecideButtons({ of, at }: { of: SiteDecision; at?: string }) {
  const can = useCanDecide();
  const paused = !useCanAccept();
  const pointed = { accept: usePointed("accept", of.id), remark: usePointed("remark", of.id) };
  const { part } = of;
  // A button that moved under the pointer takes no press meant for what was there (fresh-press.ts).
  const what = [of.name, part?.name, at].filter(Boolean).join(" · ");
  const comment = (variant: "pri" | "soft") =>
    can && (
      <CardButton
        of="remark"
        variant={variant}
        data-lens-comment
        pointed={pointed.remark}
        onClick={() => siteHandsNow()?.write(!of.writing)}
      >
        ✎ Comment
      </CardButton>
    );
  // A part gone into from the card's list: the card has «Accept all», what is said here is said of this one.
  return (
    <>
      {part?.listed && comment("pri")}
      {of.accepted ? (
        <>
          <span className="mr-0.5 text-ui font-medium text-emerald-400">✓ Accepted</span>
          {!part && can && (
            <Button
              size="22"
              variant="soft"
              data-lens-undo
              onClick={() => siteHandsNow()?.undo()}
              {...decides(`undo ${what}`)}
            >
              Undo accept
            </Button>
          )}
        </>
      ) : can ? (
        <CardButton
          of="accept"
          // Of a change nobody saw it is no main button, and says so: as in the card.
          variant={of.unseen ? "ghost" : part?.listed ? "soft" : "pri"}
          data-lens-accept
          pointed={pointed.accept}
          disabled={paused}
          title={paused ? PAUSED_ACCEPT_HINT : undefined}
          onClick={() => siteHandsNow()?.accept()}
          {...decides(`accept ${what}`)}
        >
          {part
            ? `✓ Accept ${part.listed ? "this" : "this part"}`
            : CHANGE_WORDS[of.unseen ? "acceptUnseen" : "accept"](of.parts)}
        </CardButton>
      ) : null}
      {!part?.listed && comment("soft")}
    </>
  );
}

/** What the review refused of the change: under its buttons. */
export const Refused = ({ error }: { error: string | null }) =>
  error && (
    <div role="alert" className="mt-1 text-meta text-danger">
      {error}
    </div>
  );

export function LensDecide({ id, className }: { id: string; className?: string }) {
  const told = useReasonsOn();
  const folded = !useCompare().state.panelOpen;
  const of = useSiteDecision();
  const can = useCanDecide();
  if (!told) return <ItemActions id={id} className={className} />;
  if (!of) return null;
  const { part } = of;
  return (
    <div data-lens-decide className={cn("pt-1 pb-1.5", className)}>
      {of.writing && can && (
        <CommentBox
          key={part ? `${of.name} · ${part.name}` : of.name}
          label={`Comment on «${part?.name ?? of.name}»`}
          about={of.about}
          onWhole={() => siteHandsNow()?.whole()}
          draft={siteHandsNow()?.draft}
          onSend={(said) => siteHandsNow()?.comment(said) ?? Promise.resolve(false)}
          onDone={() => siteHandsNow()?.write(false)}
        />
      )}
      {!folded && <Refused error={of.error} />}
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.25">
        {!(folded && of.atPlace) && (
          <span className="mr-1.5 min-w-0 truncate text-meta text-muted-foreground">
            <b className="mr-1 text-foreground">{of.n}</b> {of.name}
            {part && ` · part ${part.at + 1} of ${of.parts} · ${part.name}`}
          </span>
        )}
        {!of.here && !folded ? (
          <span className="text-meta text-muted-foreground">Decide in the panel →</span>
        ) : (
          <DecideButtons of={of} />
        )}
        {folded && of.way && <WayButton onClick={() => siteHandsNow()?.show()} />}
        {folded && <CodeButton pressed={false} onClick={() => siteHandsNow()?.code()} />}
      </div>
      {folded && <Refused error={of.error} />}
    </div>
  );
}
