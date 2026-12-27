// What an app does besides its requests and its storage, kept in a page nobody sees: a word down a socket, a question to the
// person, a form sent, another document asked for. Said by `stop` where the person would have been asked, or sent away.
import type { Withheld } from "../compare/protocol.js";

export type Stopped = Extract<Withheld, "writes" | "asks" | "leaves">;

/** The navigation as the browser tells it before it goes; the parts read here. */
interface Leaving extends Event {
  destination: { url: string; sameDocument: boolean };
  hashChange: boolean;
  formData: FormData | null;
  downloadRequest: string | null;
}

/**
 * `follows` — whether the page may go on to this page of the app, as the person's would: a link, a form that only asks (GET), an
 * address the app sets. Never a form that is posted, a download, another site. Without it the page is one document for good.
 */
export function keepToItself(
  stop: (why: Stopped) => void,
  follows: (to: URL) => boolean = () => false,
) {
  // What goes down a socket is not told a question from a word to keep: none of it goes. The dev server's own line is not the app's.
  const { send } = WebSocket.prototype;
  WebSocket.prototype.send = function (data) {
    if (/hmr|hot/i.test(`${this.protocol} ${this.url}`)) return send.call(this, data);
    stop("writes");
  };
  const goesOn = (url: string) => {
    const to = new URL(url, location.href);
    return to.origin === location.origin && follows(to);
  };
  // `location.href = …`, `location.reload()`: the page would be gone, and another asked for — a «sign out» among them.
  const { navigation } = window as { navigation?: EventTarget };
  navigation?.addEventListener("navigate", (e) => {
    const to = e as Leaving;
    if (to.destination.sameDocument || to.hashChange) return;
    if (!to.formData && to.downloadRequest === null && goesOn(to.destination.url)) return;
    if (e.cancelable) e.preventDefault();
    stop("leaves");
  });
  window.alert = () => {};
  window.confirm = () => {
    stop("asks");
    return false;
  };
  window.prompt = () => {
    stop("asks");
    return null;
  };
  window.open = () => {
    stop("leaves");
    return null;
  };
  const asksOnly = (form: HTMLFormElement, by?: HTMLElement | null) =>
    (by?.getAttribute("formmethod") || form.getAttribute("method") || "get").toLowerCase() ===
      "get" &&
    goesOn(by?.getAttribute("formaction") || form.getAttribute("action") || location.href);
  const { submit } = HTMLFormElement.prototype;
  HTMLFormElement.prototype.submit = function () {
    if (asksOnly(this)) return submit.call(this);
    stop("writes");
  };
  // After the app's own handlers: a form it takes on itself is its own business, and its requests are watched.
  addEventListener("submit", (e) => {
    if (e.defaultPrevented || asksOnly(e.target as HTMLFormElement, e.submitter)) return;
    e.preventDefault();
    stop("writes");
  });
  addEventListener("click", (e) => {
    const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (e.defaultPrevented || !(link instanceof HTMLAnchorElement)) return;
    const to = new URL(link.href, location.href);
    if (to.origin === location.origin && to.pathname === location.pathname && to.hash) return;
    // Not an address: the link's own handler did what it does.
    if (to.protocol === "javascript:") return;
    if (!otherWindow(link) && goesOn(link.href)) return;
    e.preventDefault();
    stop("leaves");
  });
}

/** The link opens beside this page, or is a file to keep. */
const otherWindow = (link: HTMLAnchorElement) =>
  link.hasAttribute("download") || !["", "_self"].includes(link.target);
