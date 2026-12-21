// The universal adapter's text for the agent: the init writes it to .twinfork/agents-block.md for any
// agent, the Claude Code plugin gives it to every session (SessionStart), so nobody pastes it there.
import { REPLY_COMMAND } from "../text/reply-command.js";

/**
 * A block for the project's CLAUDE.md / AGENTS.md. Twinfork never edits those files itself
 * (it writes only to .twinfork/): the person pastes the block, or an agent's plugin hands it over.
 */
export const AGENTS_BLOCK = `## Review in Twinfork

This branch is reviewed in Twinfork: base and branch are compared element by element in a browser.
To keep the list of changes accurate:

- Put \`data-testid\` on meaningful interactive elements and blocks: buttons, form fields,
  navigation links, cards and list rows, modal dialogs. Name them by meaning
  (\`task-submit\`, \`task-card\`), stable, without numbers or random parts.
  Do not change or remove existing \`data-testid\` without need: they identify an element
  in both versions.
- Do not use generated ids (\`useId\`, uuid) as the only anchor for tests and styles.
- Describe the branch intent in \`.twinfork/intent.md\` and commit it with the branch (create the file if it is not there):
  sections \`## What changes\` and \`## What must not change\`. Twinfork quotes it in the comments it sends back.
- For every visible change that takes steps to reach (open a modal, go through a form step,
  pick a tab), write a scenario \`.twinfork/scenarios/<name>.json\` — when the review opens,
  Twinfork plays it by itself in both versions and stands on its last step, so end it on the change:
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
  Commit your changes with \`.twinfork/state.json\`; do not edit that file by hand.
`;
