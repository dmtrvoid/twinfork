// A tiny router on the history API: four routes, no dependency.
import { type ComponentProps, useSyncExternalStore } from "react";

export type Route =
  | { name: "list" }
  | { name: "status"; hash: string }
  | { name: "compare"; hash: string }
  /** The agent's built-in window: one branch, narrow, no way to other branches. */
  | { name: "review"; branch: string };

export function parseRoute(pathname: string): Route {
  const r = pathname.match(/^\/review\/(.+?)\/?$/);
  if (r?.[1]) return { name: "review", branch: decodeURIComponent(r[1]) };
  const m = pathname.match(/^\/pair\/([^/]+)(\/compare)?\/?$/);
  if (!m?.[1]) return { name: "list" };
  return m[2] ? { name: "compare", hash: m[1] } : { name: "status", hash: m[1] };
}

const subs = new Set<() => void>();
const notify = () => {
  for (const fn of subs) fn();
};
window.addEventListener("popstate", notify);

function subscribe(fn: () => void) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export const currentPath = () => location.pathname;

/** Pathname plus search, so a page keeps its `?fixture=` when the route re-renders. */
export function useLocation(): { pathname: string; search: string } {
  const pathname = useSyncExternalStore(subscribe, () => location.pathname);
  const search = useSyncExternalStore(subscribe, () => location.search);
  return { pathname, search };
}

/**
 * The pair's login mode lives in the address: `?login=off` — the versions open anonymous,
 * without it — signed in with the test user. The compare screen follows the address.
 */
export const loginOnIn = (search: string) => new URLSearchParams(search).get("login") !== "off";

/** `path` (with any query) carrying the login mode. */
export function withLogin(path: string, on: boolean): string {
  const url = new URL(path, "http://x");
  if (on) url.searchParams.delete("login");
  else url.searchParams.set("login", "off");
  return url.pathname + url.search;
}

/** Switch the login mode of the current address, without a new history entry. */
export function setLoginInAddress(on: boolean) {
  history.replaceState(history.state, "", withLogin(location.pathname + location.search, on));
  notify();
}

export function navigate(path: string) {
  history.pushState(null, "", path);
  notify();
  window.scrollTo(0, 0);
}

/** Move to `path` in place of the current history entry. */
export function replace(path: string) {
  history.replaceState(history.state, "", path);
  notify();
}

/** An anchor that navigates without a reload; modified clicks keep the browser's behaviour. */
export function Link({ href, onClick, ...props }: ComponentProps<"a"> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
        if (props.target === "_blank") return;
        e.preventDefault();
        navigate(href);
      }}
      {...props}
    />
  );
}
