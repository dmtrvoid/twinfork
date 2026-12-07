// «0:48», «6:12» — a span of time as minutes and seconds, rounded to the second. A leaf, no imports: the portal and the words
// of the tests of base read it.
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
