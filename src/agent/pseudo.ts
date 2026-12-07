// Forcing :hover, :focus, :focus-visible, :focus-within and :active from script. CSS cannot do
// it, so every rule that uses one of these gets a companion rule where the pseudo-class is
// replaced by a service class (`.__tf-hover`, ...); the agent then toggles the classes on the
// element the ghost cursor is over. The page's own rules are never edited and its DOM is touched
// only by toggling those classes.
//
// The work happens at runtime on the CSSOM, because dev servers put CSS where a proxy cannot
// see it: Vite inserts <style> tags from JS and swaps their text on HMR, CSS-in-JS libraries
// call insertRule, web components adopt constructed sheets. So after install we rewrite what
// exists, then follow every way styles can arrive: <style>/<link> nodes (MutationObserver,
// including text changes of an existing <style>), insertRule/replaceSync/replace (patched on
// the prototypes), and shadow roots (attachShadow is wrapped, the mode is not touched).
//
// Parts adapted from storybook-addon-pseudo-states 10.6.1 (src/preview/rewriteStyleSheet.ts, as
// shipped in dist/_browser-chunks/chunk-FEVSGCYS.js): the state pattern with its alternative
// order, the list of vendor pseudo-elements where a class cannot replace a state
// (EXCLUDED_PSEUDO_ELEMENT_PATTERNS), `isEscaped`, `splitSelectors`, rewriting a rule by
// rebuilding its text from `cssText`, and the walk over rules and nested rule containers that
// marks processed rules. Different here: service classes and the companion are added next to the
// original instead of replacing it, no ancestor-class variant, no Storybook channel or
// decorators, processed marks in a WeakSet, live observers and patches, `set`, `dispose`.
//
// storybook-addon-pseudo-states is MIT licensed, the license is that of the Storybook
// repository (https://github.com/storybookjs/storybook):
//
// The MIT License (MIT)
//
// Copyright (c) 2024 Storybook
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NON-INFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.
import { flatChain } from "./dom.js";

export const PSEUDO_CLASS_PREFIX = "__tf-";

export interface PseudoStates {
  /**
   * Moves the service classes. `hover` and `active`: the element and all its ancestors, like the
   * real states. `focus`: the element gets focus, focus-visible and focus-within, its ancestors
   * focus-within. `null` clears a state, a missing key leaves it as it was.
   */
  set(state: { hover?: Element | null; focus?: Element | null; active?: Element | null }): void;
  /** Removes the added rules and classes, stops observing, restores the patched methods. */
  dispose(): void;
}

// Longer names first: `:focus` must not eat the start of `:focus-visible`.
const STATE_RE = /:(hover|active|focus-visible|focus-within|focus)(?![\w-])/g;
// Cheap gate on rule text before any parsing; also covers focus-visible and focus-within.
const STATE_TEST = /:(?:hover|active|focus)/;
// After these a class cannot stand in for a state: the selector would be invalid.
const EXCLUDED_RE = /(?:::-(?:webkit|moz|ms)-[a-z-]+|::part\([^)]+\))\S*/g;

const cls = (state: string) => `${PSEUDO_CLASS_PREFIX}${state}`;

function isEscaped(selector: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && selector[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}

/** Splits a selector list on top-level commas (not inside parentheses or brackets). */
function splitSelectors(selectors: string): string[] {
  const result: string[] = [];
  let parentheses = 0;
  let brackets = 0;
  let current = "";
  for (const char of selectors) {
    if (char === "(") parentheses++;
    else if (char === ")") parentheses--;
    else if (char === "[") brackets++;
    else if (char === "]") brackets--;
    else if (char === "," && !parentheses && !brackets) {
      result.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  result.push(current.trim());
  return result;
}

/** The selector with every replaceable state turned into its service class, else null. */
function withServiceClasses(selector: string): string | null {
  const excluded = [...selector.matchAll(EXCLUDED_RE)].map(
    (m) => [m.index, m.index + m[0].length] as const,
  );
  let out = "";
  let cursor = 0;
  let found = false;
  for (const m of selector.matchAll(STATE_RE)) {
    const at = m.index;
    if (isEscaped(selector, at) || excluded.some(([from, to]) => at >= from && at < to)) continue;
    out += `${selector.slice(cursor, at)}.${cls(m[1] as string)}`;
    cursor = at + m[0].length;
    found = true;
  }
  return found ? out + selector.slice(cursor) : null;
}

/** Text of the companion rule, or null when the rule has nothing to rewrite. */
function companionText(rule: CSSStyleRule): string | null {
  const { selectorText, cssText } = rule;
  if (!STATE_TEST.test(selectorText) || !cssText.startsWith(selectorText)) return null;
  const rewritten: string[] = [];
  for (const selector of splitSelectors(selectorText)) {
    if (selector.includes(`.${PSEUDO_CLASS_PREFIX}`)) continue;
    const next = withServiceClasses(selector);
    if (next) rewritten.push(next);
  }
  // The declarations (and any nested rules) are the original's own text after the selector.
  return rewritten.length ? rewritten.join(", ") + cssText.slice(selectorText.length) : null;
}

type RuleContainer = CSSStyleSheet | (CSSRule & { cssRules: CSSRuleList; insertRule: unknown });

const hasChildren = (
  rule: CSSRule,
): rule is CSSRule & { cssRules: CSSRuleList; insertRule: never } =>
  "cssRules" in rule && "insertRule" in rule;

let installed: PseudoStates | null = null;

/** Starts rewriting styles and following new ones. A second call returns the running instance. */
export function installPseudoStates(): PseudoStates {
  if (installed) return installed;

  let active = true;
  let busy = false; // our own insertRule/deleteRule calls must not come back through the patches
  const done = new WeakSet<CSSRule>();
  const companions: Array<WeakRef<CSSRule>> = [];
  const roots = new Set<Document | ShadowRoot>();
  const abort = new AbortController();

  // ---- rewriting ----

  function insertCompanion(container: RuleContainer, at: number, text: string): number {
    try {
      busy = true;
      (container as CSSStyleSheet).insertRule(text, at);
    } catch {
      return 0; // a selector the browser refuses: leave the rule as it is
    } finally {
      busy = false;
    }
    const rule = container.cssRules[at];
    if (!rule) return 0;
    companions.push(new WeakRef(rule));
    done.add(rule);
    // The clone carries the nested rules of the original; they pair with the clone's selector.
    if (hasChildren(rule)) processContainer(rule);
    return 1;
  }

  /** Handles the rule at `index`; returns how many companions it inserted right after it. */
  function processRule(container: RuleContainer, index: number): number {
    const rule = container.cssRules[index];
    if (!rule || done.has(rule)) return 0;
    done.add(rule);
    let inserted = 0;
    if (rule instanceof CSSStyleRule) {
      const text = companionText(rule);
      if (text) inserted = insertCompanion(container, index + 1, text);
    }
    if (rule instanceof CSSImportRule) {
      if (rule.styleSheet) processSheet(rule.styleSheet);
    } else if (hasChildren(rule)) {
      processContainer(rule);
    }
    return inserted;
  }

  function processContainer(container: RuleContainer) {
    let rules: CSSRuleList;
    try {
      rules = container.cssRules;
    } catch {
      return; // cross-origin sheet: the rules are not ours to read
    }
    for (let i = 0; i < rules.length; i++) i += processRule(container, i);
  }

  function processSheet(sheet: CSSStyleSheet | null | undefined) {
    if (sheet) processContainer(sheet);
  }

  const guard = (fn: () => void) => {
    try {
      fn();
    } catch {
      // never break the page because of a style we could not pair
    }
  };

  // ---- following new styles ----

  const watched = new WeakSet<Element>();

  function watchLink(link: Element) {
    if (!(link instanceof HTMLLinkElement) || !link.relList.contains("stylesheet")) return;
    // `load` fires again when the href changes, so one listener per link is enough
    if (!watched.has(link)) {
      watched.add(link);
      link.addEventListener("load", () => guard(() => processSheet(link.sheet)), {
        signal: abort.signal,
      });
    }
    if (link.sheet) guard(() => processSheet(link.sheet));
  }

  function collect(el: Element, styles: Set<Element>) {
    const tag = el.localName;
    if (tag === "style") styles.add(el);
    else if (tag === "link") watchLink(el);
    else if (el.childElementCount > 0) {
      for (const inner of el.querySelectorAll("style, link")) collect(inner, styles);
    }
  }

  const observer = new MutationObserver((records) => {
    const styles = new Set<Element>();
    for (const record of records) {
      if (record.type === "characterData") {
        const parent = record.target.parentElement;
        if (parent?.localName === "style") styles.add(parent);
        continue;
      }
      if (record.target instanceof Element && record.target.localName === "style") {
        styles.add(record.target); // its text node was replaced: this is how Vite HMR updates CSS
      }
      for (const node of record.addedNodes) {
        if (node instanceof Element) collect(node, styles);
      }
    }
    for (const style of styles) {
      if (style.isConnected) guard(() => processSheet((style as HTMLStyleElement).sheet));
    }
  });

  function observeRoot(root: Document | ShadowRoot) {
    if (roots.has(root)) return;
    roots.add(root);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    scanRoot(root);
  }

  function scanRoot(root: Document | ShadowRoot) {
    for (const sheet of Array.from(root.styleSheets)) guard(() => processSheet(sheet));
    for (const sheet of root.adoptedStyleSheets) guard(() => processSheet(sheet));
    for (const link of root.querySelectorAll("link")) watchLink(link);
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) observeRoot(el.shadowRoot);
    }
  }

  // ---- patches: styles that arrive without a DOM mutation ----

  type Patch = { target: object; name: string; original: unknown; wrapper: unknown };
  const patches: Patch[] = [];

  function patch(target: object, name: string, make: (original: never) => unknown) {
    if (!Object.hasOwn(target, name)) return; // inherited: the owner is patched instead
    const original = (target as Record<string, unknown>)[name];
    if (typeof original !== "function") return;
    const wrapper = make(original as never);
    (target as Record<string, unknown>)[name] = wrapper;
    patches.push({ target, name, original, wrapper });
  }

  const inserting = (original: (...a: unknown[]) => unknown) =>
    function (this: RuleContainer, ...args: unknown[]) {
      const at = original.apply(this, args) as number;
      if (active && !busy && STATE_TEST.test(String(args[0]))) {
        guard(() => processRule(this, at));
      }
      return at;
    };

  patch(CSSStyleSheet.prototype, "insertRule", inserting as never);
  patch(CSSGroupingRule.prototype, "insertRule", inserting as never);
  patch(CSSStyleRule.prototype, "insertRule", inserting as never);

  patch(
    CSSStyleSheet.prototype,
    "replaceSync",
    ((original: (...a: unknown[]) => unknown) =>
      function (this: CSSStyleSheet, ...args: unknown[]) {
        const result = original.apply(this, args);
        if (active && STATE_TEST.test(String(args[0]))) guard(() => processContainer(this));
        return result;
      }) as never,
  );
  patch(
    CSSStyleSheet.prototype,
    "replace",
    ((original: (...a: unknown[]) => Promise<CSSStyleSheet>) =>
      function (this: CSSStyleSheet, ...args: unknown[]) {
        const promise = original.apply(this, args);
        if (!STATE_TEST.test(String(args[0]))) return promise;
        // Rewritten before the caller's own continuation runs, so no frame sees raw rules.
        return promise.then((sheet) => {
          if (active) guard(() => processContainer(sheet));
          return sheet;
        });
      }) as never,
  );
  patch(
    Element.prototype,
    "attachShadow",
    ((original: (init: ShadowRootInit) => ShadowRoot) =>
      function (this: Element, init: ShadowRootInit) {
        const root = original.call(this, init);
        if (active) {
          guard(() => observeRoot(root));
          // adoptedStyleSheets are assigned after attachShadow, before the frame is painted
          requestAnimationFrame(() => active && guard(() => scanRoot(root)));
        }
        return root;
      }) as never,
  );

  // ---- forcing states ----

  const held = {
    hover: new Set<Element>(),
    active: new Set<Element>(),
    focus: new Set<Element>(),
    focusVisible: new Set<Element>(),
    focusWithin: new Set<Element>(),
  };
  const last: { hover?: Element | null; focus?: Element | null; active?: Element | null } = {};

  function sync(className: string, target: Set<Element>, next: Element[]) {
    const wanted = new Set(next);
    for (const el of target) {
      if (!wanted.has(el)) {
        el.classList.remove(className);
        target.delete(el);
      }
    }
    for (const el of wanted) {
      if (!target.has(el)) {
        el.classList.add(className);
        target.add(el);
      }
    }
  }

  const instance: PseudoStates = {
    set(state) {
      if (!active) return;
      if (state.hover !== undefined && state.hover !== last.hover) {
        last.hover = state.hover;
        sync(cls("hover"), held.hover, state.hover ? flatChain(state.hover) : []);
      }
      if (state.active !== undefined && state.active !== last.active) {
        last.active = state.active;
        sync(cls("active"), held.active, state.active ? flatChain(state.active) : []);
      }
      if (state.focus !== undefined && state.focus !== last.focus) {
        last.focus = state.focus;
        const el = state.focus;
        sync(cls("focus"), held.focus, el ? [el] : []);
        sync(cls("focus-visible"), held.focusVisible, el ? [el] : []);
        sync(cls("focus-within"), held.focusWithin, el ? flatChain(el) : []);
      }
    },

    dispose() {
      if (!active) return;
      instance.set({ hover: null, focus: null, active: null });
      active = false;
      observer.disconnect();
      abort.abort();
      for (const { target, name, original, wrapper } of patches) {
        // someone wrapped it after us: leave theirs, ours already passes through
        if ((target as Record<string, unknown>)[name] === wrapper) {
          (target as Record<string, unknown>)[name] = original;
        }
      }
      busy = true;
      try {
        for (const ref of companions) {
          const rule = ref.deref();
          const parent = rule?.parentRule ?? rule?.parentStyleSheet;
          if (!rule || !parent) continue;
          const index = Array.prototype.indexOf.call((parent as CSSStyleSheet).cssRules, rule);
          if (index >= 0) guard(() => (parent as CSSStyleSheet).deleteRule(index));
        }
      } finally {
        busy = false;
      }
      companions.length = 0;
      roots.clear();
      installed = null;
    },
  };

  installed = instance;
  observeRoot(document);
  return instance;
}
