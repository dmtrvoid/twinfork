// What the screen of a review cannot prove of a run of changed lines
// (a pull request of an LLM agent was merged with `if (!isTouch || !isSafari()) return false` shown only as
// code). The preview is a desktop Chromium driven by a mouse: lines that depend on touch, on a phone, on another
// browser or on the on-screen keyboard do not run there as they would there; lines that run after a timer race
// with the person's clicks, and a race does not show by eye. Read from the lines' own text and the conditions they
// stand under (edit-place.ts) — what the code says, not what ran. A word the dictionary does not know is no reason:
// the run stays «no item shows», as before. A pure leaf.
import type { Beyond } from "../review/types.js";
import { TOP_LEVEL } from "../text/unshown-words.js";

/** Words of the environment a desktop Chromium is not, in the order they are said: the input, the device, the browser. */
const ENVIRONMENT: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /\b(?:is_?touch\w*|\w*Touch(?:Device|Screen|Points)\b|ontouch\w*|onTouch\w*|touch(?:start|end|move|cancel)\b|pointerType\s*[!=]==?\s*["'`]touch|pointer:\s*coarse|hover:\s*none)/i,
    "touch",
  ],
  [
    /\b(?:is_?(?:mobile|phone|tablet|handheld)\w*|[a-z]\w*Mobile\w*|mobile(?:Device|View|Layout))\b/,
    "a phone",
  ],
  [
    /\b(?:isKeyboard\w*|\w*KeyboardOpen\w*|virtualKeyboard|visualViewport)\b/,
    "the on-screen keyboard",
  ],
  [/\b(?:is_?i(?:os|phone|pad)\w*|iPhone|iPad|\biOS\b)/i, "iOS"],
  [/\b(?:is_?android\w*|Android)\b/i, "Android"],
  [/\b(?:is_?safari\w*|Safari)\b/i, "Safari"],
  [/\b(?:is_?firefox\w*|Firefox|Gecko)\b/i, "Firefox"],
  [/\b(?:Capacitor|isNative(?:Platform|App)?|cordova|ReactNative)\b/, "the native app"],
  // The portal draws each version in a frame; these work only in the window of a tab (the browser refuses them in a frame).
  [
    /\b(?:documentPictureInPicture|requestPictureInPicture|requestFullscreen|webkitRequestFullscreen)\b|\bwindow\.open\s*\(/,
    TOP_LEVEL,
  ],
];

/** After a delay: the lines run when a timer fires, not when the person acts. */
const TIMER =
  /\b(?:setTimeout|setInterval|requestAnimationFrame|requestIdleCallback|debounce\w*|throttle\w*)\s*[(<]/;

/**
 * Why the screen cannot prove `texts` (the run's changed lines and the conditions they stand under); `timer` — the
 * lines stand in a timer's callback (edit-place.ts `Where` «timer»). Null — nothing the dictionary knows.
 */
export function beyondOf(texts: readonly string[], timer = false): Beyond | null {
  const text = texts.join("\n");
  const on = ENVIRONMENT.filter(([re]) => re.test(text)).map(([, word]) => word);
  if (on.length) return { kind: "device", on };
  if (timer || TIMER.test(text)) return { kind: "timer" };
  return null;
}
