// A colour however a stylesheet or a class list writes it — `#abc`, `rgb(26 95 180)`, `hsl(…)`, `oklch(…)`, `navy`, Tailwind's
// `text-blue-800` or `var(--color-blue-800)` — as one `#rrggbb` (alpha left out), so a changed line can be held to the colour the
// browser computed for an element. The
// browser computes an sRGB colour as `rgb()` (the snapshot keeps `#rrggbb`) and an OKLCH one as it is (`oklch(0.424 0.199
// 265.638)`); both meet here. A leaf: the branch map and the look's words read it.
import { TAILWIND_PALETTE } from "./tailwind-palette.js";

type Rgb = [number, number, number];

const hex = ([r, g, b]: Rgb): string =>
  `#${[r, g, b]
    .map((c) =>
      Math.round(Math.min(1, Math.max(0, c)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** A number of a colour function: «50%» of `max`, else the number. */
const num = (v: string | undefined, max = 1): number =>
  v?.endsWith("%") ? (Number.parseFloat(v) / 100) * max : Number.parseFloat(v ?? "");

/** sRGB channels 0…1 of OKLCH (CSS Color 4: OKLab → linear sRGB → sRGB), clamped into the gamut. */
export function oklchRgb(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin: Rgb = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
  return lin.map((x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)) as Rgb;
}

function hslRgb(h: number, s: number, l: number): Rgb {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) as Rgb;
}

/** The arguments of a colour function, commas or spaces, the alpha after «/» or a fourth left out. */
const argsOf = (inside: string): string[] =>
  inside
    .split("/")[0]
    ?.split(/[\s,]+/)
    .filter(Boolean) ?? [];

/** One colour token as `#rrggbb`; null — not a colour this knows (a gradient, `currentColor`, `color-mix()`). */
export function colourHex(token: string): string | null {
  const t = token.trim().toLowerCase();
  const h = /^#([0-9a-f]{3,8})$/.exec(t)?.[1];
  if (h) {
    if (h.length === 3 || h.length === 4)
      return `#${[...h.slice(0, 3)].map((x) => x + x).join("")}`;
    return h.length === 6 || h.length === 8 ? `#${h.slice(0, 6)}` : null;
  }
  const f = /^(rgba?|hsla?|oklch)\(([^)]*)\)$/.exec(t);
  if (f) {
    const [x, y, z] = argsOf(f[2] ?? "");
    if (z === undefined) return null;
    if (f[1]?.startsWith("rgb"))
      return hex([num(x, 255), num(y, 255), num(z, 255)].map((c) => c / 255) as Rgb);
    if (f[1]?.startsWith("hsl")) return hex(hslRgb(num(x), num(y), num(z)));
    return hex(oklchRgb(num(x), num(y, 0.4), z === "none" ? 0 : num(z)));
  }
  return NAMED[t] ?? null;
}

/** Tailwind's palette colour of a name («blue-800»), as `#rrggbb`; null — not in it. */
export function tailwindHex(name: string): string | null {
  if (name === "black" || name === "white") return NAMED[name] ?? null;
  const v = TAILWIND_PALETTE[name];
  return v ? hex(oklchRgb(...v)) : null;
}

/** A Tailwind utility that paints a colour of its palette: `text-blue-800`, `hover:bg-red-500/50`, `border-x-slate-200`. */
const UTILITY =
  /(?<![\w-])(?:[\w-]+:)*(?:text|bg|border(?:-[xytrblse])?|fill|stroke|outline|ring|decoration|accent|caret|from|via|to|divide|placeholder)-([a-z]+-\d{2,3}|black|white)(?:\/\d+)?(?![\w-])/g;

const FUNCTION = /\b(?:rgba?|hsla?|oklch)\([^)]*\)/gi;
const HEX = /#[0-9a-f]{3,8}\b/gi;
const WORD = /(?<![\w-])[a-z]+(?![\w-])/gi;

/** Every colour a text writes, each as `#rrggbb`: codes, functions, names, Tailwind's classes and variables. */
export function coloursIn(text: string): Set<string> {
  const out = new Set<string>();
  const add = (h: string | null) => h && out.add(h);
  for (const m of text.matchAll(HEX)) add(colourHex(m[0]));
  for (const m of text.matchAll(FUNCTION)) add(colourHex(m[0]));
  for (const m of text.matchAll(UTILITY)) add(tailwindHex(m[1] ?? ""));
  for (const m of text.matchAll(/var\(\s*--color-([a-z]+-\d{2,3})\s*\)/g))
    add(tailwindHex(m[1] ?? ""));
  // A name stands alone: `tan` of `.tan-box` or `red` of `text-red-500` is no colour.
  for (const m of text.matchAll(WORD)) add(NAMED[m[0].toLowerCase()] ?? null);
  return out;
}

/** The colour names of CSS Color 4 (`transparent` and `currentColor` paint no colour of their own). */
export const NAMED: Readonly<Record<string, string>> = {
  aliceblue: "#f0f8ff",
  antiquewhite: "#faebd7",
  aqua: "#00ffff",
  aquamarine: "#7fffd4",
  azure: "#f0ffff",
  beige: "#f5f5dc",
  bisque: "#ffe4c4",
  black: "#000000",
  blanchedalmond: "#ffebcd",
  blue: "#0000ff",
  blueviolet: "#8a2be2",
  brown: "#a52a2a",
  burlywood: "#deb887",
  cadetblue: "#5f9ea0",
  chartreuse: "#7fff00",
  chocolate: "#d2691e",
  coral: "#ff7f50",
  cornflowerblue: "#6495ed",
  cornsilk: "#fff8dc",
  crimson: "#dc143c",
  cyan: "#00ffff",
  darkblue: "#00008b",
  darkcyan: "#008b8b",
  darkgoldenrod: "#b8860b",
  darkgray: "#a9a9a9",
  darkgreen: "#006400",
  darkgrey: "#a9a9a9",
  darkkhaki: "#bdb76b",
  darkmagenta: "#8b008b",
  darkolivegreen: "#556b2f",
  darkorange: "#ff8c00",
  darkorchid: "#9932cc",
  darkred: "#8b0000",
  darksalmon: "#e9967a",
  darkseagreen: "#8fbc8f",
  darkslateblue: "#483d8b",
  darkslategray: "#2f4f4f",
  darkslategrey: "#2f4f4f",
  darkturquoise: "#00ced1",
  darkviolet: "#9400d3",
  deeppink: "#ff1493",
  deepskyblue: "#00bfff",
  dimgray: "#696969",
  dimgrey: "#696969",
  dodgerblue: "#1e90ff",
  firebrick: "#b22222",
  floralwhite: "#fffaf0",
  forestgreen: "#228b22",
  fuchsia: "#ff00ff",
  gainsboro: "#dcdcdc",
  ghostwhite: "#f8f8ff",
  gold: "#ffd700",
  goldenrod: "#daa520",
  gray: "#808080",
  green: "#008000",
  greenyellow: "#adff2f",
  grey: "#808080",
  honeydew: "#f0fff0",
  hotpink: "#ff69b4",
  indianred: "#cd5c5c",
  indigo: "#4b0082",
  ivory: "#fffff0",
  khaki: "#f0e68c",
  lavender: "#e6e6fa",
  lavenderblush: "#fff0f5",
  lawngreen: "#7cfc00",
  lemonchiffon: "#fffacd",
  lightblue: "#add8e6",
  lightcoral: "#f08080",
  lightcyan: "#e0ffff",
  lightgoldenrodyellow: "#fafad2",
  lightgray: "#d3d3d3",
  lightgreen: "#90ee90",
  lightgrey: "#d3d3d3",
  lightpink: "#ffb6c1",
  lightsalmon: "#ffa07a",
  lightseagreen: "#20b2aa",
  lightskyblue: "#87cefa",
  lightslategray: "#778899",
  lightslategrey: "#778899",
  lightsteelblue: "#b0c4de",
  lightyellow: "#ffffe0",
  lime: "#00ff00",
  limegreen: "#32cd32",
  linen: "#faf0e6",
  magenta: "#ff00ff",
  maroon: "#800000",
  mediumaquamarine: "#66cdaa",
  mediumblue: "#0000cd",
  mediumorchid: "#ba55d3",
  mediumpurple: "#9370db",
  mediumseagreen: "#3cb371",
  mediumslateblue: "#7b68ee",
  mediumspringgreen: "#00fa9a",
  mediumturquoise: "#48d1cc",
  mediumvioletred: "#c71585",
  midnightblue: "#191970",
  mintcream: "#f5fffa",
  mistyrose: "#ffe4e1",
  moccasin: "#ffe4b5",
  navajowhite: "#ffdead",
  navy: "#000080",
  oldlace: "#fdf5e6",
  olive: "#808000",
  olivedrab: "#6b8e23",
  orange: "#ffa500",
  orangered: "#ff4500",
  orchid: "#da70d6",
  palegoldenrod: "#eee8aa",
  palegreen: "#98fb98",
  paleturquoise: "#afeeee",
  palevioletred: "#db7093",
  papayawhip: "#ffefd5",
  peachpuff: "#ffdab9",
  peru: "#cd853f",
  pink: "#ffc0cb",
  plum: "#dda0dd",
  powderblue: "#b0e0e6",
  purple: "#800080",
  rebeccapurple: "#663399",
  red: "#ff0000",
  rosybrown: "#bc8f8f",
  royalblue: "#4169e1",
  saddlebrown: "#8b4513",
  salmon: "#fa8072",
  sandybrown: "#f4a460",
  seagreen: "#2e8b57",
  seashell: "#fff5ee",
  sienna: "#a0522d",
  silver: "#c0c0c0",
  skyblue: "#87ceeb",
  slateblue: "#6a5acd",
  slategray: "#708090",
  slategrey: "#708090",
  snow: "#fffafa",
  springgreen: "#00ff7f",
  steelblue: "#4682b4",
  tan: "#d2b48c",
  teal: "#008080",
  thistle: "#d8bfd8",
  tomato: "#ff6347",
  turquoise: "#40e0d0",
  violet: "#ee82ee",
  wheat: "#f5deb3",
  white: "#ffffff",
  whitesmoke: "#f5f5f5",
  yellow: "#ffff00",
  yellowgreen: "#9acd32",
};
