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
import { ledFrom } from "../../../compare/sign-in.js";
import { shellQuote } from "../../../shell.js";
import { DIVERGED } from "../../../text/diverged-words.js";
import { plural } from "../../../text/labels.js";
import {
  notDrawnLine,
  notDrawnTail,
  notDrawnTitle,
  notDrawnYet,
  someUnserved,
} from "../../../text/not-drawn-words.js";
import { AGENT_FILE, DECISION, LOAD_ERROR, NOT_LOGGED_IN } from "../../../text/review-words.js";
import { restoreCommand } from "../../../text/shell-words.js";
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
import { stripTop, useStageSize } from "./geometry";
import { ItemTile } from "./ItemTile";
import { SIDE_BG } from "./kinds";
import { type CompareState, type LoadPart, useCompare } from "./model";
import { useKeptPage } from "./page-keep";
import { opensNow } from "./ShowGlass";
import { guestsOf, listSays } from "./screenSays";
import { stripUp } from "./view-zoom";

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
  if (state.removed) {
    const branch = state.view ? shellQuote(state.view.branch) : "<branch>";
    return <RemovedBanner discarded={state.discarded} branch={branch} />;
  }
  return (
    <>
      <DivergedBanner />
      <UnavailableBanner />
      <LoadFailed />
      <ReviewLoadError />
      <AgentFileUnreadable />
      <PageBanner />
      <PartialBanner />
      <LoginHintBanner />
      <GuestBanner />
      <SignInBanner />
    </>
  );
}

/**
 * «Different start»: the page opened with another choice made — the two versions show different states before any step,
 * and what differs since is held back. A click that only one version followed is not said here: it is a card on the frame
 * that did not follow (DivergedFrame), and while the person points the frame says it too.
 */
function DivergedBanner() {
  const { state, actions } = useCompare();
  const diverged = state.diverged;
  // A parting that is a field's check — its item says it, no line over the site.
  if (!diverged || diverged.check) return null;
  if (diverged.cause !== "start" || diverged.aligning) return null;
  const idle = SIDE_NAMES[diverged.idle];
  const chosen = diverged.inputs.map((x) => DIVERGED.input(x.label, x.base, x.branch)).join("; ");
  return (
    <div data-diverged="start" data-testid="diverged-banner">
      <Note
        className="bg-kind-reworked-soft"
        icon={<ItemTile kind="reworked" glyph="◇" />}
        title={DIVERGED.startTitle}
        text={DIVERGED.startBody(chosen, diverged.hidden)}
        actions={
          <>
            <NoteButton onClick={() => actions.alignDiverged(true)}>
              {DIVERGED.sameStart(idle)}
            </NoteButton>
            {/* What was found since is the step's tree — its card in the list. */}
            {diverged.item && (
              <NoteButton onClick={() => diverged.item && actions.select(diverged.item)}>
                {DIVERGED.toStep}
              </NoteButton>
            )}
          </>
        }
      />
    </div>
  );
}

/** The keeper removed the review while its screen was open; the frames are let go. `branch` — as a shell takes it. */
function RemovedBanner({ discarded, branch }: { discarded: boolean; branch: string }) {
  return (
    <div data-removed>
      <Note
        title={discarded ? DECISION.discarded : REMOVED_TITLE}
        text={discarded ? DISCARDED_BODY : <Said pieces={REMOVED_BODY(restoreCommand(branch))} />}
      />
    </div>
  );
}

/**
 * The config says `login: null` and both versions ask to sign in: nobody made a way past it, so the person signs in, in a window of
 * its own (hand-sign-in.ts). The password is typed there, to the app; nothing is asked here.
 */
function SignInBanner() {
  const { state, actions } = useCompare();
  const { view, signInAsked, signedByHand, path, redirects, handSignIn, status, paused } = state;
  if (status !== "ready" || !view || view.login) return null;
  if (handSignIn) {
    const { side, blocked } = handSignIn;
    return (
      <div data-hand-sign-in={side} data-testid="sign-in-banner">
        <Note
          icon={
            <span
              aria-hidden
              className="flex size-3.75 items-center justify-center rounded-full bg-side-branch text-micro font-semibold text-side-branch-foreground"
            >
              {SIDES.indexOf(side) + 1}
            </span>
          }
          title={blocked ? SIGN_IN.blocked : SIGN_IN.now(side)}
          text={blocked ? SIGN_IN.unblock : side === "base" ? SIGN_IN.next : SIGN_IN.last}
          actions={
            <>
              <NoteButton onClick={() => actions.signInMyself()}>{SIGN_IN.again}</NoteButton>
              <NoteButton onClick={() => actions.cancelSignIn()}>{SIGN_IN.cancel}</NoteButton>
            </>
          }
        />
      </div>
    );
  }
  if (!signInAsked || paused.length) return null;
  // Signed in, the person opened the sign-in page to look at it: the app did not lead them there.
  if (signedByHand && ledFrom(path, redirects) === null) return null;
  return (
    <div data-sign-in data-testid="sign-in-banner">
      <Note
        tone="error"
        title={SIGN_IN.title}
        text={<Said pieces={[...SIGN_IN.body]} />}
        actions={
          <Button size="22" onClick={() => actions.signInMyself()}>
            {SIGN_IN.button}
          </Button>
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

/** The agent committed a copy of the review that does not read. Nothing to press: the agent writes it again. */
function AgentFileUnreadable() {
  const { state } = useCompare();
  const file = state.review?.agentFileUnreadable;
  if (state.status !== "ready" || !file) return null;
  return (
    <Note
      data-agent-file-unreadable
      tone="warning"
      title={AGENT_FILE.title}
      text={AGENT_FILE.text(file)}
    />
  );
}

/**
 * The pages are being captured: a line at the foot of the sites, over them. It comes and goes with every page — in the flow
 * above the sites it moved them down and up again, and made each page lay itself out anew.
 */
export function Capturing() {
  const { state } = useCompare();
  const size = useStageSize();
  const kept = useKeptPage();
  const { diff, status } = state;
  if (state.removed || listSays(state).stopped === "paused" || opensNow(state) || kept) return null;
  if (status !== "loading" && !(status === "ready" && diff.state === "loading")) return null;
  return (
    <div
      data-capturing
      style={stripUp(state) ? { bottom: size.h - stripTop(size) + 12 } : undefined}
      className="pointer-events-none absolute bottom-15 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 rounded-[10px] border border-border bg-pane px-3 py-1.5 text-meta text-muted-foreground shadow-lift"
    >
      <Loader2 className="size-3.25 shrink-0 animate-spin" />
      <span>
        Capturing pages…{" "}
        {diff.notDrawn && <span data-not-drawn-yet>{notDrawnYet(diff.notDrawn)}</span>}
      </span>
    </div>
  );
}

/** What stands in for the list on a page that cannot be compared element by element. */
function PageBanner() {
  const { state, actions } = useCompare();
  const { diff, login, loginSent, status } = state;
  const { stopped } = listSays(state);
  // On pause the list waits for both versions, not for a snapshot — the banner above says why.
  if (stopped === "paused") return null;
  // While the pages are being captured, `Capturing` says so over the sites.
  if (status !== "ready" || diff.state === "loading") return null;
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

  // The same address, and still no page of base's rewritten: the branch came here through what it added.
  if (settled && state.lone === "branch") {
    return (
      <Note
        icon={<ItemTile kind="added" />}
        title="New screen"
        text="base has no way to it. Nothing to compare with — review the branch's screen as a whole."
        actions={<NoteButton onClick={() => actions.setTop("base")}>Show base</NoteButton>}
      />
    );
  }

  if (settled && diff.gone) {
    return (
      <Note
        icon={<ItemTile kind="removed" />}
        title="Page removed"
        text="the branch has no such page. Nothing to compare with — this is the page as base has it."
        actions={<NoteButton onClick={() => actions.setTop("branch")}>Show branch</NoteButton>}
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
            {Math.round(diff.matchRate * 100)}% of elements matched — an element list would be
            noise.{" "}
            {state.mode === "split" ? (
              "Compare the two versions by eye."
            ) : (
              <>
                Switch with <Kbd variant="quiet">`</Kbd> and compare by eye.
              </>
            )}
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
  // has no effect) — the dev server redraws by itself once it compiles. A file our own proxy did not get is what a
  // reload does mend: there the button stands.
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
          actions={
            someUnserved(d) && (
              <NoteButton onClick={() => actions.reloadFrames()}>
                {UNAVAILABLE_BUTTON.reload}
              </NoteButton>
            )
          }
        />
      </div>
    );
  }

  if (diff.state === "login-failed") {
    const sides = (["base", "branch"] as const).filter((s) => login[s] === "failed");
    // The form went, and the site asks for something more; or there was none to send.
    const asked = sides.filter((s) => loginSent[s]);
    const formless = sides.filter((s) => !loginSent[s]);
    const path = state.view?.login?.path;
    const form = state.signIn || (!asked.length && !path);
    const trying = login.base === "trying" || login.branch === "trying";
    return (
      <Note
        icon={<Lock aria-hidden className="size-3.25" strokeWidth={1.8} />}
        title={
          form
            ? "Page behind login; auto-login failed"
            : asked.length
              ? NOT_LOGGED_IN.asksTitle
              : NOT_LOGGED_IN.noFormTitle
        }
        text={
          form ? (
            <>
              {sides.length > 0 ? `${sides.join(" and ")}: the` : "The"} login page stayed after
              submitting. No list is built so as not to show an empty diff.
            </>
          ) : (
            <>
              {asked.length > 0 && <p>{NOT_LOGGED_IN.asks(asked)}</p>}
              {formless.length > 0 && <p>{NOT_LOGGED_IN.noForm(formless, path ?? "")}</p>}
            </>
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
    // Down only while the data goes back for a change's way: the line over the sites says so (ShowGlass.tsx).
    if (!u || (u.why === "starting" && state.preparing?.back)) continue;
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
