// The critical test item the question «Accept a critical test item?» is open for: the screen's
// own store, a leaf — the keys, the accept button and the question (`CriticalQuestion.tsx`) all meet here.
import { useSyncExternalStore } from "react";
import { createStore } from "../../store";

const asked = createStore<{ uid: string | null }>({ uid: null });

/** The question for a critical test item opens (A, or the button), or closes (null); nothing is accepted by it. */
export const askCritical = (uid: string | null) => asked.set({ uid });

/** The uid the question is open for; null — it is not open. */
export const useAskedCritical = (): string | null =>
  useSyncExternalStore(asked.subscribe, () => asked.get().uid);
