// The universal adapter's text for the agent: the init writes it to .twinfork/agents-block.md for any
// agent, the Claude Code plugin gives it to every session (SessionStart), so nobody pastes it there.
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
  (\`within\`) or by its \`testid\`:
  \`{ "version": 1, "reasons": [{ "name": "<in the app's words>", "what": "<one sentence>", "where": "<how to get there>",
  "code": [{ "file": "src/a.ts", "lines": "12-30", "role": "main" }], "scenario": { "start": "/", "steps": [...], "look": {...} } }] }\`;
  a reason with parts: \`"parts": [{ "name": "…", "what": "…", "code": [...], "look": {...} }, { "name": "…", "code": [...],
  "scenario": { "start": "/", "steps": [...], "look": {...} } }]\` — its own \`code\` then only what no part owns.
  Twinfork checks that every piece of the diff is in a reason and plays each scenario in both versions; past the step whose
  element base lacks, it goes on in the branch alone. Before you commit it, run \`npx --no-install twinfork replay --reasons\`
  with the review open: it names the changed lines no reason has and plays each reason's steps in the review exactly as the
  person's button will — fix every step it stops on (your own browser may find a button by a part of its name; the review
  does not) — and looks where the steps end for each \`look\`, the reason's and its parts': fix every one it does not find, the
  person cannot open that part.
`;

/** Who plays the agent's scenarios: the review by itself on opening — not on a branch told as reasons (useAgentAutoplay.ts). */
const PLAYED = `when the review opens,
  Twinfork plays it by itself in both versions and stands on its last step`;
const PLAYED_WITH_REASONS = `when the review opens
  on a branch not told by \`.twinfork/reasons.json\`, Twinfork plays it by itself in both versions and stands on its last
  step (on a told branch “Play all” does)`;

/**
 * A block for the project's CLAUDE.md / AGENTS.md. Twinfork never edits those files itself
 * (it writes only to .twinfork/): the person pastes the block, or an agent's plugin hands it over.
 */
export const agentsBlock = ({ reasons }: { reasons: boolean }): string => `## Review in Twinfork

This branch is reviewed in Twinfork: base and branch are compared element by element in a browser.
To keep the list of changes accurate:

- Work on a branch, never on the main branch: Twinfork compares a branch with main, and work on main is shown nowhere.
  If this folder is on the main branch, create a branch before the first edit: \`git switch -c <short-name-of-the-work>\`.
- When the code of a change is done, start its review before you write the files below:
  \`npx --no-install twinfork review${reasons ? " --reasons-follow" : ""}\`${reasons ? " (the flag says that your reasons come next: the review waits for them)" : ""}.
  It starts both versions and, once they are up, prints the review's address: show it to the person then (in the Claude
  desktop app open it in the Browser pane with preview_start). The page shows what is still being prepared and how to open the review.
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
  limit no row of the seed reaches, a state behind steps — needs a case that shows it, or the person cannot accept it as
  seen: a scenario that reaches it. Its steps go there; a \`data\` step puts the rows it takes into the database of each version —
  \`{ "type": "data", "table": "expenses", "rows": [{ "id": "case-1", "amount_cents": 380, "status": "approved" }] }\`
  (columns by their names in the database; one left out takes its default; only Twinfork's own copies of the database get
  them) —, an \`answer\` step gives the server's answer it needs, and it ends on the page where the two versions differ.
  A scenario whose steps never run the changed code proves nothing: Twinfork says so and asks for another.
- A refactoring — code changed, nothing changes for anybody — is proved by tests, not by words: a test that reaches the
  changed code (imports its file) and gives the same results on the base version as on the branch. Twinfork runs the tests of
  both versions on both codes, test by test; a new test that fails on base pins a change of behaviour, and that one needs a
  scenario. A line under \`## Refactoring\` in \`.twinfork/intent.md\` — the file and line, then why
  (\`\` - \`apps/api/src/money.ts:38\` — one rounding helper instead of three \`\`) — tells the person why; it proves nothing, and a
  difference Twinfork finds says it did not hold.
- Review comments arrive as \`.twinfork/feedback.md\` in this branch. Work through it item by
  item and answer with the ready command from the item's “Commands” line (the id in it is
  already shell-quoted): \`${REPLY_COMMAND} <id> taken\` before the change,
  \`${REPLY_COMMAND} <id> done "what changed"\` after, for a question —
  \`${REPLY_COMMAND} <id> answer "the answer"\` (do not touch code). Leave “Accepted” alone.
  “Take it out” is an order: put exactly the lines it names back as in base, touch nothing else; if another change needs them,
  leave them and answer which one. Of a decision of yours it means: make that one thing as in base, the rest of the change stays.
  Commit your changes with \`.twinfork/state.json\`; do not edit that file by hand.
`;

/** The block of a project in the reasons mode — the default. */
export const AGENTS_BLOCK = agentsBlock({ reasons: true });
