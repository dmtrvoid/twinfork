// «↩ Chat»: back to the chat of the agent that works
// on the branch, to give it the next task — work in small steps in one session. The keeper opens the chat in the agent's
// app (src/portal/chat.ts); the button is there only while a session of the branch has one (a desktop session — not a
// terminal, not a branch with no agent).
import { CornerDownLeft } from "lucide-react";
import { type ComponentProps, useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { DECISION } from "../../../../text/review-words.js";
import { useCompare } from "../model";

/**
 * One answer per page: the head (in either layout) and the end card read the same, one question at a time, asked again
 * on window focus (the person comes back from the chat) and on a new commit of the pair (its Stop hook just spoke).
 */
const chat = {
  has: false,
  asking: false,
  ask: null as null | (() => Promise<boolean>),
  heard: new Set<() => void>(),
};

function refresh() {
  if (!chat.ask || chat.asking) return;
  chat.asking = true;
  chat
    .ask()
    .catch(() => false)
    .then((has) => {
      chat.asking = false;
      chat.has = has;
      for (const l of chat.heard) l();
    });
}

function subscribe(onChange: () => void) {
  chat.heard.add(onChange);
  if (chat.heard.size === 1) window.addEventListener("focus", refresh);
  return () => {
    chat.heard.delete(onChange);
    if (chat.heard.size === 0) window.removeEventListener("focus", refresh);
  };
}

/** Open the branch's agent chat, or null while there is none; a failed open asks again (the session may have ended). */
function useChat(): (() => void) | null {
  const { state, actions } = useCompare();
  const has = useSyncExternalStore(subscribe, () => chat.has);
  const tip = state.pair?.sides?.branch?.sha;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new tip is when the agent's session spoke last
  useEffect(() => {
    chat.ask = actions.hasChat;
    refresh();
  }, [actions, tip]);
  return has ? () => void actions.openChat().catch(refresh) : null;
}

/** «↩ Chat»: the head's small one by default; the end card passes its label and size. Nothing without a chat. */
export function ChatButton({
  label = DECISION.chat,
  ...p
}: { label?: string } & Omit<ComponentProps<typeof Button>, "onClick" | "children">) {
  const open = useChat();
  if (!open) return null;
  return (
    <Button
      variant="soft"
      size="22"
      data-testid="chat"
      title={DECISION.chatHint}
      onClick={open}
      {...p}
    >
      <CornerDownLeft />
      {label}
    </Button>
  );
}
