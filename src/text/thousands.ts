// A leaf without imports (e2e loads it under plain Node, which does not resolve `.js` to `.ts`): how the band «Data» writes
// a long whole number.

/** «392424» → «392 424»: a long whole number with its thousands apart, as the band writes a field of cents. */
export const groupThousands = (v: string): string =>
  /^-?\d{5,}$/.test(v) ? v.replace(/\B(?=(\d{3})+(?!\d))/g, " ") : v;
