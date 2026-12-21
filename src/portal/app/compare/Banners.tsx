// What the canvas says over the site when a page cannot be compared element by element, or the versions do not
// answer: notes without a box, one line of the title, the quiet line under it, the buttons (components/work `Note`). The site stays visible under them.

import { Loader2, Lock, UserRound } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Note } from "@/components/work";
import { cn } from "@/lib/utils";
import { NOT_ALONE } from "../../../compare/alone.js";
import { SILENT_MS, silentReason, type Unavailable } from "../../../compare/answering.js";
import { DIVERGED } from "../../../text/diverged-words.js";
import { plural } from "../../../text/labels.js";
import {
  notDrawnLine,
  notDrawnTail,
  notDrawnTitle,
  notDrawnYet,
} from "../../../text/not-drawn-words.js";
import { DECISION, LOAD_ERROR, NOT_LOGGED_IN } from "../../../text/review-words.js";
import {
  DISCARDED_BODY,
  downBody,
  downTitle,
  errorCode,
  failedBody,
  failedTitle,
  type Piece,
  REMOVED_BODY,
  REMOVED_TITLE,
  RESTART_TAIL,
  restartSide,
  restartTitle,
  SIGN_IN,
  type SilentWhy,
  STOPPED_TITLE,
  silentBody,
  silentTitle,
  stoppedBody,
  UNAVAILABLE_BUTTON,
} from "../../../text/unavailable-words.js";
import { CUT } from "../../../text/uncompared-words.js";
import { SIDES, type Side } from "../../../types.js";
import { keeper } from "../../keeper";
import { SIDE_NAMES, STEP_NAMES } from "../pairs/format";
import { Link, navigate, setLoginInAddress } from "../router";
import { ItemTile } from "./ItemTile";
import { SIDE_BG } from "./kinds";
import { type CompareState, type LoadPart, useCompare } from "./model";
import { guestsOf, listSays } from "./screenSays";

/** A name from the page or the code inside a sentence of a note. */
const Code = ({ children }: { children: ReactNode }) => (
  <code className="font-mono text-caption">{children}</code>
);

/** The quiet buttons of a note (the soft button of 22). */
const NoteButton = (props: Omit<ComponentProps<typeof Button>, "variant" | "size">) => (
  <Button variant="soft" size="22" {...props} />
);

/** What did not load, as a sentence each. */
const NOT_LOADED: Record<LoadPart, string> = {
  review: "Review failed to load",
  branchmap: "Branch map failed to load",
  schema: "DB schema failed to load",
};

export function Banners() {
  const { state } = useCompare();
  // The review is gone — what the other banners say of its versions is moot.
  if (state.removed) return <RemovedBanner discarded={state.discarded} />;
  return (
    <>
      <DivergedBanner />
      <UnavailableBanner />
      <LoadFailed />
      <ReviewLoadError />
      <PageBanner />
      <PartialBanner />
      <LoginHintBanner />
      <GuestBanner />
      <SignInBanner />
    </>
  );
}

/**
 * The versions diverged: a mirrored click did
 * something in one version only, or the page opened with another choice made — the two show different states, what
 * differs since is held back. The way out: the person's next click in the idle version, not repeated; after a click,
 * both versions anew as well.
 */
function DivergedBanner() {
  const { state, actions } = useCompare();
  const diverged = state.diverged;
  // A parting that is a field's check — its item says it, no line over the site.
  if (!diverged || diverged.check) return null;
  // A dead end is a card on the frame that did not follow (DivergedFrame); the line stays for «Different start» only,
  // and while the person points the frame says it.
  if (diverged.cause !== "start" || diverged.aligning) return null;
  const acted = SIDE_NAMES[diverged.acted];
  const idle = SIDE_NAMES[diverged.idle];
  const start = diverged.cause === "start";
  // A click on what only one version has: expected to part them, not an alarm.
  const missing = diverged.missing === true;
  const chosen = diverged.inputs.map((x) => DIVERGED.input(x.label, x.base, x.branch)).join("; ");
  const title = diverged.aligning
    ? DIVERGED.aligningTitle(idle)
    : start
      ? DIVERGED.startTitle
      : missing
        ? DIVERGED.newTitle(diverged.step, acted)
        : DIVERGED.title(diverged.step);
  const text = diverged.aligning
    ? DIVERGED.aligningBody(idle, acted)
    : start
      ? DIVERGED.startBody(chosen, diverged.hidden)
      : DIVERGED.body(acted, idle, diverged.hidden, missing, diverged.unrepeated);
  return (
    <div
      data-diverged={diverged.aligning ? "aligning" : diverged.cause}
      data-testid="diverged-banner"
    >
      <Note
        className={
          start ? "bg-kind-reworked-soft" : missing ? "bg-kind-added-soft" : "bg-kind-changed-soft"
        }
        icon={
          start ? (
            <ItemTile kind="reworked" glyph="◇" />
          ) : missing ? (
            <ItemTile kind="added" />
          ) : (
            <ItemTile kind="changed" glyph="!" />
          )
        }
        title={title}
        text={text}
        actions={
          <>
            {diverged.aligning ? (
              <NoteButton onClick={() => actions.alignDiverged(false)}>
                {DIVERGED.cancel}
              </NoteButton>
            ) : (
              <NoteButton onClick={() => actions.alignDiverged(true)}>
                {start ? DIVERGED.sameStart(idle) : DIVERGED.align(idle)}
              </NoteButton>
            )}
            {/* What was found since is the step's tree — its card in the list. */}
            {diverged.item && (
              <NoteButton onClick={() => diverged.item && actions.select(diverged.item)}>
                {DIVERGED.toStep}
              </NoteButton>
            )}
            {/* Both anew open the page as it opens: the same other start again. */}
            {!start && (
              <NoteButton onClick={() => actions.reloadFrames()}>{DIVERGED.reload}</NoteButton>
            )}
          </>
        }
      />
    </div>
  );
}

/** The keeper removed the review while its screen was open; the frames are let go. */
function RemovedBanner({ discarded }: { discarded: boolean }) {
  return (
    <div data-removed>
      <Note
        title={discarded ? DECISION.discarded : REMOVED_TITLE}
        text={discarded ? DISCARDED_BODY : REMOVED_BODY}
      />
    </div>
  );
}

/**
 * The config says `login: null` and both versions
 * stand on a sign-in page — the review was started without a terminal and took the default. Said over the site; «Show how»
 * opens the example of the config's key. Nothing is asked here: the password is a line of the person's file.
 */
function SignInBanner() {
  const { state } = useCompare();
  const [open, setOpen] = useState(false);
  const { view, signIn, status, paused } = state;
  if (status !== "ready" || !signIn || !view || view.login || paused.length) return null;
  const path = state.path.split(/[?#]/)[0] || "/";
  return (
    <div data-sign-in data-testid="sign-in-banner">
      <Note
        tone="error"
        title={SIGN_IN.title}
        text={
          <>
            <Said pieces={[...SIGN_IN.body]} />
            {open && (
              <pre
                data-sign-in-example
                className="mt-1.5 overflow-x-auto rounded-md bg-sunk px-2 py-1.5 font-mono text-caption whitespace-pre text-foreground"
              >
                {SIGN_IN.example(path)}
              </pre>
            )}
          </>
        }
        actions={
          <NoteButton onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? SIGN_IN.hide : SIGN_IN.show}
          </NoteButton>
        }
      />
    </div>
  );
}

/**
 * Logged in, the branch's page is not shown — the app
 * gives the test user a placeholder there or takes them elsewhere (branchmap/login-hint.ts). Not
 * «no changes»: the page is to be seen in the «Logged out» mode, one click away.
 */
function LoginHintBanner() {
  const { state } = useCompare();
  const { hint } = listSays(state);
  if (!hint) return null;
  const page = <Code>{hint.page}</Code>;
  return (
    <div data-login-hint={hint.why} data-page={hint.page} data-testid={`login-hint:${hint.why}`}>
      <Note
        icon={<UserRound aria-hidden className="size-3.25" strokeWidth={1.8} />}
        title={<>You are logged in, and {page} is a public page</>}
        text={
          <>
            {hint.why === "redirect" ? (
              <>
                The app takes a logged-in user from {page} to <Code>{hint.to}</Code>
              </>
            ) : (
              "The app shows a logged-in user a placeholder there"
            )}
            , so the branch's changes are not visible. Switch to “Logged out”.
          </>
        }
        actions={
          <NoteButton onClick={() => setLoginInAddress(false)}>Switch to “Logged out”</NoteButton>
        }
      />
    </div>
  );
}

/** The auto login did not get through and the person went on to a page open to guests: who sees it is said on every one. */
function GuestBanner() {
  const { state, actions } = useCompare();
  const { status, view, login, paused } = state;
  const sides = guestsOf(state);
  if (status !== "ready" || !view?.login?.on || !sides.length || paused.length) return null;
  const trying = login.base === "trying" || login.branch === "trying";
  return (
    <div data-guest={sides.join(" ")} data-testid="guest-banner">
      <Note
        icon={<Lock aria-hidden className="size-3.25" strokeWidth={1.8} />}
        title={NOT_LOGGED_IN.title}
        text={NOT_LOGGED_IN.body(sides)}
        actions={
          <NoteButton disabled={trying} onClick={() => actions.retryLogin()}>
            {trying && <Loader2 className="animate-spin" />}
            {NOT_LOGGED_IN.retry}
          </NoteButton>
        }
      />
    </div>
  );
}

/**
 * The list is there, but it is not the whole page — a version's snapshot was cut at the
 * node limit, or a long list was paired in order (too long to align exactly).
 */
function PartialBanner() {
  const { state } = useCompare();
  const { diff, status } = state;
  const cut = diff.truncated;
  if (status !== "ready" || diff.state === "loading" || (!cut && !diff.approx)) return null;
  return (
    <div data-partial={[cut ? "truncated" : "", diff.approx ? "approx" : ""].join(" ").trim()}>
      <Note
        title={cut ? CUT.title(cut) : "Matched approximately"}
        text={
          <>
            {cut && (
              <p>
                {CUT.bodyLead} <Kbd variant="quiet">`</Kbd>.
              </p>
            )}
            {diff.approx && (
              <p className={cn(cut && "mt-1")}>
                {cut ? "Matched approximately: " : ""}the list has more elements than Twinfork
                aligns exactly, so they are paired by order. “Moved” and “changed” there may be off.
              </p>
            )}
          </>
        }
      />
    </div>
  );
}

/** The keeper did not give the screen its review, map or schema. */
function LoadFailed() {
  const { state, actions } = useCompare();
  if (state.status !== "ready" || !state.failed.length) return null;
  return (
    <div data-load-failed={state.failed.join(" ")}>
      <Note
        tone="error"
        title={state.failed.map((p) => NOT_LOADED[p]).join(". ")}
        text="The Twinfork daemon did not respond — the list and items may be incomplete."
        actions={<NoteButton onClick={() => actions.reload()}>Retry</NoteButton>}
      />
    </div>
  );
}

/**
 * The keeper reached the review but could not read the one it had saved — it started from
 * the branch's file. Said until the keeper is restarted; nothing to retry, so no button.
 */
function ReviewLoadError() {
  const { state } = useCompare();
  const why = state.review?.loadError;
  if (state.status !== "ready" || !why) return null;
  return (
    <div data-review-load-error>
      <Note
        tone="error"
        title={LOAD_ERROR.title}
        text={
          <>
            <p className="font-mono text-caption break-words">{why}</p>
            <p className="mt-1">{LOAD_ERROR.tail}</p>
          </>
        }
      />
    </div>
  );
}

/** What stands in for the list on a page that cannot be compared element by element. */
function PageBanner() {
  const { state, actions } = useCompare();
  const { diff, login, status } = state;
  const { stopped } = listSays(state);
  // On pause the list waits for both versions, not for a snapshot — the banner above says why.
  if (stopped === "paused") return null;
  if (status === "loading" || (status === "ready" && diff.state === "loading")) {
    return (
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-meta text-muted-foreground">
        <Loader2 className="size-3.25 animate-spin" />
        Capturing pages…
        {diff.notDrawn && <span data-not-drawn-yet>{notDrawnYet(diff.notDrawn)}</span>}
      </div>
    );
  }
  if (status !== "ready") return null;
  // held — a version has not caught up, so a page state read off snapshots that did
  // not meet (new, rewritten) is not told either; the row «Comparing…» over the items says it waits.
  const settled = stopped === null;

  if (settled && diff.state === "new-page") {
    return (
      <Note
        icon={<ItemTile kind="added" />}
        title="New page"
        text="base has no such page (404). Nothing to compare with — review the branch page as a whole."
        actions={<NoteButton onClick={() => actions.setTop("base")}>Show base</NoteButton>}
      />
    );
  }

  // What the branch shows past something it added is framed on the page: base is not there to compare with.
  if (settled && diff.state === "rewritten" && !state.showAll && state.alone === NOT_ALONE) {
    const n = diff.counts.changed + diff.counts.added + diff.counts.removed;
    return (
      <Note
        icon={<ItemTile kind="reworked" />}
        title="Page rewritten"
        text={
          <>
            {Math.round(diff.matchRate * 100)}% of elements matched (threshold 30%) — an element
            list would be noise. Switch with <Kbd variant="quiet">`</Kbd> and compare by eye.
          </>
        }
        actions={
          <NoteButton onClick={() => actions.setShowAll(true)}>
            Show {n} {plural(n, "item", "items")} anyway
          </NoteButton>
        }
      />
    );
  }

  // A version did not draw the page: what stands there instead, in the dev server's or the page's words. No «Reload
  // both»: a reload does not mend a build error, and the reviewer cannot fix the branch (pressing it
  // has no effect) — the dev server redraws by itself once it compiles.
  if (diff.state === "not-drawn" && diff.notDrawn) {
    const d = diff.notDrawn;
    return (
      <div data-not-drawn={SIDES.filter((s) => d[s]).join(" ")}>
        <Note
          tone="error"
          title={notDrawnTitle(d)}
          text={
            <>
              {SIDES.map((s) => {
                const b = d[s];
                return b ? (
                  <p key={s} className="break-words" data-not-drawn-side={s}>
                    {notDrawnLine(s, b)}
                  </p>
                ) : null;
              })}
              <p className="mt-1">{notDrawnTail(d)}</p>
            </>
          }
        />
      </div>
    );
  }

  if (diff.state === "login-failed") {
    const sides = (["base", "branch"] as const).filter((s) => login[s] === "failed");
    const form = state.signIn || !state.view?.login?.path;
    const trying = login.base === "trying" || login.branch === "trying";
    return (
      <Note
        icon={<Lock aria-hidden className="size-3.25" strokeWidth={1.8} />}
        title={form ? "Page behind login; auto-login failed" : NOT_LOGGED_IN.noFormTitle}
        text={
          form ? (
            <>
              {sides.length > 0 ? `${sides.join(" and ")}: the` : "The"} login page stayed after
              submitting. No list is built so as not to show an empty diff.
            </>
          ) : (
            NOT_LOGGED_IN.noForm(sides, state.view?.login?.path ?? "")
          )
        }
        actions={
          <NoteButton disabled={trying} onClick={() => actions.retryLogin()}>
            {trying && <Loader2 className="animate-spin" />}
            {NOT_LOGGED_IN.retry}
          </NoteButton>
        }
      />
    );
  }

  return null;
}

/** A sentence of the words module: names in the monospace font, the pause in bold. */
export function Said({ pieces }: { pieces: Piece[] }) {
  return pieces.map((p, i) =>
    typeof p === "string" ? (
      p
    ) : "code" in p ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed sentence, never reordered
      <Code key={i}>{p.code}</Code>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed sentence, never reordered
      <b key={i} className="font-medium text-foreground">
        {p.strong}
      </b>
    ),
  );
}

const Dot = ({ side }: { side: Side }) => (
  <span data-dot className={cn("size-1.5 shrink-0 rounded-full", SIDE_BG[side])} aria-hidden />
);

/** What the banner of versions that do not answer says and offers. */
type Told = {
  why: Unavailable["why"];
  /** The versions it is about; empty — the pair as a whole (stopped, restarting). */
  sides: Side[];
  title: Piece[];
  body: ReactNode;
  /** «Open … log»: per version, the log's name (`base/service-web`) and what it is of. */
  logs: { name: string; of: string; side: Side }[];
  reload?: boolean;
  /** «Restart», or «Start» for a stopped pair; none while it restarts. */
  start?: "restart" | "start";
};

/** The banner of versions down for the same reason `u` (or of the pair, when it is down as a whole). */
function told(state: CompareState, sides: Side[], u: Unavailable): Told {
  const names = sides.map((s) => SIDE_NAMES[s]);
  switch (u.why) {
    case "starting": {
      const a = state.answering;
      // A restart on a new commit is round 2; on the same — «Restart» or a start by hand.
      const sha = a.pair.sha && a.frames && a.pair.sha !== a.frames.sha ? a.pair.sha : null;
      const at = (s: Side) => {
        const step = state.pair?.sides[s].steps.find((x) => x.state === "running");
        return step ? STEP_NAMES[step.id].toLowerCase() : null;
      };
      return {
        why: u.why,
        sides: [],
        title: restartTitle(sha),
        body: (
          <>
            {state.pair &&
              SIDES.map((s, i) => (
                <span key={s} className="inline-flex items-center gap-1.5">
                  {i > 0 && <span className="mx-1">·</span>}
                  <Dot side={s} />
                  {restartSide(SIDE_NAMES[s], at(s))}
                </span>
              ))}
            {state.pair && ". "}
            {RESTART_TAIL}
          </>
        ),
        logs: [],
      };
    }
    case "stopped":
      return {
        why: u.why,
        sides: [],
        title: [STOPPED_TITLE],
        body: <Said pieces={stoppedBody()} />,
        logs: [],
        start: "start",
      };
    case "failed": {
      const step = STEP_NAMES[u.step].toLowerCase();
      return {
        why: u.why,
        sides,
        title: failedTitle(names, u.service, step),
        body: <Said pieces={failedBody(u.error)} />,
        logs: sides.map((side) =>
          u.service
            ? { name: `${side}/service-${u.service}`, of: u.service, side }
            : { name: `${side}/${u.step}`, of: step, side },
        ),
        start: "restart",
      };
    }
    case "down": {
      const app = state.app ?? "";
      const errors = sides.map((s) => {
        const x = state.unavailable[s];
        return x?.why === "down" ? x.error : "";
      });
      return {
        why: u.why,
        sides,
        title: downTitle(names, app, u.status),
        body: <Said pieces={downBody(names, errors)} />,
        logs: app ? sides.map((side) => ({ name: `${side}/service-${app}`, of: app, side })) : [],
        start: "restart",
      };
    }
    case "silent":
      return {
        why: u.why,
        sides,
        title: silentTitle(names, SILENT_MS / 1000),
        body: <Said pieces={silentBody(silentWhy(state, sides[0] ?? "base"))} />,
        logs: [],
        reload: true,
        start: "restart",
      };
  }
}

/** What the proxy last gave a silent version's page, as the banner's likely reason; null — not asked yet. */
function silentWhy(state: CompareState, side: Side): SilentWhy | null {
  const answer = state.answers[side];
  if (answer === undefined) return null;
  const r = silentReason(answer);
  if (r.why === "csp") return { ...r, type: answer?.type ?? "" };
  return r;
}

/** Two versions down for the same reason say it in one banner: the kind and its diagnosis. */
function reasonOf(state: CompareState, side: Side, u: Unavailable): string {
  switch (u.why) {
    case "down":
      return `down ${u.status} ${errorCode(u.error)}`;
    case "failed":
      return `failed ${u.step} ${u.service} ${u.error}`;
    case "silent":
      return `silent ${JSON.stringify(silentWhy(state, side))}`;
    default:
      return u.why;
  }
}

/**
 * Versions that do not answer —
 * which, why and what to do; the list holds still meanwhile. The pair down as a whole (stopped,
 * restarting) is one banner; both versions down for the same reason — one banner naming both;
 * otherwise one per version.
 */
function UnavailableBanner() {
  const { state } = useCompare();
  if (state.status !== "ready") return null;
  const groups = new Map<string, { sides: Side[]; u: Unavailable }>();
  for (const side of SIDES) {
    const u = state.unavailable[side];
    if (!u) continue;
    const key = reasonOf(state, side, u);
    const g = groups.get(key);
    if (g) g.sides.push(side);
    else groups.set(key, { sides: [side], u });
  }
  return [...groups].map(([key, g]) => <VersionDown key={key} told={told(state, g.sides, g.u)} />);
}

function VersionDown({ told: t }: { told: Told }) {
  const { state, actions } = useCompare();
  const [busy, setBusy] = useState(false);
  const hash = state.view?.hash ?? "";
  const restart = async () => {
    setBusy(true);
    try {
      // The limit of live pairs: the person decides which to stop on the status screen.
      if ((await actions.restart()).state === "limit") navigate(`/pair/${hash}`);
    } finally {
      setBusy(false);
    }
  };
  const error = t.why !== "starting" && t.why !== "stopped";
  return (
    <div
      data-unavailable={t.why}
      data-testid={`unavailable:${t.why}`}
      data-side={t.sides.join(" ") || undefined}
    >
      <Note
        tone={error ? "error" : "info"}
        icon={
          t.why === "starting" ? (
            <Loader2 aria-hidden className="size-3.25 animate-spin" />
          ) : undefined
        }
        title={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {t.sides.map((s) => (
              <Dot key={s} side={s} />
            ))}
            <span>
              <Said pieces={t.title} />
            </span>
          </span>
        }
        text={t.body}
        actions={
          <>
            <NoteButton asChild>
              <Link href={`/pair/${hash}`}>{UNAVAILABLE_BUTTON.status}</Link>
            </NoteButton>
            {t.logs.map((log) => (
              <NoteButton key={log.name} asChild>
                <a target="_blank" rel="noreferrer" href={keeper.pairs.logUrl(hash, log.name)}>
                  {UNAVAILABLE_BUTTON.log} <Code>{log.of}</Code> {UNAVAILABLE_BUTTON.logTail}
                  {t.logs.length > 1 && ` · ${SIDE_NAMES[log.side]}`}
                </a>
              </NoteButton>
            ))}
            {t.reload && (
              <NoteButton onClick={() => actions.reloadFrames()}>
                {UNAVAILABLE_BUTTON.reload}
              </NoteButton>
            )}
            {t.start && (
              <NoteButton disabled={busy} onClick={() => void restart()}>
                {busy && <Loader2 className="animate-spin" />}
                {UNAVAILABLE_BUTTON[t.start]}
              </NoteButton>
            )}
          </>
        }
      />
    </div>
  );
}
