// The rules of the page, backend and data comparison that stand on a number or a list, in one place: each with its
// name, its value and why it is that value. The values are the ones a characterization pinned on both sides of each
// edge (the boundary tests are named in each section). Moving one is a decision of its own, with a number from a
// real project behind it, and turns its boundary test red. No settings: a rule is a default, not a knob.
// A leaf of src/text: no imports. The agent's bundle reads it (compare/anchor.ts), the pair keeper
// (backend/compare.ts) and the portal (compare/diff.ts, data/*) too.
// Not here: limits of volume (MAX_* of data/normalize.ts, MAX_SAMPLES, MAX_ECHO, the proxy's JSON copy
// and stream shape) and the scenario files' windows (scenarios/*). The time windows of the recorder,
// the keeper's observer, the proxy and the compare session are (below), and also the page agent's, the replay's and the proxy's page holding.

// ---------- one page in two versions (compare/diff.ts, compare/anchor.ts) ----------
// Boundaries: src/compare/diff.boundaries.test.ts.

/**
 * Below this share of matched elements the page is «rewritten»: «under 30 %»; the demo's
 * rewritten page matches 26 %, its edited ones 45–50 %.
 */
export const REWRITTEN_BELOW = 0.3;

/**
 * «Rewritten» needs this many meaningful elements on each side: on fewer (an empty state, a
 * spinner) one element moves the share by a fifth.
 */
export const REWRITTEN_MIN_ELEMENTS = 5;

/**
 * A gap of more than this many child pairs (a × b) is paired in order, not by LCS: its table costs
 * a × b memory and time — 500 × 500 children, pages seen have ~90 nodes.
 */
export const LCS_MAX = 250_000;

/**
 * A card with at least this many changes inside is one «reworked» item: one or two read better on
 * their own; the demo's card has 5–6, a section with 3 was one item, rightly.
 */
export const REWORK_MIN_INNER = 3;

/**
 * …and with at most this many meaningful elements (the larger version): above it is a region of the
 * page, whose changes are worth a line each; the demo's card has 8 (base) / 11 (branch).
 */
export const REWORK_MAX_SIZE = 40;

/**
 * The tags of one self-contained thing in HTML — a card-like unit that can be «reworked» (an
 * element with a test id is one too, and a dialog: DIALOG_ROLES or aria-modal).
 */
export const REWORK_TAGS: ReadonlySet<string> = new Set([
  "li",
  "article",
  "tr",
  "figure",
  "dialog",
  "section",
  "aside",
]);

/**
 * ARIA roles of a dialog — with aria-modal, what stays on screen over the page: one self-contained
 * thing, a card for «reworked» (a lesson sheet
 * `div[role=dialog]` with 6 changes gave 6 items) and the snapshot's first tier.
 */
export const DIALOG_ROLES: ReadonlySet<string> = new Set(["dialog", "alertdialog"]);

/** ARIA roles of containers of alike items: never «reworked» as a whole — their items are. */
export const LIST_ROLES: ReadonlySet<string> = new Set([
  "list",
  "listbox",
  "table",
  "grid",
  "rowgroup",
  "tablist",
  "menu",
  "tree",
]);

/**
 * Elements whose rendered size is a change by itself, by the finer rule below (`compareNodes`): media,
 * whose size is their own. Inputs, buttons and text stretch with the layout around them (flex, grid):
 * theirs is read with their neighbours and by coarser thresholds (`geometry.ts`).
 */
export const SIZE_TAGS: ReadonlySet<string> = new Set(["img", "svg", "video", "canvas", "picture"]);

/**
 * Size and place in the agent's fingerprint: steps of this many px — sub-pixel and few-pixel shifts are no change. Not
 * above the least threshold of the geometry below: a change the diff would show has to reach the portal.
 */
export const SIZE_STEP_PX = 16;

/** A length in those steps: one rounding for what the fingerprint notices and what an accept of a measure stands on. */
export const sizeSteps = (px: number): number => Math.round(px / SIZE_STEP_PX);

/**
 * The size of an ordinary element is its own change from this many px (`geometry.ts`; the start
 * the prototype kept) … — a line of text is about as tall: less is a rounding of the layout, not a decision.
 */
export const GEOMETRY_SIZE_MIN_PX = 16;

/**
 * … and this share of the larger version's side: a block a line taller is the layout, not a decision (e.g. a page
 * header, 55 → 71 px when its tagline went beside the title, is 22.5 %).
 */
export const GEOMETRY_SIZE_MIN_SHARE = 0.25;

/**
 * A small element — both its versions' sides at most this many px (a bar, a dot, an icon, a badge) — changes its size by its own,
 * finer rule: 5 px of a 9 px bar is a third of it, a decision; 16 px would never be reached («Nothing differs» over a
 * progress bar 9 → 14 px wide).
 */
export const GEOMETRY_SMALL_MAX_PX = 32;
/** … from this many px: under it a small element's size is a pixel rounding of its font or its border … */
export const GEOMETRY_SMALL_MIN_PX = 4;
/** … and this share of the larger side: an icon 24 → 20 px (a sixth) or a line 16 → 20 px tall (a quarter) is a rounding. */
export const GEOMETRY_SMALL_MIN_SHARE = 0.3;

/** An svg's colours (capture.ts `svgColours`): at most this many of its shapes are read — a chart may draw thousands … */
export const SVG_COLOUR_SHAPES = 200;
/** … and at most this many colours kept: more is a picture, its colours one change. */
export const SVG_COLOURS = 12;

/**
 * The page agent: the elements of one svg with words it reads to say what the svg draws (`svgPrint`). A larger one — a chart of
 * thousands of points — is not compared, as a canvas is not.
 */
export const SVG_PRINT_ELEMENTS = 1000;

/**
 * An ordinary element's look (capture.ts `ownLook`): the attribute that holds its own colours — text, background, border —
 * and the one that holds its own font. Not attributes the page sets: the browser computes them, the snapshot keeps them beside the
 * attributes so the diff reads them as it reads an svg's colours (`colours` too).
 */
export const LOOK_COLOURS = "colours";
/** … and the one that holds its own font: size, weight, style, first family — «20px 700 italic Inter». */
export const LOOK_FONT = "font";
/**
 * … and the one that says how the blocks inside it stand: `row` — side by side, `column` — one under another. None — fewer than two
 * blocks, or neither (several lines of them): how they stand is not known, compared with nothing.
 */
export const LOOK_LAYOUT = "layout";
/** A look caught in motion — a transition or an animation of it ran as the snapshot was taken: unknown, compared with nothing. */
export const LOOK_MOVING = "?";

/**
 * An animation or a transition that ends by itself within this long is on its way somewhere: where an element stands, how big
 * it is and whether it is seen is told once it has ended (`SnapNode.moving`). A longer or an endless one is how the page is.
 */
export const MOTION_MAX_MS = 10_000;

/**
 * Inside a reworked element, a size that moved by this many px is a line of its card («↔ «Mon»
 * narrower: 46 → 40 px»), as context — no item. Finer than an element's own change (GEOMETRY_SIZE_MIN_PX): it is what
 * the person sees beside the element's other changes, a rounding is not (the start; a prototype refines it).
 */
export const LAYOUT_INNER_MIN_PX = 4;

/** The room round the element inside a lens's crop (`geometry.ts`). */
export const LENS_PAD = 10;

/** The least height of the lens's band: its head, a crop and a few rows; an element low on the canvas gets this much. */
export const LENS_MIN_BAND = 340;

/**
 * The lens under the site: the least height of its band at the stage's foot. Under the site's window when that
 * much is left there; else the band lies over the window's lower part, the element centred above it.
 */
export const LENS_UNDER_MIN = 300;

/**
 * The share of the stage the page keeps over the lens, whatever the lens would hold: the person sees where on the page the
 * element is, the lens only its close-up — a tall element's crop scrolls instead of taking the page's room. On a canvas too low
 * for both the band keeps `LENS_MIN_BAND`.
 */
export const LENS_PAGE_SHARE = 0.4;

/**
 * The place of an ordinary element in its parent is its own change from this many px; off by less, it still keeps its
 * relation to a neighbour or to the parent's edge (the start the prototype kept).
 */
export const GEOMETRY_PLACE_MIN_PX = 16;

/**
 * A media size differs by more than the larger of this many pixels… — decoding, lazy loading and
 * sub-pixel layout move a small picture by a few pixels between two loads.
 */
export const SIZE_SLACK_PX = 8;

/**
 * …and this share of the larger version's side: the same few-pixel noise grows with a large
 * picture.
 */
export const SIZE_SLACK_SHARE = 0.1;

/**
 * The role + text tier keys an element by its words up to this many characters: longer text is
 * content (a paragraph), not a name — any edit of it would lose the element.
 */
export const ROLE_TEXT_MAX = 120;

// ---------- the backend of an action (backend/compare.ts) ----------
// Boundaries: src/rules.boundaries.test.ts («backend thresholds»), src/backend/compare.test.ts.

/**
 * «Slower»: the branch's median response time above the base's by this factor — «more than
 * 30 %»…
 */
export const SLOWER_FACTOR = 1.3;

/** …and by at least this many ms: on a fast request 30 % is a few ms of a dev server's jitter. */
export const MIN_SLOWER_MS = 50;

/**
 * Samples of one method + template on each side before «slower»: one slow call (a cold cache, a
 * compile on first request) is not a trend. Samples of the two versions at the same moment, in pairs.
 */
export const MIN_SAMPLES = 3;

/**
 * A base sample and a branch sample are of the same moment if the two requests overlap, or one ended this many ms before
 * the other began: a pause of the machine then falls on both, and what is left between them is the code. Not 0: a click
 * made in base is repeated in the branch after base's fast answer is over (31 ms recorded; the mirror's goal in chapter
 * 09, the 95th percentile, is this number). Not more: from 200 ms on, the tutorial's own pauses came back as «slower».
 */
export const SAME_MOMENT_SLACK_MS = 100;

/**
 * «N+1»: database statements per action, the branch ≥ this factor × the base — «multiple»…
 */
export const QUERIES_FACTOR = 2;

/** …and ≥ the base + this many: 1 → 2 statements is a cache miss or one more query, not a loop. */
export const QUERIES_EXTRA = 3;

/**
 * A driver ping: the whole statement is `SELECT <constant>` — pg_stat_statements has it as `SELECT $1`
 * (a pool's connection check, Prisma's `SELECT 1`), with no table, no function call, no CTE. It is not a
 * query of the app and is left out of «DB queries» of an action:
 * pings land in an action's window at random under load and made 14 → 30 into 14 → 31). Kept narrow on
 * purpose: `SELECT now()`, `SELECT nextval(...)`, `WITH ...` and `SELECT ... FROM` still count. Case-
 * insensitive; written to mean the same in JS and in a PostgreSQL regex (`~*`).
 */
export const DRIVER_PING =
  /^\s*select\s+(?:\$\d+|\d+|null|true|false|'[^']*')(?:\s+as\s+\w+)?\s*;?\s*$/i;

/**
 * Rows one action wrote to one table, both versions writing to it: the larger ≥ this factor × the
 * smaller — the rule of N+1, both ways…
 */
export const ROWS_FACTOR = 2;

/** …and ≥ the smaller + this many: as with statements, a row or two more is not a loop. */
export const ROWS_EXTRA = 3;

// ---------- generated ids and ids in a path: (text/ids.ts) ----------
// Boundaries: src/text/ids.test.ts, src/rules.boundaries.test.ts,
// src/data/requests.boundaries.test.ts.

/**
 * The shapes of a path segment that is a generated id — one nobody named, different in two
 * databases: the whole segment takes one shape.
 */
export const ID_SHAPES: readonly RegExp[] = [
  /^\d+$/, // a number: a serial key
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, // uuid
  /^c[a-z0-9]{24}$/, // cuid
  // cuid2; 24 lowercase letters take it too (a cuid2 without a digit is ≈ 0.06 % of them)
  /^[a-z][a-z0-9]{23}$/,
  /^[0-9A-HJKMNP-TV-Z]{26}$/, // ulid (Crockford's alphabet)
  // a long hex id: a mongo ObjectId is 24, hashes 32+; shorter runs are words (deadbeef, facade)
  /^[0-9a-f]{16,}$/i,
  // a JWT: three base64url parts, the header a JSON object (`{"` → `eyJ`) — a session's token, new on every sign-in
  // and refresh (Vikunja's `/user/token/refresh`, deep walk 2026-12-13)
  /^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/,
];

/**
 * Two versions' segments that differ at one place of a path are one id generated per version when
 * both carry this — a digit; two words are two resources.
 */
export const PER_VERSION_ID = /\d/;

/**
 * A segment a person reads as an id carries this — a digit or a dash (`proj-website`, `v2`); a
 * plain word (`website`) is a name.
 */
export const SLUG_SIGN = /[\d-]/;

/**
 * …or, in the page's own address, is at least this long: words of an address are shorter, an id of
 * letters only is long.
 */
export const PAGE_ID_MIN_LENGTH = 16;

/**
 * No value takes an id's shape shorter than this (the sweep «every shape but a number is 16
 * characters or longer» in ids.test.ts): a text without so long a run has none — most texts.
 */
export const ID_MIN = 16;

/**
 * The most dash-separated parts one id is looked for across: a uuid has five, no other shape a
 * dash. A bound, so a run of a thousand dashed numbers stays linear.
 */
export const ID_PARTS = 5;

/**
 * A collection in a path — a plural of lowercase letters, dashes inside (`projects`,
 * `team-members`): a segment right after it with a slug sign is its item's id. Dashes since
 * 9 of 79 paths of a real project with a parameter had one in the collection.
 */
export const COLLECTION = /^[a-z][a-z-]*s$/;

/** React 19.2+ `useId` (`_r_1_`, `_r_6j_`), alone or inside a library's id (`base-ui-_r_4_-viewport`): not a part of a word. */
export const USE_ID = /(?<![0-9a-z])_r_[0-9a-z]+_(?![0-9a-z])/i;

/**
 * A git sha shown short (`46ea79ba`, `385de4e82`) as a separate word of a text: 7 to 12 lowercase hex characters
 * with both a digit and a letter (a word has no digit, a number no letter), not part of a word, a dashed slug or a
 * `#` colour.
 */
export const SHORT_SHA =
  /(?<![0-9A-Za-z_#-])(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,12}(?![0-9A-Za-z_-])/g;

/**
 * The `id` attributes an element's framework or a counter generated — useless as its identity: the
 * two versions render other ones.
 */
export const GENERATED_ELEMENT_ID: readonly RegExp[] = [
  /[:«»]/, // React useId (:r1:, «r1»), Radix, Headless UI
  USE_ID, // React 19.2+ useId, alone or inside a library's id
  // a library's prefix and a counter
  /^(?:radix|headlessui|mui|ember|rc|react-select|downshift|ant|vue|mat|ng|bits)[-_].*\d/i, // bits: Bits UI (Svelte), «bits-s15»
  /^(?:el|v)-\d/,
  // Mantine: «mantine-» and 9 random base36 characters, and the ids it derives from one («…-body», «…-tab-system»); a word
  // of that length («mantine-container») has no digit and no rare letter
  /^mantine-(?=[a-z0-9]*[0-9jqxz])[a-z0-9]{9}(?:-[a-z][a-z-]*)?$/i,
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i, // a uuid inside
  /[0-9a-f]{10,}/i, // a long hex run: a hash
  /\d{5,}/, // a long counter or a timestamp: four digits are a year or a name's number
];

// ---------- the pair keeper: ports (pairs/manager.ts) ----------
// Boundaries: src/ports.test.ts («quarantine»), src/proxy/pair-ports.integration.test.ts («removed»).

/**
 * A removed pair's proxy ports are handed to nobody for this long: a compare screen left open on the pair points its frames there, and
 * the next pair on those ports would show it another review's app. The screen lets the frames go
 * on the keeper's `removed` at once; this covers a screen that did not hear it (the stream was
 * down, the laptop asleep) — a few minutes at the cost of a few ports of 8000.
 */
export const REMOVED_PROXY_QUARANTINE_MS = 10 * 60 * 1000;

// ---------- time windows: the recorder, the observer, the proxy, the compare session ----------
// Moved here with their values; each is held
// at its edge by a test with its own number: src/agent/recorder.boundaries.ui.test.ts,
// src/backend/observer{,.windows}.test.ts, src/proxy/proxy.integration.test.ts,
// src/compare/{observation,epoch}.test.ts, src/portal/app/compare/auto-hide.test.ts.

/** The recorder: typing (and scrolling a container) settles into one step after this pause. */
export const TYPING_MS = 300;

/** The recorder: a scroll this soon after the person's wheel, touch or press is theirs, not the app's own. */
export const SCROLL_BY_HAND_MS = 1000;

/** The recorder: the browser's click on the submit button follows Enter in a field within this. */
export const ENTER_CLICK_MS = 100;

/** The recorder: one kind of unrepeatable action (a drag, typing in a block) is said at most this often. */
export const SAY_MS = 1000;

/**
 * The observer: a version idle (no request in flight) this long has its database settled: the
 * closing sample of an action is read then.
 */
export const OBSERVER_SETTLE_MS = 50;

/** The observer: how long observe() waits for the closing sample before reading the counters itself. */
export const SAMPLE_WAIT_MS = 500;

/** The observer: the first sample may trail the first request of the very first action by this much. */
export const FIRST_SAMPLE_SLACK_MS = 100;

/**
 * The observer: a proxy opens only after the baseline reads of both databases came back or this long
 * passed — the page's first request then follows a sample read back before it. A database
 * that hangs holds the opening no longer than this.
 */
export const BASELINE_WAIT_MS = 1500;

/**
 * The observer: while a version is idle its counters are read this often — an action then
 * starts from a sample at most this old, and the idle stretches between samples measure the background.
 */
export const IDLE_SAMPLE_MS = 1000;

/** The observer: the background rate is measured over the idle stretches of this long before an action's end… */
export const BACKGROUND_SPAN_MS = 60_000;

/** …and only counts once this many idle samples' worth of idle was seen (else: no background). */
export const BACKGROUND_MIN_STRETCHES = 2;

/** The observer: how far around a window a request of the other version still counts as the same one. */
export const NEARBY_MS = 10_000;

/**
 * The observer: a page request still unanswered this long is not a page loading any more
 * (a stuck or streamed document) and no longer holds a window back. A real project served cold pages in up
 * to 17.8 s.
 */
export const PAGE_LOAD_MAX_MS = 30_000;

/**
 * Noise by experience: base's safe data GETs are asked once more when base has
 * had no request in flight this long — well after the closing sample of the action (OBSERVER_SETTLE_MS),
 * so the second ask's statements are not the action's; a page's next fetch usually starts sooner.
 */
export const REPEAT_QUIET_MS = 250;

/** …an action's findings and its data requests wait this long at most for its requests' second asks… */
export const REPEAT_WAIT_MS = 1500;

/** …and a second ask the version's server has not answered in this long is given up. */
export const REPEAT_TIMEOUT_MS = 10_000;

/**
 * The proxy: an answer without a length (chunked, or until the connection closes) still
 * open this long is a stream — long-poll by chunks, NDJSON, a fetch body read as it comes. An event
 * stream is one at once, by its header. Nothing about the answer changes; only the trace and the
 * observer's count of requests in flight hear of it.
 */
export const STREAM_AFTER_MS = 3000;

/**
 * The proxy: how long a connection to the version's server tries one address of `localhost` before the next — as long as
 * it takes (the longest a timer of Node holds). On the loopback an address nobody listens on refuses at once, and the
 * refusal is what sends Node to the next one; a wait that runs out only ever drops a connection that is coming. Whatever
 * the limit, the keeper's loop held longer than it ran the timer first: Node's 250 ms, then our 5 s, and a dev server on
 * ::1 only (Vite on macOS) got the page the proxy's 502.
 */
export const LOOPBACK_ATTEMPT_MS = 2 ** 31 - 1;

/**
 * The same for the keeper's other connections (`keeperNetwork`): they are the process default, which also holds for
 * addresses outside this machine, where an address may never answer. Those of the loopback ask again by themselves.
 */
export const CONNECT_ATTEMPT_MS = 5000;

/** The compare session: after a version switch the page shows bare for this long — the difference itself blinks. */
export const AUTO_HIDE_MS = 800;

/**
 * The compare session: a question about the page's requests the pair keeper has not
 * answered in this long is given up and asked again — it answers from memory in milliseconds, one
 * this late is stuck.
 */
export const REQUESTS_TIMEOUT_MS = 10_000;

/** The compare session: after a failed question, the page's requests are asked again this much later. */
export const REQUESTS_RETRY_MS = 2_000;

/**
 * The compare session: a number on a page just opened waits for its data item under
 * «Checking the page’s requests…» at most this long — one stuck question (REQUESTS_TIMEOUT_MS) and the one asked
 * again in its place (a retry after a failure, REQUESTS_RETRY_MS, is within it; the keeper answers in milliseconds);
 * then, read or not, it is an item of its own, so nothing on screen goes uncounted. Shorter, the numbers would become
 * items at the moment the first question is given up and go under their root a moment later — the counter «N of M»
 * would blink.
 */
export const CHECKING_MAX_MS = REQUESTS_TIMEOUT_MS + REQUESTS_RETRY_MS;

/**
 * Base's page opened once more out of sight (src/compare/second-look.ts) has this long to say what it shows,
 * and what waits for it waits no longer: then it is as if the page was not opened again.
 */
export const LOOK_MAX_MS = 8000;

/** The compare session: a page opened by address is observed until both versions settled on it, at most this long. */
export const NAV_WINDOW_MS = 6000;

/** The compare session: settled — both versions on the page and no new snapshot for this long. */
export const NAV_QUIET_MS = 1200;

/**
 * The compare session: an action whose spans never closed (its page unloaded before the network
 * went quiet) is forgotten after this long — the load it led to is observed by a navigation window
 * anyway; a finished sign-in is remembered as long, for the windows it may fall into.
 */
export const ACTION_MAX_MS = 30_000;

// ---------- time windows: the page agent, the replay, the proxy's page ----------
// Moved here with their values; none was measured, each is the one its module had.
// Pinned by number in src/rules.boundaries.test.ts; at their edges by src/agent/action-window.test.ts,
// src/agent/recorder.boundaries.ui.test.ts, src/agent/login.test.ts, src/proxy/proxy.integration.test.ts,
// src/compare/{mirroring,catchup,left}.test.ts.

/**
 * The page agent: requests and navigation that follow an event or a performed step within this
 * window belong to it — the app's handler starts its fetch in the same task or the next few.
 */
export const ACTION_WINDOW_MS = 150;

/**
 * The page agent: a click whose window closed with the page's content as it was before it waits this long from its press
 * for the page to answer it (polled every CLICK_SETTLE_POLL_MS) before it counts as having done nothing — in the person's
 * version and in the repeat alike. A page that answers later than the window (React state flushed a frame on, a list
 * redrawn after a timer) did something; without it the repeat read «nothing happens» while both versions showed the same
 * (a «select all» button).
 */
export const CLICK_SETTLE_MS = 1500;

/** How often a click still waiting for the page's answer looks again (CLICK_SETTLE_MS): a frame or six, not a busy loop. */
export const CLICK_SETTLE_POLL_MS = 100;

/**
 * The page agent: a target among alike ones, newer than the published snapshot, waits this long for
 * its place in one — the next snapshot is due after a DOM quiet of PAGE_QUIET_MS (+ capture).
 */
export const PLACE_WAIT_MS = 400;

/** The page agent: how often a waiting target looks for its place. */
export const PLACE_POLL_MS = 50;

/** The page agent: the network is quiet (none in flight, none started or ended) for this long — an action's window ends. */
export const NETWORK_QUIET_MS = 300;

/**
 * The page agent: a request answered no sooner than this and asked again within LONG_POLL_AGAIN_MS of its answer is a long
 * poll (agent/polls.ts): nothing waits for it. A slow API is asked again by the person, not by its own answer.
 */
export const LONG_POLL_MS = 3000;

/** The page agent: how soon after its answer a long poll is asked again — by the answer's own handler, no person's hand. */
export const LONG_POLL_AGAIN_MS = 1000;

/** The page agent: waiting for that quiet gives up after this long (a poll not known yet never goes quiet). */
export const NETWORK_QUIET_MAX_MS = 5000;

/** The page agent: the DOM is quiet for this long — a page settled, or drawn once its network is quiet too. */
export const PAGE_QUIET_MS = 300;

/** The page agent: waiting for a quiet DOM gives up after this long. */
export const PAGE_SETTLE_MAX_MS = 3000;

/** The page agent: a document whose network never goes quiet (a long poll) counts as drawn after this long. */
export const DRAWN_MAX_MS = 5000;

/** The page agent: a capture once the DOM has been quiet this long after a change… */
export const RESNAP_DEBOUNCE_MS = 400;

/**
 * …and at the latest this long after its first change not captured yet: a page that never goes
 * quiet (a clock, «updated N seconds ago», a spinner) kept its old snapshot for as long as it ticked.
 */
export const RESNAP_MAX_MS = 1000;

/**
 * The page agent: a change of the page this soon after the person's pointer or focus moved here, with no
 * step between, came of that move. Short on purpose: mistaken the other way, a slow tooltip is an honest item of the
 * pair; mistaken this way, a toast that came while the hand was moving is not held.
 */
export const HOVER_CAUSE_MS = 500;

/**
 * The page agent: a snapshot this soon after such a change shows it — a capture is due within RESNAP_MAX_MS, later
 * on a busy page. A change no snapshot took (nothing the diff compares) says nothing of the next one.
 */
export const HOVER_SHOWN_MS = 2 * RESNAP_MAX_MS;

/** The page agent: without DOM changes a capture is still re-taken this often (CSS can show and hide). */
export const RESNAP_STALE_MS = 1000;

/**
 * The page agent: the pointer or the focus at rest for this long, the page is taken as it is, and the
 * portal hears the version is done. Past RESNAP_STALE_MS: what only CSS changed moves no clock, and a capture younger than
 * that is reused, the page as it was before the move.
 */
export const REPEAT_SETTLE_MS = RESNAP_STALE_MS + 100;

/** The auto login: tries per tab session; still on the login page after them — «failed», said out loud. */
export const LOGIN_TRIES = 2;

/** The auto login: back on the login page this soon after leaving it — the app did not accept the session. */
export const LOGIN_BOUNCE_MS = 15_000;

/** The auto login: ~25 s (with LOGIN_RETRY_MS) of an app that never takes its own login form. */
export const LOGIN_BLOCKED_MAX = 10;

/**
 * The auto login: the app gets this long after a submit's answer (after the submit itself, when it asked nothing) before
 * the form is judged or retried. An answer is waited for up to PAGE_LOAD_MAX_MS.
 */
export const LOGIN_RETRY_MS = 2500;

/** The way to a difference in an answer is walked: the keeper is asked of these requests, and waited for this long. */
export const ASKED_AGAIN_MS = 8000;

/** The auto login: a login page the agent opened by itself gets this long to draw its form; without one — «failed». */
export const LOGIN_FORM_MS = 10_000;

/** The replay: a run waits this long for the versions' sign-ins to end — a page to load, its form, both tries — then says so. */
export const SIGN_IN_MAX_MS = 60_000;

/** The replay: a step's page gets this long to come to rest — its requests answered, the page it leads to drawn — before the next. */
export const STEP_REST_MAX_MS = 15_000;

/**
 * How long a run of `twinfork replay` is left to a compare screen on view before another one takes it: a hidden one (a forgotten tab
 * of the same pair answered first, and its `goto` timed out — a background tab is throttled), or the panel that gets the review ready.
 */
export const REPLAY_YIELD_MS = 1000;
/** How often the pair's view is asked for while no web app of it has answered «/»: a compile takes seconds. */
export const RETRY_VIEW_MS = 2000;
/** …and for how long: a first compile of a large app takes most of a minute. */
export const WAIT_VIEW_MS = 60_000;
/** The ways of the changes tried out of sight (way-check.ts): so many at once, each two pages of the versions' dev servers. */
export const WAYS_AT_ONCE = 3;
/** …and how long the person waits for all of them: what is not told by then is said to be not checked. */
export const WAYS_CHECK_MS = 30_000;

/** The replay: a route that reached its last step gets this long for its entry to show up on screen. */
export const LANDING_MS = 2500;

/** The services' log is read by the keeper: it is waited for no longer. */
export const LOG_READ_MS = 3000;
/** A difference in the log counts once it stood this long: one version writes its line a moment before the other. */
export const LOG_REST_MS = 1000;

/** The replay: after the last scenario of a queue the list is recomputed; it gets this long before it is counted. */
export const QUEUE_SETTLE_MS = 700;

/** The show of a change (compare/showing.ts): the clear part closes in on the place, and the window comes back, in this long. */
export const SHOW_CLOSE_MS = 450;
/** The place a show brought to is held this long, once the window has gone out round it. */
export const SHOW_HOLD_MS = 1300;
/** A step of the slow show: this long to see the place, and to read what is to be done. */
export const SHOW_READ_MS = 1300;
/** Then the mark presses, and the step is taken this much later: the press is seen before the page changes under it. */
export const SHOW_TAP_MS = 500;
/**
 * A step taken, the window stays a little dim and the page is seen to change: the next place is gone out round no sooner than this…
 */
export const SHOW_BREATH_MS = 450;
/** …and with no next place by then the window comes back: a page that takes long is not looked at through glass. */
export const SHOW_BETWEEN_MS = 2500;
/** The line under a step names the element, and what is typed in it, no longer than this. */
export const SHOW_NAME_MAX = 48;
/** One version has the element: the other gets this long to say it has it too. */
export const SHOW_SIDE_WAIT_MS = 600;
/** The place a show brought to is looked for this long: not found, the window does not go out. */
export const SHOW_PLACE_WAIT_MS = 1500;
/** The place a way led to, once brought into view: what lies over it (a menu closing, a panel sliding in) gets this long to go. */
export const SIGHT_LOOK_MS = 1500;
/** How a place is drawn is read of no more elements than this: a page whole is the list's to compare. */
export const DRAWN_MAX = 300;
/** Of two versions of a place, a line or a box this many px apart is drawn in the same spot: a font's rounding, a scrollbar. */
export const DRAWN_APART_PX = 3;
/** A box scrolled this many px further in one version shows other rows there: less is a rounding, a row a line taller. */
export const SCROLLED_APART_PX = 20;
/** What is drawn at a place seen is read once it stood still this long… */
export const DRAWN_STILL_MS = 150;
/** …and no later than this: past it nothing is said. */
export const DRAWN_WAIT_MS = 1500;
/** Whether it is seen is waited for no longer: found, brought, looked at. */
export const SIGHT_WAIT_MS = 4500;
/** A press of the person in the page during a show: this long to hear what it was before the next step. */
export const SHOW_REST_MS = 600;
/** A version at rest, looked through while the step was pointed at: it is asked for the element no longer than this. */
export const SHOW_LACKING_MS = 300;

/** The replay: the session waits this much longer for a step than an agent may look for its target. */
export const REPLY_GRACE_MS = 3000;

/** The replay: a goto's page load may pass through the login form first — it gets this long. */
export const GOTO_TIMEOUT_MS = 20_000;

/**
 * The versions stand on different addresses, both drawn and nothing owed between them (Catchup): this long is left for
 * a late redirect of the other one, a timer's skew; a page still fetching or a step unanswered is waited for before it.
 */
export const APART_WAIT_MS = 2000;

/** The proxy: a page held longer than this many bytes goes out with what came so far. */
export const MAX_HTML_HELD = 1024 * 1024;

/**
 * The proxy: a page whose head is complete and whose rest is still coming after this long
 * (streaming SSR: the shell now, the suspended parts later) goes out with its head and the agent.
 */
export const HTML_WAIT_MS = 500;

// ---------- data (data/normalize.ts, data/facts.ts, data/analyze.ts) ----------
// Boundaries: src/data/{normalize,facts,analyze}.boundaries.test.ts.

/**
 * A moment this close to its capture was made «now» (a new row's createdAt, Date.now() in props)
 * and is masked; a seed's dates lie further and are compared (the demo's calc-hidden).
 */
export const NOW_WINDOW_MS = 60 * 60 * 1000;

/**
 * An epoch number (a clock reading in ms, 13 digits) is «made at the run» when it lies in the last fortnight or the next day
 * of the capture: a start time or a build stamp is read at the start of the stand, days before the page is opened, and the two
 * versions read it a moment apart. A seed's own date is not that close to the capture.
 */
export const EPOCH_PAST_MS = 14 * 24 * 60 * 60 * 1000;
/** How far ahead of the capture a clock reading is still one made at the run (an expiry a day out). */
export const EPOCH_AHEAD_MS = 24 * 60 * 60 * 1000;

/**
 * Two moments no further apart than this are one — a row made on the way of the review,
 * a time drawn at the open, a seed counted from now. The probe on real projects saw up to 136 ms; a version may
 * come a few seconds after the other. Only a moment that says its seconds: a date is compared exactly.
 */
export const MOMENT_SLACK_MS = 5000;

/** «5 minutes ago» and «6 minutes ago»: the two versions open a minute apart at most; hours and days are compared. */
export const RELATIVE_SLACK_MS = 60 * 1000;

/**
 * A started request that no answer carries after this long is not a data request (a 204, a page, an
 * asset): no more waiting for it — no data request on a real project took longer.
 */
export const GIVE_UP_MS = 10_000;

/**
 * A number at least this large (either sign) is worth matching by value alone: smaller ones are
 * counts and flags many unrelated values share.
 */
export const TELLING_NUMBER_MIN = 10;

/**
 * A string at least this long is worth matching by value alone: shorter ones are codes and flags
 * («ok», «EUR»).
 */
export const TELLING_STRING_MIN = 4;

// ---------- the rest of the thresholds that lived in their modules ----------
// Boundaries: src/rules.boundaries.test.ts (the numbers as the modules had them).

/** The step engine: how long an agent may look for a step's target. */
export const STEP_TIMEOUT_MS = 5000;
/** A command a scenario runs: a job over the review's few rows ends well within it. */
export const COMMAND_STEP_MS = 60_000;

/**
 * The proxy: a JSON answer larger than this, on the wire or decoded, is not read: its trace has no
 * shape. A bound on the keeper's time, not on its memory — the copy holds no body.
 */
export const MAX_JSON_COPY = 16 * 1024 * 1024;

/** The shape of a value read as a stream may hold this many characters at once (fields, items). */
export const MAX_STREAM_SHAPE = 1024 * 1024;

/** Values (primitives and containers) a value read as a stream keeps at most. */
export const MAX_KEPT = 50_000;

/**
 * The home page's rule: how many looks of each version's home the screen keeps — a session
 * clicks through many states of its home. Past it the oldest go first, the very first never.
 */
export const HOME_LOOKS_MAX = 32;

/**
 * How long the window that shows a review getting ready (portal/app/compare/prepare.ts) believes that an agent's explanation
 * is on the way — from the versions coming up, or from the agent's own start of the review. Nothing tells Twinfork that an
 * agent gave up, crashed or was never going to explain: past this the window says so and opens the review.
 */
export const TELLING_WAIT_MS = 10 * 60_000;

/**
 * How long an agent's turn is said to be running after the last word of it (src/portal/turns.ts). A turn the person interrupts,
 * or one an API error ends, ends without a word to Twinfork, and so does a killed session. A turn at work may be silent for
 * minutes (a long build, a large edit): shorter, and a working agent would be called idle; longer, and a dead one works on.
 */
export const AGENT_TURN_QUIET_MS = 15 * 60_000;

/**
 * How long after the known end of an agent's turn the screen says it stopped. Between two turns in a row — comments wake the
 * agent, its own background work ends — pass seconds, and the commit of a turn is seen up to some twenty seconds after it:
 * shorter, and the words would flash at the end of a turn that went well. Longer, and the person waits for nobody.
 */
export const AGENT_STOPPED_AFTER_MS = 30_000;

/**
 * The scenarios' replay command run by an agent (no terminal): how long it gives an open screen to take the run. A screen
 * takes it once both versions answer, a hidden tab a second later; one that is reloading for a new round needs longer than
 * `ACK_MS`. No screen by then — none is open.
 */
export const AGENT_SCREEN_MS = 10_000;

/** The scenarios' replay command: without an ack this long it tells the person to open the screen. */
export const ACK_MS = 2_000;

/** The scenarios' replay command: it gives up waiting for the screen after this long. */
export const SCREEN_MS = 120_000;

/** The scenarios' replay command: one long poll; the daemon answers sooner when anything changes. */
export const REPLAY_CLI_POLL_MS = 30_000;

/** The scenarios' replay hub: a long poll waits this long for a change before answering with the unchanged state. */
export const REPLAY_HUB_POLL_MS = 25_000;

/** The scenarios' replay hub: a replay is forgotten this long after it started. */
export const RUN_TTL_MS = 10 * 60_000;

/** How long a loaded document may stay without its agent's hello before the version is silent (`compare/answering.ts`). */
export const SILENT_MS = 10_000;

/**
 * A difference of a state the person left within this long of its showing may be a phase of the page, not a finding: one
 * version is a beat behind the other (e.g. a page hides its chrome for 800 ms after a key). Lived longer — it is left as is.
 */
export const PASSING_LIFE_MS = 1500;

/** How long after a state is left such a young difference is looked at again: gone from both by then — it goes too. */
export const PASSING_RECHECK_MS = 3000;

/**
 * An element drawn by a component of a file the branch changed: its own shift or size is a change from this many px, not
 * from the thresholds above (`ownGeometry`) — the branch's code moved it, it is no cascade; less is a
 * rounding of the layout.
 */
export const OWN_CODE_MIN_PX = 2;
