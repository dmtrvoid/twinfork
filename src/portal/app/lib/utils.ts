import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * The portal's own names on Tailwind's scales (index.css): the type sizes (`--text-*`), the radii
 * Tailwind has no name for (`--radius-*`; sm, md, lg, xl it knows) and the shadows (`--shadow-*`). tailwind-merge
 * knows Tailwind's default scale only, so `text-ui` beside `text-muted-foreground` would read as two colours and
 * the size would be dropped. lib/utils.test.ts reads index.css and fails on a name that is there and not here.
 */
export const SCALE = {
  text: ["caption", "meta", "ui", "item", "title"],
  radius: ["dialog"],
  shadow: ["edge", "lift", "pick", "kerb", "vkerb", "chosen", "tip"],
  leading: ["chip"],
} as const satisfies Record<string, readonly string[]>;

/**
 * The utilities index.css defines by `@utility` (the lines the scale's integer steps skip, the property list's key
 * column), under the Tailwind group each belongs to: `ring-version` is a ring's width, not a ring colour beside
 * `ring-side-base` — left untaught, twMerge reads it as a colour and drops it when the colour follows.
 */
export const OWN_UTILITIES = {
  "ring-w": ["ring-version"],
  "border-w": ["border-mark", "border-pill", "border-spin"],
  "grid-cols": ["grid-cols-key", "grid-cols-key-narrow"],
} as const satisfies Record<string, readonly string[]>;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "ring-w": [{ ring: ["version"] }],
      "border-w": [{ border: ["mark", "pill", "spin"] }],
      "grid-cols": [{ "grid-cols": ["key", "key-narrow"] }],
    },
    theme: {
      text: [...SCALE.text],
      radius: [...SCALE.radius],
      shadow: [...SCALE.shadow],
      leading: [...SCALE.leading],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
