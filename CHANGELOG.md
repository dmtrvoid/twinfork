# Changelog

All notable changes to Twinfork are listed here. Pre-release versions are named exactly
(`npx twinfork@0.1.0-beta.7`); a range such as `^0.1.0` does not pick them.

## Unreleased

## 0.1.0-beta.7 — 2026-12-28

### Changed

- **If you pasted Twinfork's block into `AGENTS.md` or `CLAUDE.md`, replace it with the new one.** It tells your agent how to use what is new
  below.
- **The project's tests now run with no `test:` line in the config. To keep them from running, write `test: null` in
  `.twinfork/config.yml`.** Twinfork runs the `test` script of `package.json` on the branch and on base, to prove a refactoring.
- **A click on the page is Twinfork's; to use the site, hold ⌘ (Ctrl off a Mac) or press “Use the site”.** The page frames only the change
  you are on; click past it to see them all.

### Added

- **More kinds of changes can be shown:** what appears under the mouse, on a certain date, after a nightly job, in a service's log, or only
  to a guest. You are asked once before a job runs; what it sends outside goes out for real.
- **Apps with no password form are reviewed signed in.** Your agent makes the test user's session through the project's own code; where it
  cannot, “Sign in myself” lets you do it in a window of its own.

### Fixed

- **A change is shown, and can be accepted, only where the two versions differ.** Otherwise the card says “Did not reach it”.
- **Fewer changes are missed:** a press that opens another page in the branch alone, what the server answers to a page a scenario opens, a
  block laid out another way.
- **Showing a change is smooth and alike each time.** There is no white page between steps, both versions start with a clean browser, and the
  lens stays on the change you opened.

## 0.1.0-beta.6 — 2026-12-27

### Changed

- **If your app's server works with Google Sheets, the review no longer starts it. When the table is a test one or the server only
  reads it, add `serverSheets: allow` to `.twinfork/config.yml`.** Pages of a review do not write to Google Sheets either.
- **If you pasted Twinfork's block into `AGENTS.md` or `CLAUDE.md`, replace it with the new one.** Twinfork now starts nothing in a chat
  where you did not ask for a review: say “show it in Twinfork” or use `/twinfork-open`.
- **If signing in fails in a review of an app that checks its own address (403, or the form again), replace `{{app.url}}` in that address
  (`APP_URL`, `NEXTAUTH_URL` and the like) in `.twinfork/config.yml`** with the one you open the app at, and set that service's `userPort`
  to its port. New configs are written this way, and a slow sign-in is now waited for.
- **You accept one by one only what you saw.** What is the same in both versions stands in “Nothing differs” and takes one accept; what
  cannot be shown is for you to read, with the agent's reason. “Accept without seeing” is gone. The head and the merge dialog say
  what is left: to show, to accept, to read.
- **The version you are looking at no longer changes under you.** A line over the pages says when the branch has moved, and “Show latest”
  takes you there; the agent does it at most once a turn. After a merge both versions stop by themselves.

### Added

- **A new request can have a branch and a review of its own before the earlier work is merged.** In a chat with a review the agent
  asks where to do it, and the new review lists only what the request changed (`twinfork branch <name>`).
- **More changes open by themselves, and this is checked before Twinfork says “ready”.** Actions that work once (pay, archive, delete)
  can be shown again, a scenario can send a request to the server directly, and pages are found in SvelteKit, Nuxt, Remix, TanStack
  Router and plain HTML sites. `npx twinfork init --check` tells whether your app starts with the config.

### Fixed

- **What the review says is truer.** A change is not “shown” while “Before” stands on another page or when the difference is not its own,
  tests confirm a refactoring only when they pass on the base branch too, and pages no longer stay blank for minutes under load.

## 0.1.0-beta.5 — 2026-12-26

### Changed

- **If the project names only half of its database address (`DB_HOST=localhost` with no port) and the config has `database: null`,
  the review now stops: add what it says to `.twinfork/config.yml`.** Before, `migrate` and `seed` could run in your own database.
- **`.twinfork/` is local to your main folder and out of git now. To share the config with a team, commit it yourself:
  `git add -f .twinfork/config.yml`.**
- **A branch its agent explained is one list of changes, and Twinfork shows where each one is**: only its place stays sharp in both
  versions, “Show the way” goes there step by step, and a change you cannot see is not counted as shown. The two versions stand
  side by side unless a page is new or removed.

### Added

- **Talk to the agent about a change.** Comment on it or on lines of its code (“Take it out”, “Why this way?”) and read the answer in
  the same place. The review shows how far the agent is, and says when it stopped without answering.
- A change opens from the page (click its number, or ⌘/Ctrl + click its outline), and D shows its code under the site.
- `twinfork reset` removes Twinfork from a repository. It lists what goes and asks first.

### Fixed

- **Merging.** Work you accepted before it was committed can be committed from the merge dialog; “Merge into main” no longer needs
  main checked out (git 2.38 or newer), and the agent is told about it. A decision in your name is no longer taken from the file
  the agent writes.
- **Starting a project.** Both databases start as one, a review can make its own user for the sign-in (`login.create`), and first
  run copes better with `Procfile.dev`, the project's pnpm and committed `.env` files. When the project itself does not start, the
  review says so and gives your agent a prompt.

## 0.1.0-beta.4 — 2026-12-21

### Changed

- **If a script merges with `twinfork merge`, it is now refused while a change was accepted without being seen: look at it in
  the portal, or pass `--force`.** Accepting a change nobody saw is an act of its own, “Accept without seeing”. The panel, the
  merge dialog and `twinfork status` count such changes apart and name them.
- **The list is the branch's changes, read from its diff, and no longer the differences of the open page.** One change in the
  code is one item, however many pages it shows on, and all of them are there before a page is opened. What differs on
  screen stands inside the change it comes from; tests, comments and types are one folded line. A review begun on an earlier
  version opens with the new list: a change stays accepted only if everything it was seen by was.
- J, or a click on a card, takes you to the change: its page opens in both versions, the page glides to it and the lens opens
  under it. The lens frames what was added or removed and names the neighbours that moved. While it is open, the page
  above it is a picture; a click there brings the live page back.
- A phone's app opens on a phone by itself (iPhone 15), with “Show desktop” to take it back. On a phone's or a tablet's screen a
  finger is drawn instead of a mouse, in both versions at once.

### Added

- **Twinfork looks for a change you have not seen.** In hidden frames of both versions it opens the records it knows from links
  and presses the app's buttons, then takes you to where the change shows: a page, a dialog, a tab, a screen only the branch
  has. Requests that would write are stopped there; a button that writes, asks to confirm or opens another page is left to you. What it
  presses, and what its rules do not stop, is in `docs/SECURITY.md`.
- **A change that still shows nowhere has a next step.** Tests that reach the code and give the same results in both versions
  confirm a refactoring. Otherwise the card asks the agent for a scenario, or shows how to connect one and lets you record the
  way. A scenario can now add the rows it needs to the database of each version: its `data` step.

### Fixed

- Your actions reach the other version more surely: a press and drag of any length (painting cells, a slider, drawing) goes along
  the same way, text typed into a plain field shows in the other version as you type it, and text typed right after a click
  into an editor lands in the same line.
- An accepted change stays accepted while its own lines are the same: another change's result on its screen no longer opens it again.
- **Apps with a sign-in.** An app that shows its pages to guests is signed in to as well: Twinfork opens the page of `login.path`
  itself and comes back to the page you were on; `/#/login` works too. “You are logged in” is said only when both versions are, and
  a sign-in that failed is said on every page, with “Retry login”. The first page after it is compared by its API answers. The
  pages Twinfork opens out of sight are signed in when the app keeps its sign-in in `localStorage` or `sessionStorage`.
- **Differences only the server's answer shows.** One is tied to the change that makes it, through a router mounted in another
  file and the constants a handler reads; when the code does not tell, the card says “may come from”. It no longer counts as
  having seen a change that draws something on the page, “No difference found” no longer stands above it, and the way to it ends
  with what the server answered. The cause of a changed number is found every time you open the review.
- Fewer false differences: the words a router says to a screen reader, a chart both versions draw the same, the colour of an icon
  while it is changing, and the queries of a page Twinfork opened by itself. The search by clicks no longer takes one version
  still loading for a change. A change found earlier no longer drops out of the review when you leave its page or press Stop.

## 0.1.0-beta.3 — 2026-12-15

### Changed

- **If a script merges with `twinfork merge`, expect more refusals: decide in the portal first, or pass `--force`.** Files
  accepted without viewing, and changed lines a preview cannot prove (touch, a phone, another browser, a timer), now hold
  the merge. The portal names them, and “Merge anyway” stays grey until you tick “I checked these N myself”. “Ready to
  merge” now means the same in the panel, the merge dialog, the list of reviews, `twinfork status` and the merge itself.
- Colours and fonts are compared: an element whose own text colour, background, border or font changed is an item, with a
  dot of the old colour and one of the new. Before, a restyled page could say “Nothing differs on this page”.
- The selected item is easier to find and judge: everything round it is dimmed, the lens opens where the element stands
  and fits its size, “Comment” opens inside the item's card, and the toolbar says its icons in words.

### Added

- Twinfork leads you to the change. When the open page has no difference, the middle of the screen says so and offers the
  pages that have one. A scenario the agent left in `.twinfork/scenarios/` plays by itself when the review opens. An item
  in a closed tab, a dialog or a popover opens it in both versions when you pick it, and a change only a state shows
  (hover, enabled, dark) opens in the lens in that state.
- Both versions follow more of what you do: typing, an editor's shortcuts and the page's own keys now repeat as clicks do.
  Zoom them together (25–400 %, ⌘ + / ⌘ −, pinch), pick the window the site sees — a laptop, a desktop, a phone, a tablet
  or your own size — and reload both with ↻.
- `npx twinfork update` installs the latest version; Twinfork looks for one once a day (`TWINFORK_NO_UPDATE_CHECK=1` turns
  that off). “Start over…” begins a review again, databases included. When a version does not come up, or its first page
  fails, the screen has a ready message for the agent.

### Fixed

- More apps can be reviewed: with a Service Worker, a strict Content-Security-Policy (nonce), SvelteKit, Vue Router and
  Nuxt, a sign-in form the server takes by POST or with a password alone, and a request that stays open (a chat, a game).
- Fewer false differences: a renamed heading is one item, not the block under it removed and added; values the server
  makes anew, session tokens and render times are set aside; and clicks on icon buttons, Radix tabs, comboboxes and
  renamed buttons repeat in the other version instead of parting the two.

## 0.1.0-beta.2 — 2026-12-09

### Added

- A second licence to choose: the PolyForm Free Trial License 1.0.0 ([LICENSE-FREE-TRIAL](LICENSE-FREE-TRIAL)). You,
  or your company, may try Twinfork on work projects too for less than 32 consecutive calendar days, without a
  commercial licence. The PolyForm Noncommercial License 1.0.0 stays as it was.

### Changed

- When one version does not follow the other, the lagging frame shows one card with a way out (“or reload both
  pages”) instead of a line over the list. A click on an element only the branch has is labelled on the branch's page
  as new in the branch, and its step stays in the list.
- The comment box: a click on its title puts the focus in the field, A / U / R do not decide while it is open, and
  “Make it a fix” is kept when you save and send.

### Fixed

- Fewer false differences: generated ids, the press state of a clicked control, clock readings and lockfile-only
  version changes are no longer reported as changes of the page, and a click is mirrored more truthfully between the
  two versions.
- Data items name only real places in the code: an added or removed member of an exported type is an edit of the API,
  and an imports-only change no longer drops its item.
- An accepted item stays accepted when the branch drops one of the values it showed (`git reset --hard`, a revert).
- A page the branch did not draw (blank, crashed on render) shows none of its files as compared: they stay “not
  checked” with a link to the page.

## 0.1.0-beta.1 — 2026-12-07

The first version.

- Starts two isolated versions of the app in the repository under review: the point the branch left from
  (base) and the branch, each in its own git worktree with its own Postgres server and its own backend and
  frontend on their own ports.
- Shows them in two overlaid iframes with an instant switch, or side by side, with a mirrored cursor:
  what you do in one version repeats in the other.
- Gathers the differences of the interface and of the backend's behaviour (API calls, database) into a list
  of items; the value item traces a difference to its root cause.
- You accept the items one by one and leave comments; comments go back to the agent (`feedback.md`, the
  Claude Code plugin); the review ends with one decision: merge or discard.
- When the agent answers a comment “done”, the item is yours to decide again: it is back under “Decide”, first, with
  the agent's answer and what the item was before and is now; a line over the list and a tag over the frames say the
  agent's turn is over.
- A site of plain files (an `index.html` and no server) is reviewed as it is: `init` finds it and Twinfork
  serves the folder itself (`static` in `.twinfork/config.yml`).
- Work not committed is reviewed too: the review panel names uncommitted edits within seconds (“Not committed:
  index.html changed · 12 s ago”), “Show latest” takes a snapshot of the folder, “Always show latest” follows the
  edits once they are quiet.
- Recorded scenarios (`twinfork replay`), the “Branches” screen with a review of any local branch, and tasks
  taken from Drawbridge and Agentation into the normal review.
- `twinfork init` detects a Node project and writes `.twinfork/config.yml`.

Beta: macOS, Node 22+ and git.

Licensed under the PolyForm Noncommercial License 1.0.0 ([LICENSE](LICENSE)): free for noncommercial use; commercial
use, at work included, needs a commercial licence from the author.
