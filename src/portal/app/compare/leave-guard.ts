// While `active`,
// the page cancels its `beforeunload`, which makes the browser ask «leave this page?» before a reload or a closed tab —
// its own dialog, none of ours. What is kept in the page's memory (a typed remark, the text of a form, the steps of a
// recording, a recording waiting for its name) goes with the page; this is the question before it does.
import { useEffect } from "react";

export function useLeaveGuard(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older engines read the answer from here.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [active]);
}
