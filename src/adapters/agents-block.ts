// The universal adapter's text for the agent: the init writes it to .twinfork/agents-block.md for any
// agent, the Claude Code plugin gives it to a session whose person asked for a review, so nobody pastes it there.
import { fileURLToPath } from "node:url";
import { REPLY_COMMAND } from "../text/reply-command.js";

/** The text of `/twinfork-open` in the installed package, an absolute path: any agent can read it, its plugin or not. */
export const OPEN_COMMAND_FILE = fileURLToPath(
  new URL("../../adapters/claude-code/commands/twinfork-open.md", import.meta.url),
);

/**
 * The item of the reasons mode (`reasons:` of `.twinfork/config.yml`, on unless `off`): the agent tells the branch as
 * reasons (src/reasons/agent.ts). Off — the block has no such item and the plugin never asks for the file.
 */
const REASONS_ITEM = `- Tell the branch as reasons in \`.twinfork/reasons.json\` and commit it with the branch: one reason is one change the
  person accepts or rejects (a new screen, a new button, a changed rule). For each reason name its code by file and the
  branch's lines — the code that carries the meaning (\`"role": "main"\`) and what it only needs (a type member, a list entry, a
  \`case\`, a title: \`"role": "supporting"\`), tests as \`"role": "test"\`; every changed line of the branch belongs to a reason.
  Code that only opens a way to other code (an \`export\`, an import, a registration) belongs to the reason of the code that
  uses it, not of the code it exports.
  A new feature — a thing the app had none of before (a new screen, a new mode, a new exercise) — is one reason with
  \`parts\`, not a reason per piece of it: each part is what the person sees apart (a screen of it, a button, a rule that
  shows), with its own \`code\` and its place — \`look\` when it is on the screen the reason's steps end on, a \`scenario\` of
  its own when it is elsewhere. The person takes the feature whole as a first version, or part by part. A change to what
  was there before is a reason of its own, even when the feature needs it.
  A block of a screen replaced by another — not edited: what the person sees there now is something else — has \`parts\` too:
  what stands there now, each thing with its own \`look\` on that screen, from the large to the small, and what is gone when
  nothing took its place. Name a part by what it is to the person ("the pot in the middle"), never by its tag or file.
  Each reason, and each part, also has \`decisions\` — what the person did not decide and could want to know about before
  accepting. Two kinds: a thing nobody asked for, the ask would be met without it; and a choice — the ask needed some answer
  here and you picked it: a number, a threshold, a limit, a default, an order, a rule of who or what is counted; or a thing
  that was there before and is gone or works otherwise. Only what a person using the app would meet; not style, names of
  functions, file layout, tests. One decision a line, the most important first, at most 14 words, in the app's words. Name
  the value itself: "shows at most 8 items", not "limits the list". \`code\` — the lines that hold it, as a reason's; none
  when the thing is gone and no line says so:
  \`"decisions": [{ "what": "shows at most 8 items", "code": [{ "file": "src/a.ts", "lines": "14" }] }]\`.
  A decision of a part stands with the part, not with the reason too. Decided nothing — no \`decisions\`.
  Then run the app, walk to the reason yourself from its first screen and write the steps you took as its \`scenario\` (the
  scenario steps below; where the change needs an input — a mask, a limit — the value that shows it), ending where the change
  is to be seen, and \`look\` — the element to look at there, named so that it is the only one on that screen: if its words are
  also another element's there (a tab and a heading, a button and a title), name it by its \`testid\` or inside its block
  (\`within\`). Name an element in a step or a \`look\` only by words that stay as they are when the app is used — never a
  counter, a score, a progress, a time or a date: if its whole name carries them, name it by a heading inside it
  (\`within\`) or by its \`testid\`. \`"screen"\` in every \`scenario\`, a part's too, says whose screen the steps end on, by the diff: \`"new"\` — the diff
  adds that page or screen whole; \`"changed"\` — the app had it, even when everything on it is different now (a search, a filter,
  a default, other data): the person sees both versions side by side, and a new screen alone. The review is signed in as a user
  made for it. Where only somebody who is not signed in sees the change (the first screen, a registration, a sign-in, a greeting
  of guests), put \`"signedOut": true\` in that \`scenario\`: it is shown logged out, on data without that user.
  Where the change is a line a service prints (its stdout or stderr) and no page shows it, end the steps at the one that makes it print, and put
  \`"log": "Payment sent"\` in that \`scenario\` in place of \`look\`: words of the line, the same in every run — no number, id or time.
  Twinfork reads what both versions printed at the last step and shows it under the pages, if they differ in the lines with these words:
  \`{ "version": 1, "reasons": [{ "name": "<in the app's words>", "what": "<one sentence>", "where": "<how to get there>",
  "code": [{ "file": "src/a.ts", "lines": "12-30", "role": "main" }], "scenario": { "start": "/", "steps": [...], "look": {...}, "screen": "changed" } }] }\`;
  a reason with parts: \`"parts": [{ "name": "…", "what": "…", "code": [...], "look": {...} }, { "name": "…", "code": [...],
  "scenario": { "start": "/", "steps": [...], "look": {...}, "screen": "new" } }]\` — its own \`code\` then only what no part owns.
  Where the two versions do not say by themselves which element is which — a heading that got other words; several alike (a menu
  button in every row) when the branch added, moved or took out one of them — say it beside \`reasons\`, once for the branch:
  \`"same": [{ "base": { "role": "heading", "text": "By day" }, "branch": { "role": "heading", "text": "By category" } }]\`. Name both
  as in a step, one of several alike inside its block (\`within\`) or by its place among them (\`nth\`, from 0). A click is repeated
  on, and the change is shown beside, the element you named. One and the same name in both versions needs no pair.
  A reason is either seen or read, never both. What no scenario can show (“Cannot be shown” below says when that is) is a
  reason of its own — not a part of a reason with steps, nor lines among its \`code\` — with \`cannot\` in place of \`scenario\`:
  \`"cannot": { "why": "outside-answer", "before": "a failed charge was dropped", "after": "it is tried again, three times at most",
  "test": "payment.test.ts › failed charge" }\`.
  One change often has both: a message that comes up is seen, the timer that takes it away is not. The lines nobody can see are such
  a reason, the rest stays with its steps.
  Every part has a way to it. When the reason has no steps of its own, each part needs a \`scenario\`; a part with neither \`look\` nor
  steps opens nothing, and the person is offered to ask you for them.
  Twinfork compares words, places, sizes, colours and fonts. A shadow, a gradient, opacity, a picture, \`::before\` and \`::after\` it
  does not: of such a change say in \`what\` what looks otherwise, and name in \`look\` the very element that has it — the person sees
  it there in both versions, side by side and enlarged. What is drawn in a canvas or a frame it does not read either: name the
  canvas or the frame, and end the steps where the change is in view.
  A refactoring is a reason of its own too, with neither steps nor \`cannot\`: its tests speak for it.
  Twinfork checks that every piece of the diff is in a reason and plays each scenario in both versions; past the step whose
  element base lacks, it goes on in the branch alone. Before you commit it, run \`npx --no-install twinfork replay --reasons\`
  with the review open: it names the changed lines no reason has and plays each reason's steps in the review exactly as the
  person's button will — fix every step it stops on (your own browser may find a button by a part of its name; the review
  does not) — and looks where the steps end for each \`look\`, the reason's and its parts': fix every one it does not find, the
  person cannot open that part. It also names the reasons with no steps: give them steps; only a refactoring stays so.
`;

/** Who plays the agent's scenarios: the review by itself on opening — not on a branch told as reasons (useAgentAutoplay.ts). */
const PLAYED = `when the review opens,
  Twinfork plays it by itself in both versions and stands on its last step`;
const PLAYED_WITH_REASONS = `when the review opens
  on a branch not told by \`.twinfork/reasons.json\`, Twinfork plays it by itself in both versions and stands on its last
  step (on a told branch “Play all” does)`;

/** Only the card of a change asks the person before a command runs: with no reasons there is no such step. */
const COMMAND_STEP = `  A job a schedule or a terminal starts takes a \`command\` step in the \`scenario\` of its reason in \`.twinfork/reasons.json\`, and a \`goto\` after it to a
  page that shows what the job did: \`{ "type": "command", "run": "npm run pay:approved", "cwd": "apps/api", "when": "every night at 3:00" }\`.
  Twinfork runs it in the folder of each version, on that version's own database, once the person allowed it in the card; \`when\` — when
  the app itself runs it, in plain words after “it runs”. Name a command the project has: one that does the job once and ends within a
  minute. Give \`look\`: the place that differs after it. Rows the job needs go into a \`data\` step before it. \`twinfork replay\` does not play such a way: check it by running the command yourself.
`;

/**
 * A block for the project's CLAUDE.md / AGENTS.md. Twinfork never edits those files itself
 * (it writes only to .twinfork/): the person pastes the block, or an agent's plugin hands it over.
 */
export const agentsBlock = ({ reasons }: { reasons: boolean }): string => `## Review in Twinfork

Twinfork compares a branch with main as two running apps, element by element, in a browser.

**Only in a chat where the person asked for it.** They said so in this very chat, or answered yes to the question below: then
the rules under it hold for the branch they asked about. In any other chat do nothing of them: start no review, write
nothing into \`.twinfork/\`, change no way of working for it. A review asked for in another chat is not this chat's. If the person
stopped a review, do not start it again until they ask.
When a change you made can be seen on a screen of the app and nobody spoke of Twinfork, you may ask once in a chat: “Show before
and after in Twinfork?” No, or no answer — do not ask again. When the review they asked for is over (merged, stopped) and you
made such a change since, you may ask once more: “Open a review in Twinfork again?” A change of the server, of sign-in, of
tests, a refactoring, a question — do not ask at all. With the Claude Code plugin do not ask by yourself: the plugin tells you when.

Once they asked, to keep the list of changes accurate:

- Work on a branch, never on the main branch: Twinfork compares a branch with main, and work on main is shown nowhere.
  If this folder is on the main branch, create a branch before the first edit: \`git switch -c <short-name-of-the-work>\`.
- When the person asks for something new and the branch already has work this chat did not do, ask them once, before the
  first edit, where to do it: \`npx --no-install twinfork branch\` says what the branch has and how to ask. On a branch of its
  own (\`npx --no-install twinfork branch <short-name-of-the-work>\`, never \`git switch -c\` here) the review shows the new
  work alone, next to what the person sees now; in the same branch it joins the earlier work in one list.
- When the code of a change is done, start its review before you write the files below:
  \`npx --no-install twinfork review${reasons ? " --reasons-follow" : ""}\`${reasons ? " (the flag says that your reasons come next: the review waits for them)" : ""}.
  It starts both versions and, once they are up, prints the review's address: show it to the person then (in the Claude
  desktop app open it in the Browser pane with preview_start). The page shows what is still being prepared and how to open the review.
  Run it when the code is done, not after each edit: it brings the review to your code once a turn. What you change after that
  waits for the person: a line over the pages offers it, and they move to it with “Show latest”.
- The review shows pages behind a sign-in only when \`login:\` in \`.twinfork/config.yml\` names a user. If it is \`null\` and the
  pages you changed need a sign-in, both versions stop at the sign-in page and your change is not shown: once the review is
  up, do «When the app is behind a sign-in» of the plugin's \`/twinfork-open\` (the file \`adapters/claude-code/commands/twinfork-open.md\`
  in the Twinfork package; \`npx --no-install twinfork plugin\` prints the package's folder).
- Of \`.twinfork/\`, commit with a change only what this block asks for: \`intent.md\`,${reasons ? " `reasons.json`," : ""} \`scenarios/\` and your
  answers (\`state.json\`). The rest there — \`config.yml\`, a script it runs (\`test-user.*\`), \`agents-block.md\` — is how the
  project is started, not a part of your change: local files of the main folder, out of git. Never add them to the branch;
  they are read from the main folder for every branch.
- Put \`data-testid\` on meaningful interactive elements and blocks: buttons, form fields,
  navigation links, cards and list rows, modal dialogs. Name them by meaning
  (\`task-submit\`, \`task-card\`), stable, without numbers or random parts.
  Do not change or remove existing \`data-testid\` without need: they identify an element
  in both versions.
- Do not use generated ids (\`useId\`, uuid) as the only anchor for tests and styles.
- Describe the branch intent in \`.twinfork/intent.md\` and commit it with the branch (create the file if it is not there):
  sections \`## What changes\` and \`## What must not change\`. Twinfork quotes it in the comments it sends back.
${reasons ? REASONS_ITEM : ""}- For every visible change that takes steps to reach (open a modal, go through a form step,
  pick a tab), write a scenario \`.twinfork/scenarios/<name>.json\` — ${reasons ? PLAYED_WITH_REASONS : PLAYED}, so end it on the change:
  \`{ "version": 1, "name": "<name>", "start": "/path", "source": "agent", "steps": [...] }\`.
  Steps: \`{ "type": "click", "target": {...} }\` (\`"count": 2\` — a double click; \`"at": { "x": 0.9, "y": 0.5 }\` — a
  point as shares of the element), \`{ "type": "input", "target": {...}, "value": "…" }\` (a field; a \`<select>\` takes the
  option's value or label), \`{ "type": "keys", "target": {...}, "keys": [{ "text": "…" }, { "key": "ArrowLeft", "shift": true }] }\`
  (an editor — CodeMirror, ProseMirror, a contenteditable block — takes \`keys\`, never \`input\`; Shift with arrows selects),
  \`{ "type": "key", "key": "Escape" }\`, \`{ "type": "drag", "target": {...}, "to": {...} }\`,
  \`{ "type": "hover", "target": {...} }\` (the pointer comes over the element and stays: a hint, a menu or a look the app
  draws only under it; when the app draws it after a delay, add a \`wait\` for it),
  \`{ "type": "scroll", "target": {...}, "offset": 0 }\`, \`{ "type": "goto", "path": "/…" }\`,
  \`{ "type": "wait", "target": {...} }\` or \`{ "type": "wait", "ms": 500 }\`,
  \`{ "type": "answer", "path": "/api/projects", "state": "empty" }\` — to reach a state that is hard
  to get (an empty list, a server error, a long list) the proxies of both versions answer that API
  request alike (\`"state"\`: \`empty\`, \`error\`, \`many\`; \`"method"\` is GET when absent; \`:name\` or \`*\`
  in the path is one segment; \`real\` lifts the answer, path \`*\` with \`real\` lifts all) until the
  scenario ends; API items of those requests are not compared meanwhile.
  The target is by the element's traits, not coordinates: \`{ "testid": "task-submit" }\`, \`{ "id": "sd_source" }\`,
  \`{ "name": "title" }\`, \`{ "role": "button", "text": "Save" }\` (\`text\` is the element's whole own text or its accessible
  name — \`aria-label\`, \`title\`, its label — as it reads, never a part of it); an element with none of these — by \`tag\` and \`nth\` (0-based among the
  matches) inside an ancestor that has them: \`{ "tag": "button", "nth": 2, "within": { "testid": "toolbar" } }\`.
  The versions are replayed in frames as narrow as about 900 px (the width follows the person's window): a menu the
  site folds at that width must be opened the narrow way, or the step finds its element hidden. A step whose element only the branch has (the new button, the
  new option) is where the scenario reaches the change: base stops there, and that is the change, not a failure.
  Do not record the login — the test user from the config does it; do not write passwords into scenarios.
- Every change of behaviour the person cannot see on the page the review opens on — a rule on the server, a rounding, a
  limit no row of the seed reaches, a state behind steps — needs a case that shows it, or the person cannot accept
  it: a scenario that reaches it. Its steps go there; a \`data\` step puts the rows it takes into the database of each version —
  \`{ "type": "data", "table": "expenses", "rows": [{ "id": "case-1", "amount_cents": 380, "status": "approved" }] }\`
  (columns by their names in the database; one left out takes its default; only Twinfork's own copies of the database get
  them) —, an \`answer\` step gives the server's answer it needs, and it ends on the page where the two versions differ.
  A case the app's own form does not let through — what another client sends, a value the form refuses, an endpoint no page
  calls — takes a \`request\` step: \`{ "type": "request", "method": "POST", "path": "/api/expenses", "body": { "amount_cents": -5 } }\`
  goes to the server of each version past the page, and Twinfork shows how the two answers differ. \`"method"\` is GET when
  absent; \`"body"\` is sent as JSON, a string as it is; it goes with the test user's cookie session and only to the app itself
  (the path starts with \`/\`). Use it only when no click or input makes the server do the same; if a page shows its result,
  add a \`goto\` to that page after it.
  A page that shows something by today's date (a deadline that has passed, “Upcoming”) takes a \`date\` step and a \`goto\` after it:
  \`{ "type": "date", "date": "2026-03-01" }\` (or \`"2026-03-01T23:55"\`) — the pages of both versions opened from then on live on
  that day. Only the page's own clock moves: what the server or the database counts by today's date does not. For those put a
  date into the rows of a \`data\` step.
${reasons ? COMMAND_STEP : ""}  A scenario whose steps never run the changed code proves nothing: Twinfork says so and asks for another.
- “Cannot be shown” is the last answer, never the short way: write the scenario first — the steps to the change, a \`data\` step
  for the rows, an \`answer\` step for what the server says, a \`request\` step past the form${reasons ? ", a `command` step for a job" : ""} — and say it only when one of these
  stands in the way: \`clock\` (the server or the database reads today's date or the time itself, or it waits for a long timer, and neither a step that sets the date nor a date in a row brings it about), \`outside-answer\` (the
  server needs a real answer of an outside service), \`not-a-person\` (nobody can start it by hand: no request and no command of the project runs it, or its command does not end),
  \`two-people\` (it takes two people at the same moment), \`goes-out\` (its result leaves the app: an email, a call to a
  service), \`log\` (its only result is a line in a log that no service prints: a file, an outside service, the output of a command), \`device\` (it needs another device or browser), \`production\` (it runs
  only in production), \`load\` (it shows only under load).
  There is no “other”: rows that are missing, a state that is long to reach, a refactoring are none of these.
  With it say \`before\` — what the app did — and \`after\` — what it does now, both in the app's words, and name a \`test\` that
  fails on the base version and passes on the branch (write it if there is none): Twinfork runs the tests on both and tells the
  person whether yours holds. “Safe”, “small”, “only a refactoring” prove nothing. Each such change stands before the person in
  a list of its own, with your words: they read it, and send it back when a scenario could have shown it.
- A refactoring — code changed, nothing changes for anybody — is proved by tests, not by words: a test that reaches the
  changed code (imports its file) and gives the same results on the base version as on the branch. Twinfork runs the tests of
  both versions on both codes, test by test; a new test that fails on base pins a change of behaviour, and that one needs a
  scenario. Keep the two apart: a change of behaviour is not told inside a refactoring. A line under
  \`## Refactoring\` in \`.twinfork/intent.md\` — the file and line, then why
  (\`\` - \`apps/api/src/money.ts:38\` — one rounding helper instead of three \`\`) — tells the person why; it proves nothing, and a
  difference Twinfork finds says it did not hold.
- Review comments arrive as \`.twinfork/feedback.md\` in this branch. Work through it item by
  item and answer with the ready command from the item's “Commands” line (the id in it is
  already shell-quoted): \`${REPLY_COMMAND} <id> taken\` before the change,
  \`${REPLY_COMMAND} <id> done "what changed"\` after, for a question —
  \`${REPLY_COMMAND} <id> answer "the answer"\` (do not touch code). Leave “Accepted” alone.
  The person asks to show or explain several changes with one press, and each comes as a comment of its own: answer every one by
  its own id. Add the scenario (for a refactoring, the test) and answer \`done\`; when no scenario can show it —
  \`${REPLY_COMMAND} <id> cannot outside-answer --before "a failed charge was dropped" --after "it is tried again" --test "payment.test.ts › failed charge"\`.${
    reasons
      ? `
  A comment on a reason of \`.twinfork/reasons.json\` is answered there: put its \`scenario\` or its \`cannot\` into the reason, then \`done\`.`
      : ""
  }
  “Take it out” is an order: put exactly the lines it names back as in base, touch nothing else; if another change needs them,
  leave them and answer which one. Of a decision of yours it means: make that one thing as in base, the rest of the change stays.
  Commit your changes with \`.twinfork/state.json\`; do not edit that file by hand.
`;

/** The block of a project in the reasons mode — the default. */
export const AGENTS_BLOCK = agentsBlock({ reasons: true });
