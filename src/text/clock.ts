// «0:48», «6:12» — a span of time as minutes and seconds, rounded to the second. A leaf, no imports: the portal and the words
// of the tests of base read it.
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** «12:49» of today, «18 Dec, 12:49» of another day: a moment on this machine's clock. */
export const moment = (at: number, now = Date.now()): string => {
  const d = new Date(at);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date(now).toDateString()) return time;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
};
