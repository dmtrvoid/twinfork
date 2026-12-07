// The range ports are handed out of on the person's machine (src/ports.ts), a leaf: the config's check of a shifted
// port (`{{web.port+N}}`, src/config/template.ts) reads it too — the shifted port must land outside it, past every
// port another version may hold.
export const PORT_RANGE = { from: 41000, to: 48999 } as const;
