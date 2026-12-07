// The agent's own styles in its shadow roots. A site's Content-Security-Policy
// without 'unsafe-inline' for styles refuses a <style> element and a `style` attribute; it does not cover a constructed
// style sheet adopted by a shadow root, nor the CSSOM (`el.style.left = …`) — checked in Chromium under `style-src 'self'`,
// `'none'`, a nonce and `default-src 'none'`. So the agent styles itself with those two only and leaves the site's policy
// as it is (rule 1). Nothing here builds markup from a string either: Trusted Types refuse `innerHTML`.

/** Give the shadow root these rules, beside the ones it has. */
export function adoptStyles(root: ShadowRoot, css: string) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}
