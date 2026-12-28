# Twinfork guide

The whole of what the [README](../README.md) only outlines: installation in detail, every step of a review, the review screen, the commands, `config.yml`, tasks from other tools and the agents.

## Requirements and installation
Two ways to install: **from npm** (the main one) — `npm install -g twinfork@0.1.0-beta.7`, or without
installing, `npx twinfork@0.1.0-beta.7`; **from a clone** (for development) — see “Development” in the [README](../README.md#development)
(`npm ci`, `npm run build`, `npm link`).

- macOS, Node 22+ and git. macOS is the only platform the first version is built and checked on.
  Docker is not needed: each version has its own Postgres 17 server from a package (the
  `embedded-postgres` binaries).
- Runs in the repository of the project under review. `init` finds the services in `package.json` scripts, a
  `Procfile` or a `Makefile`/`justfile`; it has been checked on Node projects only, so for another stack check
  the proposed `.twinfork/config.yml` (or write it) by hand.

The commands below write `npx twinfork`. After a global install or `npm link` that finds the installed
copy (and the Claude Code hooks need such an install: they call `npx --no-install twinfork`). Without
one, name the version, as above: `npx twinfork@0.1.0-beta.7`. A pre-release version is not picked by a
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

`npx twinfork init --check` says whether the config that is there works: it starts the project once from it, on a copy of
main with a database of its own, waits for its page and takes everything away again — nothing of yours is touched and
nothing is left running. The first line is the answer: `Config works: …` (exit code 0) or `Config does not work: …` with
the reason (exit code 2), then the key to change, what the failed command printed and its log. `Not known whether the config
works: …` (exit code 1) is about the machine, a full disk for one, not about the config. An agent that sets Twinfork
up on main runs it before it says that Twinfork is ready.

The “Branches” screen lists the local branches not merged into main; on top the ones checked out
in worktrees (agents' and your own — `git worktree list` finds them), marked with how much is
uncommitted there and which agent works on them. A new branch of a worktree with no commit yet is
listed too, while it has work in it or an agent's session is on it. What is not committed goes into
the review as a **snapshot** of the folder: a commit without a branch on top of the branch's tip,
taken when the review starts, when the agent says its code is done and by “Show latest” — the branch, the
index and the files of the folder stay as they are. “Back to the commit” leaves the work out.

**The version you are looking at does not change under you.** When the branch or its folder has something newer, a line over
the pages says so: “You are on the previous version, 12:41 · Claude Code is still working, 2 files changed” while the agent
works, “A newer version is ready · Claude Code finished at 12:54” once it is done. “Show latest” moves the review to it. A branch
that was reset to an earlier commit says “The branch went back”, and how many commits you see are no longer on it. The
agent moves the review itself at most once a turn, when it says its code is done (`twinfork review`). There are at most four live reviews; the portal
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

   You accept one by one only what was on your screen. The rest stands in two blocks under the list:
   - **“Nothing differs”** — the code changed, the versions do not: the tests of both versions give the same results, or its code
     ran on the pages opened or in the agent's scenario and both look the same. Each line says which; one “Accept” takes them all.
   - **“Cannot be shown”** — Twinfork could not show what the change does. There is nothing to accept: you read it and mark it
     read, or send it back. “Ask the agent to show or explain” asks of all of them at once: the agent adds a scenario, which plays
     by itself with its next commit, or says why no scenario can show the change — of a closed list: the date or the time, an outside
     service, a schedule, a log… —, what the app did before and does now, and the test that tells the versions apart. The
     merge names what is not read and asks once.

   With no agent on the branch the block says how to connect one, or “Show the way — record”.

   Lines the preview cannot prove (touch, another browser, a timer) are marked “Not provable here”, and the merge asks whether you checked them yourself. An item whose lines took a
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
   A merge reaches an agent with the plugin too: a waiting session tells you in one line what was merged and which branch
   its folder is on; one that was not waiting hears it once, when it next waits or starts again. No agent is started for a merge.
   The waiting is a background command of the agent's session, and it ends with the session: a session that was closed or killed is
   not said to be waiting.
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
   npx --no-install twinfork reply <id> cannot <why> --before "what the app did" --after "what it does now" --test "file › case"
   ```
   Ready commands with the id already shell-quoted are in each item's “Commands” line of
   `feedback.md`. “Done” by the agent is not “accepted” yet: the person decides. The answers pile
   up in the item's history as a thread.
9. **The second round.** With “Show latest” the review moves to the branch's new commit, the scenarios and the
   comments' routes play by themselves, the list is recomputed. Comments that were worked out are
   not repeated in `feedback.md`. An item the agent answered “done” is yours again: it stands first
   under **Decide** as “Agent's fixes to check” — the agent's answer, what the item was and is now,
   “Accept” or “Comment again” — and a line over the list says the agent's turn is over. An item that
   no longer differs stays with a mark — it has a history.
10. **Merge or Discard.**
    - Merge — `git merge --no-ff` of exactly the commit that was checked: new code in the branch
      after the check is refused with the commit's name until the review comes up on it and it is
      checked. Nothing under `.twinfork/` gets into main, the branch's `config.yml` included: main keeps its own
      files there, and a conflict in them does not hinder the merge. On a conflict in the
      code — a refusal with an explanation, the conflict goes to the agent in `feedback.md`.
      `merge` also refuses while the round was not compared on screen (“Not compared yet”) and while
      decisions are not made; only these two are passed by `--force` in the CLI and by “Merge
      anyway” in the portal. It never passes a new commit, work not committed, a branch already in main or set
      back to main, nor a main that is dirty or in the middle of an operation. A refusal changes
      nothing, and says the next step.
    - The review looked at work not committed: the merge dialog names its files. “Ask the agent to commit” writes the
      request into `feedback.md`, and the dialog goes on when the commit comes. “Commit it myself” makes one commit by
      your git identity, with exactly the code the review showed and the agent's `.twinfork/` files, under a message you can
      change; what was edited after the review stays in the folder. “Merge without it” leaves out a file the branch's
      commits do not have. With the work committed as it was seen the review stays as it is: no new round, every accept in place.
    - Main checked out in no folder — your agent works in the only one: the merge moves main by itself (git 2.38 or
      newer), the folder stays on its branch with everything uncommitted in it. After it “Switch to main” does
      `git switch main` there; git refuses it rather than overwrite a file you edited.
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
- **The lens** opens by itself on the item you select when it shows it clearly larger than the page does; a larger one stays on
  the page, its decision on a line under the site (Z, or its “Lens” button, closes it and opens it again): the element in both
  versions in a band under the site — side by side, swipe or stacked, with zoom; its rows are the changes inside the element.
  While it is open, the page above is a picture of itself; the wheel scrolls it, a click there closes the lens and
  brings the live page back. The page frames the one change you are on. Click past it, or press
  J and K together, and every change of the page is framed: click one to open it, Esc or a click past goes back. To press the site itself,
  hold ⌘ (Ctrl off a Mac) as you click, or take the site with “Use the site” over the versions; “Back to changes”, Esc or a change of
  the list gives the clicks back.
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
- **Keys** (“?” lists them all): ` switches the version, S overlay or side by side, H uses the site and back, M
  mirroring, R records a scenario, J / K or ↓ / ↑ walk what the open tab lists (and the members of
  an expanded group), J and K together frame every change of the page, Z the lens, L the panel (Shift+L moves it), B / T / F fold the sidebar, the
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
npx twinfork init --check           # start the project once from the config, stop it, say whether it works (exit code 2 — it does not)
npx twinfork review [branch]        # start base and the branch, open the portal
npx twinfork review --url [branch] [--session=<id>]   # the narrow window's address, no browser
npx twinfork review --reasons-follow   # an agent's word, as its code is done: its reasons come next, the review's window waits for them
npx twinfork replay [branch]        # play all scenarios in the open comparison screen
npx --no-install twinfork reply <id> taken|done "…"|answer "…"|cannot <why> …     # the agent's answer on an item (in the branch's checkout)
npx twinfork tasks import [--branch <b>] [<file>|-]   # tasks set in Drawbridge / Agentation into a branch
npx twinfork status [branch] [--line]   # the review of the branch (default: this folder's); --line — one line
npx twinfork branch                  # what this branch already has over main, and how an agent asks where to do a new request
npx twinfork branch <name> [--carry]  # begin a new request on a branch of its own: its review compares with what is here now; --carry takes uncommitted work along
npx twinfork branch [branch] --whole  # compare that branch with main again: the earlier work is in its review too
npx twinfork merge [branch] [--force]   # a reviewed branch: git merge --no-ff; --force passes only “not compared” and decisions not made
npx twinfork discard [branch]       # a reviewed branch: git branch -D, prints the command to get it back; refuses while the branch is checked out in an agent's worktree
npx twinfork stop [branch]          # stop the review's processes; worktrees and data stay
npx twinfork stop --all             # stop every pair and the keeper (no terminal needed); nothing is deleted
npx twinfork clean [branch]         # remove the review's processes, Postgres data and worktrees; the review itself (items, decisions, comments, earlier states, scenarios, pages seen) moves to .twinfork/state/reviews/archive/ — nothing is deleted; --all — every review and the background process
npx twinfork reset [--yes]          # remove Twinfork from this repository: reviews, decisions, comments, scenarios, config — deleted, not archived; it lists them and asks first (--yes: does not). Commits stay as they are. The next `npx twinfork` is a first run
npx twinfork review <branch> --restore   # bring the newest archived review of the branch back, then start it
npx twinfork plugin                 # print how to install the Claude Code plugin
npx twinfork update [--check|--skip]  # a newer version: look (--check), install it (stops this repository's reviews first), or say no to it (--skip)
npx twinfork adapter claude-code prompt|stop|statusline|session-start|session-end   # internal: the Claude Code plugin calls it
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
`.twinfork/config.yml` is the only thing a review reads. It is a local file of the main folder, out of git: Twinfork's own
`.twinfork/.gitignore` ignores everything there but the files a review commits with its branch, so an agent's `git add -A`
does not take it and a switch of branches leaves it where it is. To share it with a team, commit it to main yourself:
`git add -f .twinfork/config.yml`. A branch that has local files in git (an older Twinfork did not ignore them) is freed of
them by a commit Twinfork makes when its review starts; the files stay in the folder.

`init` and the first `npx twinfork` write it from what they detect; a draft that lacks something they cannot
work out (a service's start command, say) is written with a “NOT FINISHED” note on top listing what
to add, and the command exits with 2.

```yaml
version: 1
install: npm ci                    # or null; `pnpm` is the version the project names, through npx if yours is another
database:                          # or null
  env: DATABASE_URL                # the variable the app reads the address from
  url: postgres://app@localhost:5432/app   # a sample: name and user are reused, no password
migrate: npx prisma migrate deploy # or null
seed: npm run seed                 # or null
test:                              # optional: base's tests on the branch's code; no line — the `test` script
                                   # of package.json runs by itself, null — no tests are run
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
    userPort: 3000                 # where it runs for you, without Twinfork
    env:
      API_URL: "{{api.url}}"       # also {{api.port}}, {{db.url}}
      APP_URL: http://localhost:3000   # the app's own address, at its userPort: each version gets the one its page is open at
      MCP_PORT: "{{web.port+10000}}"  # a helper port of the project's own, shifted: one per version
routes: ["/", "/settings"]         # the first is where the comparison starts
login:                             # REQUIRED key: the test user, or null when the app has no login
  path: /login                     # opened by Twinfork when the app shows guests its pages; `/#/login` works too.
                                   # A sign-in form drawn over any page is filled where it stands
  user: tester
  password: test                   # a test password: the file is plain text
  create: npx --no-install tsx .twinfork/test-user.ts   # optional: makes this user in the review's databases, after the seed
random: same                       # optional; both versions draw one randomness (ids match), `native` — each its own
reasons: on                        # optional, on by default; `off` — the agent is not asked to tell the branch as reasons
commands:                          # written by Twinfork when you allow a command in the card of a change that runs one
  - run: npm run pay:approved
    cwd: apps/api
serverSheets: allow                # optional; the app's server may work with its Google Sheets in both versions (see below)
```

- The two databases start as one. Base's is migrated, seeded and given the user of `login.create`; the branch gets a copy of it, so
  ids, dates and generated values match, and runs `migrate` on the copy for its new migrations. The branch fills a database of
  its own when it changed an old migration, the seed or something the seed reads, when `migrate` empties the database, or when its
  migrations do not run on filled tables; the journal of the step says why. While base has not filled its database, the branch waits.
- `login.create` runs after the seed, in the folder of the version that fills its database, with the database's address in the environment. The files of
  `.twinfork/` it names are brought there. It needs `database`: a user is made only in the databases Twinfork makes. Databases kept from
  an earlier review do not have the user: `npx twinfork review --recreate`.
- An app no form signs in to — Google, a link or a code by mail, a second factor: the script of `login.create` makes the user's session
  as well and writes it to the file named in `TWINFORK_SESSION`, `{"cookies": [{"name", "value", "path"?, "script"?}], "localStorage": {…},
  "sessionStorage": {…}}`. Both versions sign in with it, and `password` is left out. A session kept only in the server's memory cannot be
  made this way.
- Where no user can be made either, sign in yourself: with `login: null`, when both versions ask to sign in, the review's screen has “Sign in
  myself”. A browser window opens on Before, then on After; you sign in there as you always do, and the change behind the sign-in opens. The
  sign-in lasts until the review ends, so Twinfork does not put the databases back before a show by itself: a change that uses its record
  up offers it as a button. “Start over” signs you out. A provider that accepts only listed addresses (Google) must know the version's port.
- With `login: null`, when the first page of both versions is a sign-in form, `npx twinfork review` says so once they are up and tells
  the agent how to make that user; the `Stop` hook repeats it when it already knows. A sign-in the app goes to in the browser (a
  client-side router) is not seen this early: the review's screen says it.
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
- `reasons` — the reasons mode, on when the key is absent: the branch's agent tells the branch as reasons in
  `.twinfork/reasons.json` (the item of “Review in Twinfork” below), and the review shows them above the list and
  accepts the branch reason by reason. To turn it off for the project, write `reasons: off`: the Claude Code plugin
  stops asking its agent for the file (neither in the block it gives the session nor at each commit), and the review
  shows the list of changes as before, whatever `.twinfork/reasons.json` a branch has. Only `on` and `off` are taken. It is read
  at each ask, so a running review follows the switch without a restart; `.twinfork/agents-block.md`, written by `init`
  for other agents, keeps the item — take it out of their instructions yourself.
- Overwriting with `init --yes --force` keeps what was there as `config.yml.bak`, then `.bak.2`, `.bak.3` …
- Everything under `.twinfork/` is Twinfork's own, not the project's code: a branch that changes `config.yml` there opens
  no round, restarts nothing and has no item for it, and the merge leaves the change out. Both versions, and the
  Claude Code `Stop` hook, go by the config of the main folder.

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
there. A task with no change found at its element says “No change found — shadows, gradients, opacity and pictures are not compared”
(and “agent done”, if the agent claimed it): Twinfork compares markup, the size and place of elements, their colours and fonts,
so a task the agent answered with a shadow or another picture is for the eye. A task on a page Twinfork did not compare element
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
block lies in `.twinfork/` after `init`; the Claude Code plugin gives it itself, to a session whose person asked for a review; for
another agent paste it yourself — Twinfork does not touch these files:

```md
## Review in Twinfork

Twinfork compares a branch with main as two running apps, element by element, in a browser.

**Only in a chat where the person asked for it.** They said so in this very chat, or answered yes to the question below: then
the rules under it hold for the branch they asked about. In any other chat do nothing of them: start no review, write
nothing into `.twinfork/`, change no way of working for it. A review asked for in another chat is not this chat's. If the person
stopped a review, do not start it again until they ask.
When a change you made can be seen on a screen of the app and nobody spoke of Twinfork, you may ask once in a chat: “Show before
and after in Twinfork?” No, or no answer — do not ask again. When the review they asked for is over (merged, stopped) and you
made such a change since, you may ask once more: “Open a review in Twinfork again?” A change of the server, of sign-in, of
tests, a refactoring, a question — do not ask at all. With the Claude Code plugin do not ask by yourself: the plugin tells you when.

Once they asked, to keep the list of changes accurate:

- Work on a branch, never on the main branch: Twinfork compares a branch with main, and work on main is shown nowhere.
  If this folder is on the main branch, create a branch before the first edit: `git switch -c <short-name-of-the-work>`.
- When the person asks for something new and the branch already has work this chat did not do, ask them once, before the
  first edit, where to do it: `npx --no-install twinfork branch` says what the branch has and how to ask. On a branch of its
  own (`npx --no-install twinfork branch <short-name-of-the-work>`, never `git switch -c` here) the review shows the new
  work alone, next to what the person sees now; in the same branch it joins the earlier work in one list.
- When the code of a change is done, start its review before you write the files below:
  `npx --no-install twinfork review --reasons-follow` (the flag says that your reasons come next: the review waits for them).
  It starts both versions and, once they are up, prints the review's address: show it to the person then (in the Claude
  desktop app open it in the Browser pane with preview_start). The page shows what is still being prepared and how to open the review.
  Run it when the code is done, not after each edit: it brings the review to your code once a turn. What you change after that
  waits for the person: a line over the pages offers it, and they move to it with “Show latest”.
- The review shows pages behind a sign-in only when `login:` in `.twinfork/config.yml` names a user. If it is `null` and the
  pages you changed need a sign-in, both versions stop at the sign-in page and your change is not shown: once the review is
  up, do «When the app is behind a sign-in» of the plugin's `/twinfork-open` (the file `adapters/claude-code/commands/twinfork-open.md`
  in the Twinfork package; `npx --no-install twinfork plugin` prints the package's folder).
- Of `.twinfork/`, commit with a change only what this block asks for: `intent.md`, `reasons.json`, `scenarios/` and your
  answers (`state.json`). The rest there — `config.yml`, a script it runs (`test-user.*`), `agents-block.md` — is how the
  project is started, not a part of your change: local files of the main folder, out of git. Never add them to the branch;
  they are read from the main folder for every branch.
- Put `data-testid` on meaningful interactive elements and blocks: buttons, form fields,
  navigation links, cards and list rows, modal dialogs. Name them by meaning
  (`task-submit`, `task-card`), stable, without numbers or random parts.
  Do not change or remove existing `data-testid` without need: they identify an element
  in both versions.
- Do not use generated ids (`useId`, uuid) as the only anchor for tests and styles.
- Describe the branch intent in `.twinfork/intent.md` and commit it with the branch (create the file if it is not there):
  sections `## What changes` and `## What must not change`. Twinfork quotes it in the comments it sends back.
- Tell the branch as reasons in `.twinfork/reasons.json` and commit it with the branch: one reason is one change the
  person accepts or rejects (a new screen, a new button, a changed rule). For each reason name its code by file and the
  branch's lines — the code that carries the meaning (`"role": "main"`) and what it only needs (a type member, a list entry, a
  `case`, a title: `"role": "supporting"`), tests as `"role": "test"`; every changed line of the branch belongs to a reason.
  Code that only opens a way to other code (an `export`, an import, a registration) belongs to the reason of the code that
  uses it, not of the code it exports.
  A new feature — a thing the app had none of before (a new screen, a new mode, a new exercise) — is one reason with
  `parts`, not a reason per piece of it: each part is what the person sees apart (a screen of it, a button, a rule that
  shows), with its own `code` and its place — `look` when it is on the screen the reason's steps end on, a `scenario` of
  its own when it is elsewhere. The person takes the feature whole as a first version, or part by part. A change to what
  was there before is a reason of its own, even when the feature needs it.
  A block of a screen replaced by another — not edited: what the person sees there now is something else — has `parts` too:
  what stands there now, each thing with its own `look` on that screen, from the large to the small, and what is gone when
  nothing took its place. Name a part by what it is to the person ("the pot in the middle"), never by its tag or file.
  Each reason, and each part, also has `decisions` — what the person did not decide and could want to know about before
  accepting. Two kinds: a thing nobody asked for, the ask would be met without it; and a choice — the ask needed some answer
  here and you picked it: a number, a threshold, a limit, a default, an order, a rule of who or what is counted; or a thing
  that was there before and is gone or works otherwise. Only what a person using the app would meet; not style, names of
  functions, file layout, tests. One decision a line, the most important first, at most 14 words, in the app's words. Name
  the value itself: "shows at most 8 items", not "limits the list". `code` — the lines that hold it, as a reason's; none
  when the thing is gone and no line says so:
  `"decisions": [{ "what": "shows at most 8 items", "code": [{ "file": "src/a.ts", "lines": "14" }] }]`.
  A decision of a part stands with the part, not with the reason too. Decided nothing — no `decisions`.
  Then run the app, walk to the reason yourself from its first screen and write the steps you took as its `scenario` (the
  scenario steps below; where the change needs an input — a mask, a limit — the value that shows it), ending where the change
  is to be seen, and `look` — the element to look at there, named so that it is the only one on that screen: if its words are
  also another element's there (a tab and a heading, a button and a title), name it by its `testid` or inside its block
  (`within`). Name an element in a step or a `look` only by words that stay as they are when the app is used — never a
  counter, a score, a progress, a time or a date: if its whole name carries them, name it by a heading inside it
  (`within`) or by its `testid`. `"screen"` in every `scenario`, a part's too, says whose screen the steps end on, by the diff: `"new"` — the diff
  adds that page or screen whole; `"changed"` — the app had it, even when everything on it is different now (a search, a filter,
  a default, other data): the person sees both versions side by side, and a new screen alone. The review is signed in as a user
  made for it. Where only somebody who is not signed in sees the change (the first screen, a registration, a sign-in, a greeting
  of guests), put `"signedOut": true` in that `scenario`: it is shown logged out, on data without that user.
  Where the change is a line a service prints (its stdout or stderr) and no page shows it, end the steps at the one that makes it print, and put
  `"log": "Payment sent"` in that `scenario` in place of `look`: words of the line, the same in every run — no number, id or time.
  Twinfork reads what both versions printed at the last step and shows it under the pages, if they differ in the lines with these words:
  `{ "version": 1, "reasons": [{ "name": "<in the app's words>", "what": "<one sentence>", "where": "<how to get there>",
  "code": [{ "file": "src/a.ts", "lines": "12-30", "role": "main" }], "scenario": { "start": "/", "steps": [...], "look": {...}, "screen": "changed" } }] }`;
  a reason with parts: `"parts": [{ "name": "…", "what": "…", "code": [...], "look": {...} }, { "name": "…", "code": [...],
  "scenario": { "start": "/", "steps": [...], "look": {...}, "screen": "new" } }]` — its own `code` then only what no part owns.
  Where the two versions do not say by themselves which element is which — a heading that got other words; several alike (a menu
  button in every row) when the branch added, moved or took out one of them — say it beside `reasons`, once for the branch:
  `"same": [{ "base": { "role": "heading", "text": "By day" }, "branch": { "role": "heading", "text": "By category" } }]`. Name both
  as in a step, one of several alike inside its block (`within`) or by its place among them (`nth`, from 0). A click is repeated
  on, and the change is shown beside, the element you named. One and the same name in both versions needs no pair.
  A reason is either seen or read, never both. What no scenario can show (“Cannot be shown” below says when that is) is a
  reason of its own — not a part of a reason with steps, nor lines among its `code` — with `cannot` in place of `scenario`:
  `"cannot": { "why": "outside-answer", "before": "a failed charge was dropped", "after": "it is tried again, three times at most",
  "test": "payment.test.ts › failed charge" }`.
  One change often has both: a message that comes up is seen, the timer that takes it away is not. The lines nobody can see are such
  a reason, the rest stays with its steps.
  Every part has a way to it. When the reason has no steps of its own, each part needs a `scenario`; a part with neither `look` nor
  steps opens nothing, and the person is offered to ask you for them.
  Twinfork compares words, places, sizes, colours and fonts. A shadow, a gradient, opacity, a picture, `::before` and `::after` it
  does not: of such a change say in `what` what looks otherwise, and name in `look` the very element that has it — the person sees
  it there in both versions, side by side and enlarged. What is drawn in a canvas or a frame it does not read either: name the
  canvas or the frame, and end the steps where the change is in view.
  A refactoring is a reason of its own too, with neither steps nor `cannot`: its tests speak for it.
  Twinfork checks that every piece of the diff is in a reason and plays each scenario in both versions; past the step whose
  element base lacks, it goes on in the branch alone. Before you commit it, run `npx --no-install twinfork replay --reasons`
  with the review open: it names the changed lines no reason has and plays each reason's steps in the review exactly as the
  person's button will — fix every step it stops on (your own browser may find a button by a part of its name; the review
  does not) — and looks where the steps end for each `look`, the reason's and its parts': fix every one it does not find, the
  person cannot open that part. It also names the reasons with no steps: give them steps; only a refactoring stays so.
- For every visible change that takes steps to reach (open a modal, go through a form step,
  pick a tab), write a scenario `.twinfork/scenarios/<name>.json` — when the review opens
  on a branch not told by `.twinfork/reasons.json`, Twinfork plays it by itself in both versions and stands on its last
  step (on a told branch “Play all” does), so end it on the change:
  `{ "version": 1, "name": "<name>", "start": "/path", "source": "agent", "steps": [...] }`.
  Steps: `{ "type": "click", "target": {...} }` (`"count": 2` — a double click; `"at": { "x": 0.9, "y": 0.5 }` — a
  point as shares of the element), `{ "type": "input", "target": {...}, "value": "…" }` (a field; a `<select>` takes the
  option's value or label), `{ "type": "keys", "target": {...}, "keys": [{ "text": "…" }, { "key": "ArrowLeft", "shift": true }] }`
  (an editor — CodeMirror, ProseMirror, a contenteditable block — takes `keys`, never `input`; Shift with arrows selects),
  `{ "type": "key", "key": "Escape" }`, `{ "type": "drag", "target": {...}, "to": {...} }`,
  `{ "type": "hover", "target": {...} }` (the pointer comes over the element and stays: a hint, a menu or a look the app
  draws only under it; when the app draws it after a delay, add a `wait` for it),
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
  limit no row of the seed reaches, a state behind steps — needs a case that shows it, or the person cannot accept
  it: a scenario that reaches it. Its steps go there; a `data` step puts the rows it takes into the database of each version —
  `{ "type": "data", "table": "expenses", "rows": [{ "id": "case-1", "amount_cents": 380, "status": "approved" }] }`
  (columns by their names in the database; one left out takes its default; only Twinfork's own copies of the database get
  them) —, an `answer` step gives the server's answer it needs, and it ends on the page where the two versions differ.
  A case the app's own form does not let through — what another client sends, a value the form refuses, an endpoint no page
  calls — takes a `request` step: `{ "type": "request", "method": "POST", "path": "/api/expenses", "body": { "amount_cents": -5 } }`
  goes to the server of each version past the page, and Twinfork shows how the two answers differ. `"method"` is GET when
  absent; `"body"` is sent as JSON, a string as it is; it goes with the test user's cookie session and only to the app itself
  (the path starts with `/`). Use it only when no click or input makes the server do the same; if a page shows its result,
  add a `goto` to that page after it.
  A page that shows something by today's date (a deadline that has passed, “Upcoming”) takes a `date` step and a `goto` after it:
  `{ "type": "date", "date": "2026-03-01" }` (or `"2026-03-01T23:55"`) — the pages of both versions opened from then on live on
  that day. Only the page's own clock moves: what the server or the database counts by today's date does not. For those put a
  date into the rows of a `data` step.
  A job a schedule or a terminal starts takes a `command` step in the `scenario` of its reason in `.twinfork/reasons.json`, and a `goto` after it to a
  page that shows what the job did: `{ "type": "command", "run": "npm run pay:approved", "cwd": "apps/api", "when": "every night at 3:00" }`.
  Twinfork runs it in the folder of each version, on that version's own database, once the person allowed it in the card; `when` — when
  the app itself runs it, in plain words after “it runs”. Name a command the project has: one that does the job once and ends within a
  minute. Give `look`: the place that differs after it. Rows the job needs go into a `data` step before it. `twinfork replay` does not play such a way: check it by running the command yourself.
  A scenario whose steps never run the changed code proves nothing: Twinfork says so and asks for another.
- “Cannot be shown” is the last answer, never the short way: write the scenario first — the steps to the change, a `data` step
  for the rows, an `answer` step for what the server says, a `request` step past the form, a `command` step for a job — and say it only when one of these
  stands in the way: `clock` (the server or the database reads today's date or the time itself, or it waits for a long timer, and neither a step that sets the date nor a date in a row brings it about), `outside-answer` (the
  server needs a real answer of an outside service), `not-a-person` (nobody can start it by hand: no request and no command of the project runs it, or its command does not end),
  `two-people` (it takes two people at the same moment), `goes-out` (its result leaves the app: an email, a call to a
  service), `log` (its only result is a line in a log that no service prints: a file, an outside service, the output of a command), `device` (it needs another device or browser), `production` (it runs
  only in production), `load` (it shows only under load).
  There is no “other”: rows that are missing, a state that is long to reach, a refactoring are none of these.
  With it say `before` — what the app did — and `after` — what it does now, both in the app's words, and name a `test` that
  fails on the base version and passes on the branch (write it if there is none): Twinfork runs the tests on both and tells the
  person whether yours holds. “Safe”, “small”, “only a refactoring” prove nothing. Each such change stands before the person in
  a list of its own, with your words: they read it, and send it back when a scenario could have shown it.
- A refactoring — code changed, nothing changes for anybody — is proved by tests, not by words: a test that reaches the
  changed code (imports its file) and gives the same results on the base version as on the branch. Twinfork runs the tests of
  both versions on both codes, test by test; a new test that fails on base pins a change of behaviour, and that one needs a
  scenario. Keep the two apart: a change of behaviour is not told inside a refactoring. A line under
  `## Refactoring` in `.twinfork/intent.md` — the file and line, then why
  (`` - `apps/api/src/money.ts:38` — one rounding helper instead of three ``) — tells the person why; it proves nothing, and a
  difference Twinfork finds says it did not hold.
- Review comments arrive as `.twinfork/feedback.md` in this branch. Work through it item by
  item and answer with the ready command from the item's “Commands” line (the id in it is
  already shell-quoted): `npx --no-install twinfork reply <id> taken` before the change,
  `npx --no-install twinfork reply <id> done "what changed"` after, for a question —
  `npx --no-install twinfork reply <id> answer "the answer"` (do not touch code). Leave “Accepted” alone.
  The person asks to show or explain several changes with one press, and each comes as a comment of its own: answer every one by
  its own id. Add the scenario (for a refactoring, the test) and answer `done`; when no scenario can show it —
  `npx --no-install twinfork reply <id> cannot outside-answer --before "a failed charge was dropped" --after "it is tried again" --test "payment.test.ts › failed charge"`.
  A comment on a reason of `.twinfork/reasons.json` is answered there: put its `scenario` or its `cannot` into the reason, then `done`.
  “Take it out” is an order: put exactly the lines it names back as in base, touch nothing else; if another change needs them,
  leave them and answer which one. Of a decision of yours it means: make that one thing as in base, the rest of the change stays.
  Commit your changes with `.twinfork/state.json`; do not edit that file by hand.
```

**The Claude Code plugin** (`adapters/claude-code/`) — no logic of its own, only glue:
- **nothing starts in a chat where you did not ask for a review.** You ask in words (“show it in Twinfork”), with `/twinfork-open`,
  or by saying yes to the one question below; a review asked for in another chat, or `.twinfork/` in the repository, is no
  request. The request holds for that chat and that branch;
- the `SessionStart` hook — tells a new chat nothing and starts nothing: it notes how the folder stands, to know later what the
  chat changed. A chat that goes on (resumed, compacted) with a review asked for in it gets the block above again and is shown on
  its branch in “Branches”; the `SessionEnd` hook takes it away;
- the `UserPromptSubmit` hook, in a chat that asked — tells a running Twinfork that the agent began to work on the branch, and the
  `Stop` hook that it finished. It runs in the background, adds nothing to the prompt, and does nothing in a repository without
  `.twinfork/config.yml`. A plugin installed before it was there gets it with `claude plugin update twinfork`;
- `/twinfork-feedback` — reads `.twinfork/feedback.md`, works item by item, answers through
  `npx --no-install twinfork reply`;
- the `Stop` hook, in a chat that did not ask — once in a chat, after a turn that changed what a screen shows, it has the agent ask
  with a card: “Show before and after in Twinfork?” “No”, or no answer — the chat is not asked again. What a screen shows is told
  from the code alone, with nothing started: elements, their words and classes, templates, stylesheets, the interface's texts. A change of
  the server, of sign-in, of tests, a refactoring, a question — silence. Nor does it ask in a run with nobody at it (`claude -p`).
  In a chat that asked, whose review is over — merged, or stopped — it asks the same way once more when such a change is made since:
  “Open a review in Twinfork again?”. New code on the branch starts nothing by itself, unless “Follow the branch” is on;
- the `Stop` hook, in a chat that asked for the review of this branch — once per new commit of the branch or new snapshot of its
  folder. The first time it gives the agent the block above and asks it to open the review window (`/review/<branch>`) in the
  built-in browser first, before it writes anything else: the window shows what is being prepared and how to open the review once it
  is ready; later it only says what the open window shows: the change as a new round, or the version the person was looking at with a
  line that offers them the new one. Either way the agent stops and leaves the
  next word to the person — comments from the review or the next request in the chat, on the same branch
  (work in small steps in one session is rounds of one review). After the window it asks the
  agent for a scenario (`.twinfork/scenarios/<name>.json`, `"source": "agent"`) of each edit of the
  commit that shows only after an action — a dialog, a tab, a form step: Twinfork replays it in both
  versions, a scenario stopped at a step says where and why, one that reaches no change is an item
  “no change”. (On a branch told as reasons they do not play by themselves: the reason in focus plays its own steps; “Play all”
  and `twinfork replay` play them.) The hook never starts a review: it follows the one that `twinfork review` started, and one you
  stopped stays stopped.
  At the full limit of live reviews the hook stays silent: the person lifts that limit, the agent
  cannot. The one failure it does not keep quiet about: when the work not
  committed could not be put in a snapshot, the review is not up and the agent is stopped with the
  reason and the way on (commit the work, or remove the cause), once for each reason; any other
  failure is silence. The hook reads `.twinfork/config.yml` of the main checkout, not of the
  agent's worktree: a change of the config on the branch does not reach it;
- `/twinfork-open` — starts the review of the current branch (`npx twinfork review`) and says the portal's
  address. In a project without
  `.twinfork/config.yml` it sets the project up first, without a question: every default is taken, and the
  agent says what it wrote. It asks only what has no default — the server a front falls back to, looked up
  in the repository, for the person to confirm. When the app is behind a sign-in, it makes a user
  of the review's own once the review is up: a script in `.twinfork/`, run by `login.create`. Nothing is taken from the
  project's accounts. Where that cannot be done (an outside sign-in service, a code sent by mail, no Postgres), it says so;
  If the project does not start, the agent fixes `.twinfork/config.yml` itself and starts again, three
  tries at most, and says in one line what it changed; the project's own files stay as they are, and a
  password, a key or a program to install it asks the person for;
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
- It does not touch your running dev servers and Postgres: a review has its own ports and its own
  Postgres servers. An address of your own Postgres in the project's environment — a URL or a list
  of them, `DB_HOST` + `DB_PORT` (also on 5433 and beside `DB_CONNECTION=pgsql`), a libpq string, JSON
  with a host and a port — is pointed at the review's server, or the step stops and names the variable.
  Half of an address, such as `DB_HOST=localhost` with no port, does not say whether it is a Postgres: with
  `database: null` in the config and no sign of another database, the step stops and asks you to say which it
  is — `database:` for a Postgres, `DB_CONNECTION: mysql` in `services.<name>.env` for another one.
  One address is not seen: one written in the project's code, not in its environment.
- A database other than Postgres is not isolated. When the project shows one — a MySQL, MariaDB,
  MongoDB, SQL Server or Oracle driver among the `dependencies` of `package.json`, a `mysql://` or
  `mongodb://` address or `DB_CONNECTION=mysql` in its `.env` files — `init` and the start of a
  review refuse `migrate` and `seed`, which would run in that database. To review without them,
  remove them from `.twinfork/config.yml`; the services of both versions then get that database's
  address as it is. The tests of base are not run at all: each changed test file is “not judged”.
- It does not write to your Google Sheets. When a page of either version saves to a spreadsheet, calls an Apps Script or
  sends a Google Form, the request is stopped, and the panel says how many were. Reading a table works as before, so the
  review shows your real data. Calls of an Apps Script are stopped even when they only ask, since a script may write then
  too. What is not stopped: a request from a Web Worker, an `<iframe>` or a `<script>` with such an address written in the
  page's HTML, a file changed through the Google Drive API, and a page whose Content-Security-Policy keeps Twinfork's script out.
  An app whose own server works with Google Sheets is not started: Twinfork cannot stop a server. If its table is a test one, or
  it only reads, write `serverSheets: allow` in `.twinfork/config.yml`.
- It does not connect to an already running instance of main; base is `git merge-base`, not the
  current main.
