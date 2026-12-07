// «Accept critical…»: a critical
// test item is accepted only by answering a question of its own. The button is not the card's main one and A only opens the
// question — from the card, the folded bar or the site's frame; a batch (the section's «Accept N», a group's A) never takes a
// critical item (the keeper refuses it, review/say.ts). The item asked about is the screen's own, not the session's.
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { BASE_TESTS_WORDS as W } from "../../../../text/basetests-words.js";
import { useCompare } from "../model";
import { ActionError, useSay } from "../review/ItemActions";
import { askCritical, useAskedCritical } from "./critical-ask";

export function CriticalQuestion() {
  const { state } = useCompare();
  const uid = useAskedCritical();
  const { say, busy, error, accepts, held } = useSay();
  const entry = uid ? state.entries.find((e) => e.uid === uid && e.kind === "test") : undefined;
  const confirm = async () => {
    if (!uid) return;
    // the same accept as any: it goes on to the next item nobody has looked at
    if (await say(uid, { type: "accept" }, true)) askCritical(null);
  };
  return (
    <AlertDialog open={!!entry} onOpenChange={(on) => !on && askCritical(null)}>
      <AlertDialogContent data-testid="critical-question">
        <AlertDialogHeader className="place-items-start text-left">
          <AlertDialogTitle>{W.ask.title}</AlertDialogTitle>
          <AlertDialogDescription>
            {entry && <span className="block font-medium text-foreground">{entry.label}</span>}
            {W.ask.text}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ActionError error={error} />
        <AlertDialogFooter>
          <AlertDialogCancel variant="soft" size="24">
            {W.ask.cancel}
          </AlertDialogCancel>
          <Button
            size="24"
            disabled={busy || !accepts}
            title={held}
            data-testid="critical-accept"
            onClick={() => void confirm()}
          >
            {W.ask.confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
