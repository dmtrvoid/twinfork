// A form's named controls shadow its properties («id.trim is not a function» under Twinfork), every one of
// them — `<input name="id">` makes `form.id` that input, `name="tagName"` its tag, `name="action"` its address
// (`[LegacyOverrideBuiltIns]` of HTMLFormElement; `document` too, for `<img name>`, `<form name>`). What the agent reads of
// an element of the page it reads through the prototype here, never through the element: the page's markup cannot change
// what Twinfork sees of it, nor throw inside it.

const getter = <T>(proto: object, key: string): ((this: unknown) => T) => {
  const d = Object.getOwnPropertyDescriptor(proto, key);
  if (!d?.get) throw new Error(`no getter ${key}`);
  return d.get as (this: unknown) => T;
};

/** The prototypes' getters and methods, taken once on first use: a module that imports this one may load outside a page. */
let taken: ReturnType<typeof take> | undefined;
function take() {
  const E = Element.prototype;
  return {
    tag: getter<string>(E, "tagName"),
    id: getter<string>(E, "id"),
    classes: getter<DOMTokenList>(E, "classList"),
    kids: getter<HTMLCollection>(E, "children"),
    parent: getter<Element | null>(Node.prototype, "parentElement"),
    query: E.querySelector,
    contains: Node.prototype.contains,
    shadow: getter<ShadowRoot | null>(E, "shadowRoot"),
    nodes: getter<NodeListOf<ChildNode>>(Node.prototype, "childNodes"),
    text: getter<string | null>(Node.prototype, "textContent"),
    inner: getter<string>(HTMLElement.prototype, "innerText"),
    title: getter<string>(Document.prototype, "title"),
    action: getter<string>(HTMLFormElement.prototype, "action"),
    method: getter<string>(HTMLFormElement.prototype, "method"),
    getAttribute: E.getAttribute,
    hasAttribute: E.hasAttribute,
    rect: E.getBoundingClientRect,
    requestSubmit: HTMLFormElement.prototype.requestSubmit,
    rootNode: Node.prototype.getRootNode,
    attrNames: E.getAttributeNames,
    checkVisibility: (E as Element & { checkVisibility?: (o?: object) => boolean }).checkVisibility,
  };
}
const own = () => {
  taken ??= take();
  return taken;
};

/** Upper-case for HTML elements, as the browser reports it; SVG's are lower-case. */
export const tagOf = (el: Element): string => own().tag.call(el);
export const idOf = (el: Element): string => own().id.call(el);
export const attr = (el: Element, name: string): string | null => own().getAttribute.call(el, name);
export const hasAttr = (el: Element, name: string): boolean => own().hasAttribute.call(el, name);
export const rectOf = (el: Element): DOMRect => own().rect.call(el);
export const classesOf = (el: Element): DOMTokenList => own().classes.call(el);
export const kidsOf = (el: Element): HTMLCollection => own().kids.call(el);
export const parentOf = (el: Element): Element | null => own().parent.call(el);
export const queryIn = (el: Element, selector: string): Element | null =>
  own().query.call(el, selector);
export const holds = (el: Element, other: Node): boolean => own().contains.call(el, other);
export const shadowOf = (el: Element): ShadowRoot | null => own().shadow.call(el);
export const nodesOf = (el: Node): NodeListOf<ChildNode> => own().nodes.call(el);
export const textOf = (n: Node): string | null => own().text.call(n);
/** The rendered text of an HTML element; `textContent` for another kind (an SVG one). */
export const innerTextOf = (el: Element): string =>
  el instanceof HTMLElement ? own().inner.call(el) : (own().text.call(el) ?? "");
export const documentTitle = (): string => own().title.call(document);
/** The form's address and method as the browser submits it, whatever its controls are named. */
export const formAction = (f: HTMLFormElement): string => own().action.call(f);
export const formMethod = (f: HTMLFormElement): string => own().method.call(f);
/** `form.requestSubmit(by)`, whatever the form's controls are named. */
export const submitForm = (f: HTMLFormElement, by?: HTMLElement): void =>
  own().requestSubmit.call(f, by);
export const rootOf = (n: Node): Node => own().rootNode.call(n);
export const attrNamesOf = (el: Element): string[] => own().attrNames.call(el);
/** `el.checkVisibility(options)`, or undefined where the browser has none. */
export const checkVisibilityOf = (el: Element, options?: object): boolean | undefined => {
  const check = own().checkVisibility;
  return check ? check.call(el, options) : undefined;
};
