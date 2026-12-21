# Twinfork guide

The whole of what the [README](../README.md) only outlines: installation in detail, every step of a review, the review screen, the commands, `config.yml`, tasks from other tools and the agents.

## Requirements and installation
Two ways to install: **from npm** (the main one) — `npm install -g twinfork@0.1.0-beta.4`, or without
installing, `npx twinfork@0.1.0-beta.4`; **from a clone** (for development) — see “Development” in the [README](../README.md#development)
(`npm ci`, `npm run build`, `npm link`).

- macOS, Node 22+ and git. macOS is the only platform the first version is built and checked on.
  Docker is not needed: each version has its own Postgres 17 server from a package (the
  `embedded-postgres` binaries).
- Runs in the repository of the project under review. `init` finds the services in `package.json` scripts, a
  `Procfile` or a `Makefile`/`justfile`; it has been checked on Node projects only, so for another stack check
  the proposed `.twinfork/config.yml` (or write it) by hand.

The commands below write `npx twinfork`. After a global install or `npm link` that finds the installed
copy (and the Claude Code hooks need such an install: they call `npx --no-install twinfork`). Without
one, name the version, as above: `npx twinfork@0.1.0-beta.4`. A pre-release version is not picked by a
range such as `twinfork@^0.1.0`; the exact version always is.

```bash
npx twinfork                 # the repository's portal: the “Branches” screen, a review of any branch by a button
npx twinfork review [branch] # the same review from a terminal; without an argument — the current checkout's branch
npx twinfork init            # detect the project again, with questions, and propose .twinfork/config.yml
npx twinfork --version       # the version of the package
```

The first `npx twinfork` in a repository without `.twinfork/config.yml` writes it itself: the project
is detected and every gap gets its default (the sample database address is named after the project:
the review database is a server of its own, and no password is saved; no test user). One thing it
asks, in a terminal: when the front falls back to a `localhost` port no service of the config listens
on, the start command of that server — otherwise the review would talk to your own instance.
An agent asks the same in its own chat: `npx twinfork init --questions` prints what was found and every
question with its default as JSON and writes nothing; `npx twinfork init --yes --answer=<id>=<value>`
(repeated) writes the config with those answers and the defaults for the rest — the server of that port
is answered as `--answer='origin:<NAME>=<start command>'`. The Claude Code plugin's `/twinfork-open` does this.

The “Branches” screen lists the local branches not merged into main; on top the ones checked out
in worktrees (agents' and your own — `git worktree list` finds them), marked with how much is
uncommitted there and which agent works on them. A new branch of a worktree with no commit yet is
listed too, while it has work in it or an agent's session is on it. What is not committed goes into
the review as a **snapshot** of the folder: a commit without a branch on top of the branch's tip,
taken when the review starts, after each agent turn and by “Show latest” — the branch, the
index and the files of the folder stay as they are. Edits nobody committed or snapshotted yet (your own, an
agent's without the plugin) are named at the top of the review panel within seconds — “Not committed:
index.html changed · 12 s ago” — with “Show latest” (the snapshot now) and “Always show latest” (a new
snapshot whenever the edits have been quiet for 5 s); “Back to the commit” leaves the work out. There are at most four live reviews; the portal
offers to start a fifth by stopping the oldest.

`npx twinfork` also says what the agents on this machine still lack to show up in the portal (the
Claude Code plugin, `twinfork` installed for its hooks), or that they are ready.

The first run and `init` put into `.twinfork/` the config and a file with
a block for `AGENTS.md` (see “Agents”). A config that is already there is not touched; `init --yes --force`
overwrites it and keeps the old one as `config.yml.bak` (the next overwrite keeps its old one as
`.bak.2`, then `.bak.3`; a copy is never replaced). The file itself — “config.yml” below.

## How a review goes
1. **The portal.** `review` starts base and the branch whole — their own worktrees, their own
   Postgres servers, their own backend and frontend on their own ports (41000–48999) — and opens
   the portal on `localhost`. On the left the portal has the branches under review, on the right
   the comparison.
2. **Comparison.** Two versions in overlaid iframes (a switch) or side by side (split view).
   Actions are mirrored into both versions: what you did in one repeats in the other. So do the pointer
   and the focus, and a hint under the pointer is compared once the pointer rests: it is no step of a
   route, and goes with the pointer. A click whose form the browser stops in one version — a field the branch
   made `required`, gave a `pattern` or a `min` — while the other version's page answers it is that field's
   change: its item says what each version does, with the browser's own hint (“Please fill out this field.”),
   and what was drawn since is its own; no line “The versions diverged” comes of it.
3. **The list.** One change in the branch's code is one item, however many elements, pages and answers of the API
   it shows on. The items come from the diff (`git diff base...branch`) and are there from the first second, before any
   page is opened: first what the page on screen shows (“On this page”), then the rest (“Next”). An item is named in the
   words of the screen — “Save → Save preferences”, “What “Add expense” does”, “Look of “All projects”” — never by a
   file; the line under it says what kind of change it is and where. “Shown here” — a difference of it is on screen; “Not
   shown yet” — no page you opened showed it, with “Open <page> →” when a page would. Its number is the same in the list
   and at its frames on the page. Open, the card lists every place it was seen at. A difference two changes could have made
   stands in both as “May come from this” and shows neither. “Changes nothing” marks code that runs nowhere: a function
   nobody calls, a style no element takes. What cannot change the app — tests, comments, types, the tools' files — is no
   item: one folded line, “No visible trace”, counts it, and a test that was removed is said beside it. A value that is
   another one each time the page opens is no item either (“Differs on every open”).

   What the comparison finds: changed elements of the interface and meaningful changes of the backend's
   behaviour (API requests, the database schema, the query count). A difference can be reached by a
   recorded route. Neighbours that changed places inside their parent are one change of its order:
   “↕ List item “First” moved down · below “Second””, and two columns of a table are one item for every
   line of it, “↕ Cell “Items” moved · right of “Total” · 4 more like this”. An order the network gave is none:
   a list base itself answers in another order, a list appended as answers came. Besides what an element
   is made of, its size and place: “↔ Heading “Timetable”
   resized · 960 → 193 px wide” — a side changed by a quarter and 16 px; “→ Text “…” moved · right of the
   heading” — its place in its parent changed by 16 px. What only followed a neighbour or its parent gives no
   difference: all that went down under a block that grew, what narrowed inside a narrower panel. And the look an
   element has of its own: its text, background and border colour and its font, “Text “Running” · text colour ● → ●
   lighter” — the colours drawn as swatches, their codes in the swatches' titles and in `feedback.md`; a colour it only
   inherits is said by the element it comes from. A stylesheet's line that holds such a colour or size is the item's: it
   asks for no look of its own. A difference that lasted only while one version was behind the
   other (content drawn late, a toast that came and went in both) leaves the list by itself; one that ended by itself
   with neither version ever showing what the other did (a toast with another text) stays. Backend: the response shape; any change of a request's status code (200 → 201, 302 → 301, 403 → 401 — inside a class too) and a status code that appeared or vanished (a 304 from the browser's cache and a request the client gave up are no code); the cookies an answer sets and its CORS headers (`Access-Control-*`) — a cookie by its name and attributes, never its value; no other header, nor the order of requests, nor a late one;
   “slower” — the median grew by 30 % and by 50 ms, from three samples of the two versions at the same
   moment, and most of those samples grew so each: a pause of the machine falls on a moment, a slowdown on all of them,
   and a request measured in one version with none of the other beside it says nothing (streams — SSE and responses
   without a length, open longer than 3 s — do not count as response time); N+1 — database
   queries per action twice as many and 3 more (the database's idle work — a background worker, a
   poller — is subtracted); writes to tables both ways: “writes to a new table”, “write to X gone”,
   “rows: 4 → 40”, and a writing request (POST, PUT, PATCH, DELETE) one version sent a different number of times in one
   action — a double submit, one against two: “POST /…: more requests”. The database schema is read by our own queries to the Postgres catalog (not
   `pg_dump`): tables, columns, indexes, constraints (CHECK, FOREIGN KEY, UNIQUE, PRIMARY KEY,
   EXCLUDE), enum values, views and sequences — by definition; triggers, functions, RLS policies and
   whether RLS is on — only “present / absent” by name. Not compared: privileges and owners,
   comments, extensions, domains and composite types, the bodies of functions and triggers, policy
   expressions.
   If a number differs, a value item goes from the screen to the Root cause: the props of React
   components of both versions and the requests through the proxy give the first link where the
   input still matched and the output already differed. The item names the verdict (frontend,
   backend or input), shows the strip “Request → Server response → Screen” with the broken stage
   and the place in the branch's code. Everything that grew from the same Root cause is an Effect:
   it stands in rows under the Root cause and is accepted with it; element items the Root cause
   explains whole go under it. In a production build React has no debug sources, so a frontend
   Root cause's place in the code is marked “no code location”.
4. **Scenarios.** Steps to hidden states (a dialog, a form step) are recorded into
   `.twinfork/scenarios/*.json` and played in both versions (`replay` — all at once).
5. **Not shown yet.** An item no page showed is decided like any other: until it is, the branch is not “ready to
   merge”. Its card lists the places it can show at (“Where”: an address such as `/projects/:id`, a dialog), known by
   the import graph up to the routes and by the modules a page actually loaded. While such an item is selected, Twinfork
   looks for it by itself, in hidden frames of both versions and never in the page in front of you:
   - **By records.** It opens the records of the place it knows from links and names the one the change shows on:
     “Open “Infrastructure” →”.
   - **By clicks.** When no address leads to the change — an app that is one page, a dialog, a tab — it presses the app's
     buttons, in the window size you chose: up to 4 presses deep, 300 presses and a minute of its own time, and it waits
     while you act. “Where” then says the way, “/stats → Reset stats”, and picking the item takes both versions there;
     where base has no such button it stays, and the card says “new in the branch”. “Its code ran on a click” means less: the changed code
     ran at that button and the page differs from base after it, which does not prove that this change made the difference.
   - **What it does not see.** The hidden frames have your cookies and a copy of the app's `localStorage` and `sessionStorage`,
     not its IndexedDB. An app that keeps its sign-in there, or checks it by a request other than `GET` (a hidden frame sends
     none), opens signed out in them, and nothing behind the sign-in is found.
   - **What it leaves to you.** A button that writes to the server, asks to confirm or opens another page is not followed: the
     card names it, and “▶ Press “…”” takes you up to it. “Sign out” is never pressed, and fields, checkboxes and lists are
     never filled in. The exact rules and their limits — [SECURITY.md](SECURITY.md#what-twinfork-opens-and-presses-by-itself).

   Not found, the card offers the next step: tests that reach the code and give the same results in both versions confirm a
   refactoring; otherwise “Ask the agent for a scenario”, or, with no agent on the branch, how to connect one and
   “Show the way — record”. When the agent wrote a scenario for the change and both versions end it the
   same, the card says so: “Code changed, the same on screen”. “Accept without seeing” is there on every step; the merge counts
   such items apart and asks about them. Lines the preview cannot prove (touch, another browser, a
   timer) are marked “Not provable here”, and the merge asks whether you checked them yourself. An item whose lines took a
   field out of an answer that other code of the repository still reads names the field and the reader.
   For the one who reads code, “Code” on an open item shows its lines over the canvas.
6. **Review item by item.** States: not reviewed, accepted, comment. They are set in the panel only —
   a click, or A / C pressed in the portal. The callout at the highlighted element on the page says
   what changed and “Decide in the panel →”; A or C pressed in the page only outlines the panel's
   button, the focus stays in the page. A comment has text; a comment can be a question — the
   agent answers in words and leaves the code alone. An accept holds while the change is
   the same: its lines done otherwise make it “changed since accepted”, open again. Lines that only moved, a page it
   is found on later, or another result on screen while its own lines are the same (another change gave it) do not —
   the Round tab lists such an item under what changed on screen, and it stays accepted. The branch is ready
   to merge once all decisions are made — a decision is an item or a step
   with its consequences (the count in the header, the sidebar, `status` and the Merge dialog is one
   count); a merge with decisions not made asks to confirm.
7. **“Send back to agent”.** Twinfork builds `.twinfork/feedback.md` (the intent; what is accepted
   and not to be touched; what to fix — with the element, the page, the route and the files where to
   look; for a value item — a package: the Root cause, the stage, the code location, the chain and
   the Effects with both versions' numbers; questions; changed but unseen files) and commits it with
   `.twinfork/state.json` and the recorded scenarios into the branch. The file is in the branch: in
   the folder where the branch is checked out (an agent's worktree), or `git show
   <branch>:.twinfork/feedback.md`. An agent with the plugin is told by the plugin; any other agent
   is told by the block for `AGENTS.md` (see “Agents”) or by you — point it at that file.
   When nobody listens and the agent's Claude Code session has ended, the button says “Send back and
   start agent”: Twinfork then runs `claude --resume` for that session, in its folder, in the
   permission mode the session had (never a wider one; a session that asks before every edit is not
   continued). That agent edits files and runs commands there with the session's rights, with no one
   at a terminal: press it only if you would let that session work on its own.
8. **The agent's answer.** For each item the agent answers with a command and commits it with the
   fix:
   ```bash
   npx --no-install twinfork reply <id> taken
   npx --no-install twinfork reply <id> done "what changed, in a sentence or two"
   npx --no-install twinfork reply <id> answer "the answer to the question, or a disagreement"
   ```
   Ready commands with the id already shell-quoted are in each item's “Commands” line of
   `feedback.md`. “Done” by the agent is not “accepted” yet: the person decides. The answers pile
   up in the item's history as a thread.
9. **The second round.** The review moves to the branch's new commit, the scenarios and the
   comments' routes play by themselves, the list is recomputed. Comments that were worked out are
   not repeated in `feedback.md`. An item the agent answered “done” is yours again: it stands first
   under **Decide** as “Agent's fixes to check” — the agent's answer, what the item was and is now,
   “Accept” or “Comment again” — and a line over the list says the agent's turn is over. An item that
   no longer differs stays with a mark — it has a history.
10. **Merge or Discard.**
    - Merge — `git merge --no-ff` of exactly the commit that was checked: new code in the branch
      after the check is refused with the commit's name until the review comes up on it and it is
      checked. The review files (`.twinfork/state.json`, `feedback.md`,
      `tasks.md`, `intent.md`, `scenarios/`) do not get into main and do not hinder a second merge. On a
      conflict — a refusal with an explanation, the conflict goes to the agent in `feedback.md`.
      `merge` also refuses while the round was not compared on screen (“Not compared yet”) and while
      decisions are not made; only these two are passed by `--force` in the CLI and by “Merge
      anyway” in the portal. It never passes a new commit, a review of a snapshot of uncommitted
      work (commit it first; the review comes up on the commit), a branch already in main or set
      back to main, nor a main that is dirty or in the middle of an operation. A refusal changes
      nothing, and says the next step.
    - `--no-verify` is on the merge commit (and on Twinfork's other commits into the branch): the
      project's git hooks do not run on them.
    - Discard — `git branch -D` after a confirmation in the portal (the CLI asks none). Both say how
      to get the branch back: `git branch <branch> <sha>`. If the branch is checked out in an agent's
      worktree, Discard refuses and names the command: `git worktree remove <path>`. Twinfork does
      not delete an agent's worktree itself.
    - Merge and Discard are decisions of a review: `twinfork merge` and `twinfork discard` take a
      branch that has one, running or stopped. For a branch that was never reviewed they answer
      `no review pair for "<branch>" — run: twinfork review`; to delete such a branch, plain
      `git branch -D` is the way.

## The review screen
The panel of the comparison screen has up to four tabs: **Decide** (what is still open),
**Comments** (items whose comment waits for the agent), **Round N** (from round 2: what that round brought — new,
changed, gone, the code it touched) and **All**.
- **The lens** opens by itself on the item you select (Z, or its “Lens” button, closes it and opens it again): the element in both
  versions in a band under the site — side by side, swipe or stacked, with zoom; its rows are the changes inside the element.
  While it is open, the page above is a picture of itself; a click or a scroll there closes the lens and brings the live page back.
- **A value item in several rows of a list** (the same field changed on two cards) reads as a group inside the item: one
  sentence made from its chain, the exemplar row with its own cause and what follows in it, a chip per row (“like it”,
  or what follows there instead; the rows the answer kept — “same”), a row entered by its chip or J (back — the crumb or
  Esc), and what follows in no row (a list's total) as a card of its own. It stays one item: one “Accept” takes it all,
  and each row of what follows has its “Shouldn't change”.
- **“Data”** (Z on a value item, or its “Data” button) — a band over the canvas for the one who reads code: the
  lines of the Root cause base → branch, the request each version asked and the server's answer row by row (the
  rows that did not change too, grey), and what of it is on screen — or “No page opened draws this field”. J / K
  walk the screen's values and the canvas lights the element; its foot is the item's Accept / Comment / Question.
- **Steps.** A step of a route (a click, an input) is a card with its consequences as a tree:
  “✓ Intended” decides it as meant and “✓ Accept N” takes its open consequences; “✗ Wrong —
  comment” writes a comment (“comment saved · not sent yet”), which goes to the agent with “Send
  back to agent”.
- **“No visible trace”** — the tests, comments and types of the branch, folded (step 3 above).
- **Keys** (“?” lists them all): ` switches the version, S overlay or side by side, H highlights, M
  mirroring, R records a scenario, J / K or ↓ / ↑ walk what the open tab lists (and the members of
  an expanded group), Z the lens, L the panel (Shift+L moves it), B / T / F fold the sidebar, the
  toolbar, everything. A accepts and C comments on the selected item **in the portal** (no key does
  anything under an open dialog); pressed in the page they only outline the button in the panel —
  the decision is made there, never from the page, which does not move the focus to it either.

One state is shown by two entry points: the full portal `/` and the agent's narrow built-in window
`/review/<branch>` (≈390 px, no split view, the switch and the review buttons always visible). If
the branch in the window's address does not match the agent session's branch, the window shows a
warning with a button to go back — it does not block.

## Commands
```bash
npx twinfork                        # start the repository's portal, print and open its address; without a config — writes it first
npx twinfork init                   # detect the project with questions, propose .twinfork/config.yml
npx twinfork init --questions       # what init found and asks, as JSON; nothing is written (for an agent)
npx twinfork init --yes --answer=<id>=<value>   # write it with these answers, defaults for the rest
npx twinfork review [branch]        # start base and the branch, open the portal
npx twinfork review --url [branch] [--session=<id>]   # the narrow window's address, no browser
npx twinfork replay [branch]        # play all scenarios in the open comparison screen
npx --no-install twinfork reply <id> taken|done "…"|answer "…"     # the agent's answer on an item (in the branch's checkout)
npx twinfork tasks import [--branch <b>] [<file>|-]   # tasks set in Drawbridge / Agentation into a branch
npx twinfork status [branch] [--line]   # the review of the branch (default: this folder's); --line — one line
npx twinfork merge [branch] [--force]   # a reviewed branch: git merge --no-ff; --force passes only “not compared” and decisions not made
npx twinfork discard [branch]       # a reviewed branch: git branch -D, prints the command to get it back; refuses while the branch is checked out in an agent's worktree
npx twinfork stop [branch]          # stop the review's processes; worktrees and data stay
npx twinfork stop --all             # stop every pair and the keeper (no terminal needed); nothing is deleted
npx twinfork clean [branch]         # remove the review's processes, Postgres data and worktrees; the review itself (items, decisions, comments, earlier states, scenarios, pages seen) moves to .twinfork/state/reviews/archive/ — nothing is deleted; --all — every review and the background process
npx twinfork review <branch> --restore   # bring the newest archived review of the branch back, then start it
npx twinfork plugin                 # print how to install the Claude Code plugin
npx twinfork update [--check|--skip]  # a newer version: look (--check), install it (stops this repository's reviews first), or say no to it (--skip)
npx twinfork adapter claude-code stop|statusline|session-start|session-end   # internal: the Claude Code plugin calls it
```

A review lives until it is explicitly stopped or removed (from the CLI or by a button in the
portal).

### Updates
Once a day Twinfork asks the npm registry for the `latest` tag and keeps the answer in `~/.cache/twinfork/update.json`
(`TWINFORK_NO_UPDATE_CHECK=1` turns the check off). A newer version shows as one line when the portal starts, in the
portal's sidebar, and — with the Claude Code plugin — as a paragraph the agent gets at the start of a session: it
asks you, and only on your yes runs `npx --no-install twinfork update`. `update` stops this repository's reviews
(worktrees and data stay), runs `npm install` of the exact version where the package lives (globally, or in the
project that has it as a dependency), and checks the folder. A clone (`npm link`) is told to `git pull`; under `npx`
there is nothing to install. `--skip` says no to the waiting version: it is not offered again, the next one is.
The plugin has no logic of its own, so its hooks run the new version at once; update the plugin itself with
`claude plugin update twinfork` when the release notes mention it.

## config.yml
`.twinfork/config.yml` is the only thing a review reads; it is committed with the project. `init` and
the first `npx twinfork` write it from what they detect; a draft that lacks something they cannot
work out (a service's start command, say) is written with a “NOT FINISHED” note on top listing what
to add, and the command exits with 2.

```yaml
version: 1
install: npm ci                    # or null
database:                          # or null
  env: DATABASE_URL                # the variable the app reads the address from
  url: postgres://app@localhost:5432/app   # a sample: name and user are reused, no password
migrate: npx prisma migrate deploy # or null
seed: npm run seed                 # or null
test:                              # optional: base's tests on the branch's code
  command: npm test --
  report: junit.xml                # optional: JUnit XML, so items name the failing tests
  exclude: ["e2e/**"]              # optional: e2e specs and the like — unit tests only are run
services:                          # at least one; the names are lowercase
  api:
    command: npm run dev:api
    portEnv: PORT                  # the variable Twinfork puts the port in
    health: /health                # GET; below 500 means ready, a 5xx for 60 s — up, its page fails
  web:
    command: npm run dev:web
    portEnv: PORT
    env:
      API_URL: "{{api.url}}"       # also {{api.port}}, {{db.url}}
      MCP_PORT: "{{web.port+10000}}"  # a helper port of the project's own, shifted: one per version
routes: ["/", "/settings"]         # the first is where the comparison starts
login:                             # REQUIRED key: the test user, or null when the app has no login
  path: /login                     # opened by Twinfork when the app shows guests its pages; `/#/login` works too.
                                   # A sign-in form drawn over any page is filled where it stands
  user: tester
  password: test                   # a test password: the file is committed
random: same                       # optional; both versions draw one randomness (ids match), `native` — each its own
```

- A project that is only files — an `index.html`, styles, scripts, no framework and no server — needs no start
  command: `static: <folder>` in place of `command` and Twinfork serves that folder itself, uncached
  (`site: { static: ., portEnv: PORT }`). `init` writes it when it finds an `index.html` at the top (or in
  `public/`, `site/`, `www/`, `docs/`) and nothing that starts a server; the other `.html` files there become
  `routes`.
- A key Twinfork does not know is a refusal that names it and the nearest right one (`userport` —
  did you mean `userPort`?), never a silent drop. The old top-level keys `api` and `irreversible` are
  only a warning, for this release.
- `{{<service>.port+N}}` is the service's port plus N (N from 8000 to 16536, so it lands past every port Twinfork
  hands out): for a helper server the dev command starts on a fixed port of its own (an MCP server, an inspector)
  that the project reads from a variable. Without it base and branch take the same port; the step then says
  “The project holds port N for every version”, starts the second version again after the first, and if the first
  keeps the port, says the two cannot run side by side. `init` proposes the shift when it sees such a variable
  (`*_MCP_PORT`, `*_INSPECTOR_PORT`, `*_DEV_*_PORT`).
- Overwriting with `init --yes --force` keeps what was there as `config.yml.bak`, then `.bak.2`, `.bak.3` …
- The file is code like any other: a change of `.twinfork/config.yml` on a branch is listed under “Off the
  page” and holds the merge until you look at it (“✓ Looked, accept”). The Claude Code `Stop` hook
  reads the config of the main checkout, not the branch's.

## Tasks from other tools
Twinfork does not set tasks itself: you point at an element and write what to do in a tool you
already use on your own dev server (main), and Twinfork takes the tasks into an agent's branch and
then checks them in the normal review.
- **Drawbridge** (a Chrome extension) writes `.moat/moat-tasks-detail.json` into the project.
  `npx twinfork tasks import` in the agent's worktree reads that file of the main checkout.
- **Agentation** gives markdown by its “Copy” button: `pbpaste | npx twinfork tasks import -`.
  Twinfork reads only this copied text; it does not call Agentation's server.

Each task becomes an item of the branch's review (`.twinfork/state.json`) with your words as its
comment, and `.twinfork/tasks.md` lists them for the agent: the page, the tool's selector of the
element on main, the screenshot when there is one, and ready `twinfork reply` commands. Both are
committed into the branch (in the agent's worktree if it has the branch checked out; otherwise
without touching any folder). `--branch <b>` names the branch; main is refused. Importing the same
tasks again changes nothing; a task whose words changed gets them as a new comment.

The agent works the tasks one at a time (`/twinfork-tasks` in the Claude Code plugin):
`npx --no-install twinfork reply <id> taken`, the change, `npx --no-install twinfork reply <id> done "…"`, a commit. Then you
review the branch as usual: the tasks are items of its review, a task the agent has not finished
goes back in `feedback.md`, and `tasks.md`, like the other review files, never gets into main.
On the comparison screen the tasks head the list, each with the changes at its element:
Twinfork finds the element on the base version by the tool's selector and links the task to what changed
there. A task whose element did not change in the markup says “No change in markup · styles not compared”
(and “agent done”, if the agent claimed it): Twinfork compares markup and the size and place of elements, not
styles or pictures, so a task the agent answered with a change of styles that moves nothing is for the eye. A task on a page Twinfork did not compare element
by element (rewritten) says “Page rewritten — compare by eye”. In both, “Accept anyway” replaces “Accept”. Clicking a task frames its element with “✎ Task 1 · Drawbridge” (opening its page
first if it is not on screen); a task and the changes under it are rows of the list — J / K, the item
numbers and the collapsed panel go through them in that order. A task
whose page you have not opened stays “Not checked yet” with an “Open <page>” button — there is no
background walk over the pages of tasks.

## Agents
The core knows no particular agent: it gives only the CLI and the portal. Everything specific to
an agent is in its adapter.

**The universal adapter** — the CLI commands (`twinfork review --url` prints the review window's
address, `twinfork reply` — the agent's answer) and a block for `AGENTS.md` / `CLAUDE.md`. The
block lies in `.twinfork/` after `init`; the Claude Code plugin gives it to every session itself, for
another agent paste it yourself — Twinfork does not touch these files:

```md
## Review in Twinfork

This branch is reviewed in Twinfork: base and branch are compared element by element in a browser.
To keep the list of changes accurate:

- Put `data-testid` on meaningful interactive elements and blocks: buttons, form fields,
  navigation links, cards and list rows, modal dialogs. Name them by meaning
  (`task-submit`, `task-card`), stable, without numbers or random parts.
  Do not change or remove existing `data-testid` without need: they identify an element
  in both versions.
- Do not use generated ids (`useId`, uuid) as the only anchor for tests and styles.
- Describe the branch intent in `.twinfork/intent.md` and commit it with the branch (create the file if it is not there):
  sections `## What changes` and `## What must not change`. Twinfork quotes it in the comments it sends back.
- For every visible change that takes steps to reach (open a modal, go through a form step,
  pick a tab), write a scenario `.twinfork/scenarios/<name>.json` — when the review opens,
  Twinfork plays it by itself in both versions and stands on its last step, so end it on the change:
  `{ "version": 1, "name": "<name>", "start": "/path", "source": "agent", "steps": [...] }`.
  Steps: `{ "type": "click", "target": {...} }` (`"count": 2` — a double click; `"at": { "x": 0.9, "y": 0.5 }` — a
  point as shares of the element), `{ "type": "input", "target": {...}, "value": "…" }` (a field; a `<select>` takes the
  option's value or label), `{ "type": "keys", "target": {...}, "keys": [{ "text": "…" }, { "key": "ArrowLeft", "shift": true }] }`
  (an editor — CodeMirror, ProseMirror, a contenteditable block — takes `keys`, never `input`; Shift with arrows selects),
  `{ "type": "key", "key": "Escape" }`, `{ "type": "drag", "target": {...}, "to": {...} }`,
  `{ "type": "scroll", "target": {...}, "offset": 0 }`, `{ "type": "goto", "path": "/…" }`,
  `{ "type": "wait", "target": {...} }` or `{ "type": "wait", "ms": 500 }`,
  `{ "type": "answer", "path": "/api/projects", "state": "empty" }` — to reach a state that is hard
  to get (an empty list, a server error, a long list) the proxies of both versions answer that API
  request alike (`"state"`: `empty`, `error`, `many`; `"method"` is GET when absent; `:name` or `*`
  in the path is one segment; `real` lifts the answer, path `*` with `real` lifts all) until the
  scenario ends; API items of those requests are not compared meanwhile.
  The target is by the element's traits, not coordinates: `{ "testid": "task-submit" }`, `{ "id": "sd_source" }`,
  `{ "name": "title" }`, `{ "role": "button", "text": "Save" }` (`text` is the element's whole own text or its accessible
  name — `aria-label`, `title`, its label — as it reads, never a part of it); an element with none of these — by `tag` and `nth` (0-based among the
  matches) inside an ancestor that has them: `{ "tag": "button", "nth": 2, "within": { "testid": "toolbar" } }`.
  The versions are replayed in frames as narrow as about 900 px (the width follows the person's window): a menu the
  site folds at that width must be opened the narrow way, or the step finds its element hidden. A step whose element only the branch has (the new button, the
  new option) is where the scenario reaches the change: base stops there, and that is the change, not a failure.
  Do not record the login — the test user from the config does it; do not write passwords into scenarios.
- Every change of behaviour the person cannot see on the page the review opens on — a rule on the server, a rounding, a
  limit no row of the seed reaches, a state behind steps — needs a case that shows it, or the person cannot accept it as
  seen: a scenario that reaches it. Its steps go there; a `data` step puts the rows it takes into the database of each version —
  `{ "type": "data", "table": "expenses", "rows": [{ "id": "case-1", "amount_cents": 380, "status": "approved" }] }`
  (columns by their names in the database; one left out takes its default; only Twinfork's own copies of the database get
  them) —, an `answer` step gives the server's answer it needs, and it ends on the page where the two versions differ.
  A scenario whose steps never run the changed code proves nothing: Twinfork says so and asks for another.
- A refactoring — code changed, nothing changes for anybody — is proved by tests, not by words: a test that reaches the
  changed code (imports its file) and gives the same results on the base version as on the branch. Twinfork runs the tests of
  both versions on both codes, test by test; a new test that fails on base pins a change of behaviour, and that one needs a
  scenario. A line under `## Refactoring` in `.twinfork/intent.md` — the file and line, then why
  (`` - `apps/api/src/money.ts:38` — one rounding helper instead of three ``) — tells the person why; it proves nothing, and a
  difference Twinfork finds says it did not hold.
- Review comments arrive as `.twinfork/feedback.md` in this branch. Work through it item by
  item and answer with the ready command from the item's “Commands” line (the id in it is
  already shell-quoted): `npx --no-install twinfork reply <id> taken` before the change,
  `npx --no-install twinfork reply <id> done "what changed"` after, for a question —
  `npx --no-install twinfork reply <id> answer "the answer"` (do not touch code). Leave “Accepted” alone.
  Commit your changes with `.twinfork/state.json`; do not edit that file by hand.
```

**The Claude Code plugin** (`adapters/claude-code/`) — no logic of its own, only glue:
- the `SessionStart` hook — in a repository with `.twinfork/config.yml` gives the session the block
  above as its context, so it need not be pasted into `CLAUDE.md`, and shows the session on its
  branch in “Branches” before any change; the `SessionEnd` hook takes it away;
- `/twinfork-feedback` — reads `.twinfork/feedback.md`, works item by item, answers through
  `npx --no-install twinfork reply`;
- the `Stop` hook — once per new commit of the branch or new snapshot of its folder. The first time in a
  session it asks the agent to open the review window (`/review/<branch>`) in the built-in browser; later
  it only says the open window shows the change as a new round. Either way the agent stops and leaves the
  next word to the person — comments from the review or the next request in the chat, on the same branch
  (work in small steps in one session is rounds of one review). Before that it asks the
  agent for a scenario (`.twinfork/scenarios/<name>.json`, `"source": "agent"`) of each edit of the
  commit that shows only after an action — a dialog, a tab, a form step: Twinfork replays it in both
  versions, a scenario stopped at a step says where and why, one that reaches no change is an item
  “no change”. For that it starts the
  Twinfork daemon and the branch's review itself (`create` in `reuse` mode) if they are not there
  yet — the first end of a turn with any change in a new branch, committed or not, starts a full review.
  At the full limit of live reviews the hook stays silent: the person lifts that limit, the agent
  cannot. The one failure it does not keep quiet about: when the work not
  committed could not be put in a snapshot, the review is not up and the agent is stopped with the
  reason and the way on (commit the work, or remove the cause), once for each reason; any other
  failure is silence. The hook reads `.twinfork/config.yml` of the main checkout, not of the
  agent's worktree: a change of the config on the branch does not reach it;
- `/twinfork-open` — starts the review of the current branch (`npx twinfork review`) and says the portal's
  address, when the `Stop` hook has not done it or the person asks for it now. In a project without
  `.twinfork/config.yml` it sets the project up first, in the chat: it tells what `init --questions`
  found and asks one question, «Standard install» (every default) or «Configure»; the server a front falls
  back to, if any, it looks up in the repository and asks the person to confirm — no terminal;
- `/twinfork-stop` — `npx twinfork stop --all`: every review and the keeper stopped, nothing deleted;
- `/twinfork-statusline` — offers a status line (`npx --no-install twinfork adapter claude-code
  statusline`, e.g. “Twinfork ✓ 3/9 · ✎ 2”) for `~/.claude/settings.json`; the plugin cannot set
  the status line itself, the person does.

The hooks and the status line call `npx --no-install twinfork`: the package must be installed
(globally or with `npm link`), so that no agent turn downloads it from the network.

Installation (the plugin is installed not from npm but through a marketplace). The installed package is
itself the marketplace, so the plugin always matches the installed version; `npx twinfork plugin` prints
these commands with the real path:

```bash
claude plugin marketplace add <path to the twinfork package>
claude plugin install twinfork@twinfork
```

Or from GitHub: `claude plugin marketplace add dmtrvoid/twinfork` (the plugin of the repository's
default branch, which may be ahead of your installed package).

There are no buttons of its own in the Claude Code interface: the whole review is in the portal.

**A new agent is a new adapter file** in `src/adapters/` of the [source repository](https://github.com/dmtrvoid/twinfork) (like
`claude-code.ts`; the core gives it `AdapterContext` from `src/adapters/types.ts` there). An adapter answers three questions: how to open the
portal, how to learn the session's branch and folder, how to hand over the fixes (a file in the
branch by default). The source of truth is the file in the branch.

## What Twinfork does not do
- It does not edit the code of the project under review: only `.twinfork/` goes into the
  repository. Everything is controlled by environment variables and command arguments. If the
  project cannot start without code edits, Twinfork says so and stops.
- It does not touch your running dev servers and database: a review has its own ports and its own
  Postgres servers. An address of your own Postgres in the project's environment — a URL or a list
  of them, `DB_HOST` + `DB_PORT` (also on 5433 and beside `DB_CONNECTION=pgsql`), a libpq string, JSON
  with a host and a port — is pointed at the review's server, or the step stops and names the variable.
  One address is not seen: one written in the project's code, not in its environment.
- A database other than Postgres is not isolated. When the project shows one — a MySQL, MariaDB,
  MongoDB, SQL Server or Oracle driver among the `dependencies` of `package.json`, a `mysql://` or
  `mongodb://` address or `DB_CONNECTION=mysql` in its `.env` files — `init` and the start of a
  review refuse `migrate` and `seed`, which would run in that database. To review without them,
  remove them from `.twinfork/config.yml`; the services of both versions then get that database's
  address as it is. The tests of base are not run at all: each changed test file is “not judged”.
- It does not connect to an already running instance of main; base is `git merge-base`, not the
  current main.
