// The fence of the person's real Google Sheets: an app that keeps its data there has no server the pair could copy, so what
// a review does — in both versions — would land in the real table. In a page of a version a write to a spreadsheet does not
// go out; neither does any call of an Apps Script, whose GET may write as well. Reading a table goes on.
//
// It runs in the page before the app's code: the agent puts it up, and in a page whose own scripts run before the agent a
// small script of its own does (sheets-fence-early.ts); the second one finds the first. A held request goes to the version's
// own proxy instead (`SHEETS_HELD_PATH`), which refuses it as Google would: the page takes its own way of a failed save.
//
// Not held: a request from a Worker or from an empty frame the page makes itself, an <iframe> or a script written in the
// page's HTML, a file changed through the Drive API, and what the app's server sends (src/detect/sheets-server.ts). The page
// runs the branch's code: this keeps an app from writing by its usual ways, it is no wall against code that wants past it.

import { SHEETS_HELD_PATH, type SheetsHeld } from "../text/sheets-fence.js";

export interface SheetsFence {
  /** Hears of each held request; those held before anybody listened are told at once. */
  listen(heard: (what: SheetsHeld) => void): void;
}

/** Puts the fence up in a page, or gives the one that stands there. */
export function installSheetsFence(w: Window & typeof globalThis = window): SheetsFence {
  const KEY = "__twinforkSheets";
  const there = (w as unknown as Record<string, SheetsFence | undefined>)[KEY];
  if (there) return there;

  const early: SheetsHeld[] = [];
  let heard: ((what: SheetsHeld) => void) | null = null;
  const tell = (what: SheetsHeld) => {
    if (heard) heard(what);
    else if (early.length < 100) early.push(what);
  };
  const fence: SheetsFence = {
    listen(to) {
      heard = to;
      for (const what of early.splice(0)) to(what);
    },
  };
  Object.defineProperty(w, KEY, { value: fence });

  const holds = (method: string, address: unknown): SheetsHeld | null => {
    let url: URL;
    try {
      url = new URL(String(address), w.document.baseURI);
    } catch {
      return null;
    }
    const { hostname: host, pathname: path } = url;
    if (host === "script.googleusercontent.com") return "script";
    if (host === "script.google.com") return path.startsWith("/macros/") ? "script" : null;
    if (host === "docs.google.com" && /^\/forms\/.*\/formResponse$/.test(path)) return "form";
    // The hidden frame gapi sends its requests through: what goes by it is not seen, so it is not opened.
    if (host === "content-sheets.googleapis.com" && path === "/static/proxy.html") return "table";
    const reads = /^(?:GET|HEAD|OPTIONS)$/i.test(method);
    if (reads) return null;
    if (host === "docs.google.com") return path.startsWith("/spreadsheets/") ? "table" : null;
    if (host === "sheets.googleapis.com" || host === "content-sheets.googleapis.com")
      // Two reads of the API are asked by POST.
      return /:(?:batchGet|get)ByDataFilter$/.test(path) ? null : "table";
    if (/^(?:www|content)\.googleapis\.com$/.test(host))
      return path.startsWith("/batch/sheets/") ? "table" : null;
    return null;
  };

  // gapi asks through that frame unless told to ask as any page does. The app's own settings stay.
  let settings: unknown = (w as unknown as Record<string, unknown>).___gcfg;
  Object.defineProperty(w, "___gcfg", {
    configurable: true,
    enumerable: true,
    get: () => {
      const own = (settings && typeof settings === "object" ? settings : {}) as {
        client?: object;
      };
      own.client = { ...own.client, cors: true };
      settings = own;
      return own;
    },
    set: (v: unknown) => {
      settings = v;
    },
  });

  const fetchOf = w.fetch;
  w.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const asked = input instanceof w.Request ? input : null;
    const what = holds(init?.method ?? asked?.method ?? "GET", asked ? asked.url : input);
    if (!what) return fetchOf.call(this as Window, input, init);
    tell(what);
    return fetchOf.call(w, SHEETS_HELD_PATH);
  };

  const xhr = w.XMLHttpRequest.prototype;
  const { open, send } = xhr;
  const stopped = new WeakMap<XMLHttpRequest, SheetsHeld>();
  xhr.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    const what = holds(String(args[0]), args[1]);
    if (what) {
      stopped.set(this, what);
      args.splice(0, 2, "GET", SHEETS_HELD_PATH);
    } else stopped.delete(this);
    return (open as (...a: unknown[]) => void).apply(this, args);
  } as typeof xhr.open;
  xhr.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const what = stopped.get(this);
    if (!what) return send.call(this, body);
    tell(what);
    return send.call(this);
  };

  const beacon = w.navigator.sendBeacon;
  if (beacon)
    w.navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      const what = holds("POST", url);
      if (!what) return beacon.call(w.navigator, url, data);
      tell(what);
      return false;
    };

  const openOf = w.open;
  w.open = (url?: string | URL, ...rest: Array<string | undefined>) => {
    const what = url === undefined ? null : holds("GET", url);
    if (!what) return openOf.call(w, url, ...rest);
    tell(what);
    return null;
  };

  // A script, a picture or a frame the page makes: how a call is made without `fetch` (JSONP, a pixel).
  for (const name of ["HTMLScriptElement", "HTMLImageElement", "HTMLIFrameElement"] as const) {
    const proto = w[name].prototype as HTMLElement;
    const src = Object.getOwnPropertyDescriptor(proto, "src");
    const set = src?.set;
    if (!src || !set) continue;
    const past = (value: unknown) => {
      const what = holds("GET", value);
      if (what) tell(what);
      return what ? SHEETS_HELD_PATH : value;
    };
    Object.defineProperty(proto, "src", {
      ...src,
      set(this: HTMLElement, value: unknown) {
        set.call(this, past(value));
      },
    });
    const setAttribute = proto.setAttribute;
    // On these three alone: every other element keeps the browser's own.
    proto.setAttribute = function (this: HTMLElement, attribute: string, value: string) {
      const v = String(attribute).toLowerCase() === "src" ? past(value) : value;
      setAttribute.call(this, attribute, v as string);
    };
  }

  /**
   * A form that posts there goes to `SHEETS_HELD_PATH` for the time of its sending: the answer has no content, so the page stays. By its
   * attributes: a field called «action» hides `form.action`.
   */
  const holdForm = (form: HTMLFormElement, by: HTMLElement | null): SheetsHeld | null => {
    const holder = by?.hasAttribute("formaction") ? by : form;
    const attribute = holder === form ? "action" : "formaction";
    const action = holder.getAttribute(attribute);
    const method = by?.getAttribute("formmethod") ?? form.getAttribute("method") ?? "GET";
    const what = action === null ? null : holds(method, action);
    if (!what || action === null) return null;
    const target = form.getAttribute("target");
    holder.setAttribute(attribute, SHEETS_HELD_PATH);
    form.removeAttribute("target");
    w.setTimeout(() => {
      holder.setAttribute(attribute, action);
      if (target !== null) form.setAttribute("target", target);
    });
    return what;
  };
  w.addEventListener(
    "submit",
    (e) => {
      const form = e.target;
      if (!(form instanceof w.HTMLFormElement)) return;
      const what = holdForm(form, e.submitter);
      // A form its page takes over is not sent: what the page asks for instead is heard there.
      if (what) w.setTimeout(() => e.defaultPrevented || tell(what));
    },
    true,
  );
  const submit = w.HTMLFormElement.prototype.submit;
  w.HTMLFormElement.prototype.submit = function (this: HTMLFormElement) {
    const what = holdForm(this, null);
    if (what) tell(what);
    submit.call(this);
  };

  w.addEventListener(
    "click",
    (e) => {
      const link = e.composedPath().find((x) => x instanceof w.HTMLAnchorElement);
      const what = link ? holds("GET", (link as HTMLAnchorElement).href) : null;
      if (!what) return;
      e.preventDefault();
      tell(what);
    },
    true,
  );
  // `location = …` is no function to stand in front of; the browser tells of it where it has the Navigation API.
  const nav = (w as unknown as { navigation?: EventTarget }).navigation;
  nav?.addEventListener("navigate", (e) => {
    const to = (e as Event & { destination?: { url: string } }).destination?.url;
    const what = to ? holds("GET", to) : null;
    if (!what || !e.cancelable) return;
    e.preventDefault();
    tell(what);
  });
  return fence;
}
