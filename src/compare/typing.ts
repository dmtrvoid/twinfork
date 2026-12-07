// «Is this key typed into something»: the one rule behind the portal's hotkeys, its record key and
// the keys the agent forwards from the site. A leaf: no imports, so the portal
// and the agent bundle it alike.
//
// `path` is the event's `composedPath()`, not `target`: the target of a key typed into a field in an
// open shadow root is retargeted to the shadow host, which is no field. `roles`: the portal also
// counts the open popups of its own components (a listbox, a menu, a dialog) as typing — a key in
// them belongs to them; the agent reads nothing of the site's roles (a site's own listbox must not
// take J / K from the person).

const FIELD = /^(INPUT|TEXTAREA|SELECT)$/;
const POPUP = '[role="listbox"], [role="menu"], [role="dialog"]';

/** What of a DOM element the rule reads (this folder is compiled without the DOM types). */
type ElementShape = {
  tagName?: string;
  isContentEditable?: boolean;
  matches?: (selector: string) => boolean;
};

export function isTypingTarget(path: readonly unknown[], { roles }: { roles: boolean }): boolean {
  const first = path[0] as ElementShape | undefined;
  if (typeof first?.tagName !== "string") return false;
  if (first.isContentEditable || FIELD.test(first.tagName)) return true;
  return roles && path.some((n) => (n as ElementShape).matches?.(POPUP) === true);
}
