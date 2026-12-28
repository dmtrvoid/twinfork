// The ways to the agent's changes, tried out of sight while the review is got ready (src/places/page/way-check.ts): the pages, as
// soon as both versions are up; each change of the telling, as soon as it is told; and the agent's own check, `twinfork replay
// --reasons`, which found no screen to play on until the person opened one. Nothing of it goes into the review.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { PlayItem } from "../../../compare/replay.js";
import { uncheckedLine } from "../../../compare/unseen-walk.js";
import { WayCheck } from "../../../places/page/way-check.js";
import { fnv } from "../../../reasons/key.js";
import type { ReasonsFile } from "../../../reasons/types.js";
import { type ChangeWays, ledTo, waysOf, withWays } from "../../../reasons/way.js";
import type { ResultLine } from "../../../scenarios/replay-types.js";
import {
  REPLAY_YIELD_MS,
  RETRY_VIEW_MS,
  WAIT_VIEW_MS,
  WAYS_CHECK_MS,
} from "../../../text/rules.js";
import type { Pair } from "../../../types.js";
import { keeper } from "../../keeper";
import { upAt } from "../pairs/format";
import type { Opening } from "./prepare";

/** The window a version has on the compare screen while no device is chosen, on a screen of an ordinary size. */
const SIZE = { width: 1280, height: 800 };

/** The pages to try the ways in; null — there are none: the review opens on no web app, or the keeper would not say. */
async function pagesOf(hash: string, wanted: () => boolean): Promise<WayCheck | null> {
  // The versions' own proxies come up with their view; the search ports stand beside them.
  let seen = await keeper.view(hash);
  // No web app has answered yet, and one may still: its first page compiles longer than the keeper's look at it lasts.
  const till = Date.now() + WAIT_VIEW_MS;
  while (seen.state === "ready" && !seen.view.apps.length && seen.view.waiting.length) {
    if (Date.now() > till) return null;
    await new Promise((r) => setTimeout(r, RETRY_VIEW_MS));
    if (!wanted()) return null;
    seen = await keeper.view(hash);
  }
  if (seen.state !== "ready") return null;
  const { apps, login } = seen.view;
  // Open for a guest, on data without the user, the versions are not as the ways are walked; signed in again, they start anew.
  if (login?.guest) return null;
  const ports = await keeper.places.ports(hash);
  const app = ports.apps.find((a) => a.service === apps[0]?.service);
  if (!app) return null;
  const signs = login?.on && login.path ? { path: login.path } : null;
  // What the sign-in writes — a session of the test user's — is not the person's, or no play would put the data back by itself
  // (src/backend/data-ledger.ts): the time of it is said to be nobody's. Until it, whoever wrote.
  const heard =
    !!signs &&
    (await keeper.dataWas(hash, "own", true).then(
      () => true,
      () => false,
    ));
  if (!wanted()) return null;
  const check = new WayCheck({ document, pair: hash, app, login: signs, size: SIZE });
  if (heard) void check.signed.then(() => keeper.dataWas(hash, "unseen", true)).catch(() => {});
  return check;
}

/** The ways of `items`, each told by the end of the wait. */
function tryAll(
  pages: Promise<WayCheck | null>,
  items: readonly PlayItem[],
  anew: boolean,
): Promise<ResultLine[]> {
  const late = new Promise<"late">((r) => setTimeout(r, WAYS_CHECK_MS, "late"));
  return Promise.all(
    items.map(async (item) => {
      const line = await Promise.race([pages.then((check) => check?.check(item, anew)), late]);
      return line === "late" ? uncheckedLine(item, "over") : (line ?? uncheckedLine(item, "down"));
    }),
  );
}

/** The window is on screen. */
const useSeen = (): boolean =>
  useSyncExternalStore(
    (changed) => {
      document.addEventListener("visibilitychange", changed);
      return () => document.removeEventListener("visibilitychange", changed);
    },
    () => !document.hidden,
  );

type Tried = Opening & { of: string };

/** `file` — the agent's telling of the commits the pair is on; null — there is none (yet). `drawn` — the panel is on screen. */
export function useWays(
  pair: Pair,
  file: ReasonsFile | null,
  drawn: boolean,
): Opening | "asked" | null {
  const { hash, status } = pair;
  const up = status === "ready";
  /** The versions as they were started: of another commit, or started anew, nothing told of a way holds. */
  const run = `${upAt(pair)}@${pair.sides.base.sha}..${pair.sides.branch.sha}`;
  // The telling is read anew on any word of the keeper; what is told is the same till the ways are.
  const told = useMemo(
    () => (file ? JSON.stringify(waysOf({ ...file, reasons: withWays(file.reasons) })) : null),
    [file],
  );
  const of = up && told !== null ? `${run} ${fnv(told)}` : null;
  /** Not one step to any of them: there is nothing to try. */
  const none = useMemo(() => {
    const ways = told === null ? [] : (JSON.parse(told) as ChangeWays[]);
    return ways.some((w) => w.items.length) ? null : ways.flatMap((w) => ledTo(w, []));
  }, [told]);

  const [pages, setPages] = useState<{ run: string; check: Promise<WayCheck | null> } | null>(null);
  useEffect(() => {
    if (!up) return;
    let alive = true;
    const check = pagesOf(hash, () => alive).catch(() => null);
    setPages({ run, check });
    return () => {
      alive = false;
      setPages(null);
      void check.then((c) => c?.close());
    };
  }, [hash, up, run]);
  // Nothing is tried in a window that is not on screen: its pages would not be drawn (`WayCheck`).
  const seen = useSeen();
  const ready = up && seen && pages?.run === run ? pages.check : null;

  // The agent's own check waits for a screen a few seconds and no more. The compare screen comes first, where one is open: it does
  // what a way only asks for here — sends a form, answers the app — and says more.
  useEffect(() => {
    if (!ready) return;
    let later: ReturnType<typeof setTimeout> | undefined;
    const take = async () => {
      // With no pages to try them in the run is left to a screen that has them.
      if (!(await ready)) return;
      const { pending } = await keeper.replay.pending(hash);
      // The scenario files are the compare screen's to play: they are looked at there, with the list.
      if (!pending?.ways) return;
      const { accepted, items } = await keeper.replay.ack(hash, pending.id);
      if (!accepted || !items) return;
      await keeper.replay.result(hash, pending.id, { results: await tryAll(ready, items, true) });
    };
    const look = () => {
      clearTimeout(later);
      later = setTimeout(() => void take().catch(() => {}), REPLAY_YIELD_MS);
    };
    look();
    const unsubscribe = keeper.events.subscribe({
      replay: (e) => e.hash === hash && look(),
      open: look,
    });
    return () => {
      clearTimeout(later);
      unsubscribe();
    };
  }, [hash, ready]);

  const [tried, setTried] = useState<Tried | null>(null);
  /** What is being tried now: the word that it was not checked, for a person who goes on without waiting. */
  const trying = useRef<(() => void) | null>(null);
  // Before the effect that tries them: this one's end is the window's own, not a new telling's or a hidden window's. The next
  // window does not begin it over and hold the person again.
  useEffect(() => () => trying.current?.(), []);
  useEffect(() => {
    if (of === null || told === null || none || !ready) return;
    let alive = true;
    const ways = JSON.parse(told) as ChangeWays[];
    const say = (lines: readonly ResultLine[]) => {
      const led = ways.flatMap((w) => ledTo(w, lines));
      void keeper.ways.say(hash, { of, led }).catch(() => {});
      return led;
    };
    const go = async () => {
      // Another window tried them: of the same versions and the same ways the answer is the same.
      const { tried: before } = await keeper.ways.tried(hash).catch(() => ({ tried: null }));
      if (!alive) return;
      if (before?.of === of) return setTried({ of, led: before.led });
      const since = Date.now();
      setTried({ of, since });
      trying.current = () => void say([]);
      const items = ways.flatMap((w) => w.items);
      let had = false;
      void ready.then((check) => {
        had = !!check;
      });
      const lines = await tryAll(ready, items, false);
      if (!alive) return;
      trying.current = null;
      // With no pages to try them in nothing was tried: the next window may have them.
      const led = had ? say(lines) : ways.flatMap((w) => ledTo(w, []));
      setTried({ of, since, led, till: Date.now() });
    };
    void go();
    return () => {
      alive = false;
      trying.current = null;
    };
  }, [hash, of, told, none, ready]);
  if (of === null) return null;
  if (none) return { led: none };
  return tried?.of === of ? tried : drawn ? null : "asked";
}
