# Twinfork

[![npm](https://img.shields.io/npm/v/twinfork?label=npm)](https://www.npmjs.com/package/twinfork)
[![Publish](https://github.com/dmtrvoid/twinfork/actions/workflows/publish.yml/badge.svg)](https://github.com/dmtrvoid/twinfork/actions/workflows/publish.yml)

Local review of AI agents' work. Twinfork starts two isolated versions of your app — the point the
branch left from (base) and the branch — and shows them in two overlaid iframes with an instant
switch or side by side. Differences of the interface and of the backend's behaviour are gathered into
a list, you accept the items one by one, comments go back to the agent, and in the end one thing is
decided: merge or discard.

![Base and branch side by side: a click, a scroll and typing in one version happen in the other; Twinfork goes to a change, shows 12 → 11 and its code; one change is sent back to the agent, the rest is accepted](https://raw.githubusercontent.com/dmtrvoid/twinfork/main/docs/media/review.gif)

<sub>The demo app is a copy of [Conduit](https://github.com/TonyMckes/conduit-realworld-example-app) (MIT); the changes in its branches were made for the demo.</sub>

<table>
<tr>
<td width="33%"><img src="https://raw.githubusercontent.com/dmtrvoid/twinfork/main/docs/media/root-cause.png" alt="A number that changed on the page, and under it the lines of code that changed it"></td>
<td width="33%"><img src="https://raw.githubusercontent.com/dmtrvoid/twinfork/main/docs/media/api-change.png" alt="The pages look the same, but the API now sends a new field"></td>
<td width="33%"><img src="https://raw.githubusercontent.com/dmtrvoid/twinfork/main/docs/media/round-2.png" alt="A question about a change, “Why this way?”, and the agent's answer in the same card"></td>
</tr>
<tr>
<td>A number that changed, and the lines of code that changed it</td>
<td>The page is the same, the API answer is not</td>
<td>Ask why: the agent answers in the same place</td>
</tr>
</table>

Twinfork starts no agent of its own and depends on none; the Claude Code plugin is optional glue.

This is a beta. What works: both versions up in isolation, comparison of the interface and of the
backend's behaviour, recorded scenarios, the review with an agent, the “Branches” screen, the value
item (a difference traced to its root cause), and tasks taken from Drawbridge and Agentation.

The full guide — every step, the screen, the commands, `config.yml` — is [docs/guide.md](docs/guide.md).

## Requirements
- macOS (the only platform the first version is built and checked on), Node 22+ and git.
- Docker is not needed: each version gets its own Postgres 17 server from a package (`embedded-postgres`).
- Checked on Node projects. `init` finds the services in `package.json` scripts, a `Procfile` or a
  `Makefile`/`justfile`; for another stack your agent, or you, may have to correct the proposed `.twinfork/config.yml`:
  `npx twinfork init --check` starts the project once and says whether it works and what to change.

## Let your agent install it
Paste this into your agent (Claude Code or any other that can run commands), in the repository you want to review.
It ends with your first review on screen — or, when no branch has work yet, with the agent asking what to change:
the review comes up after that change, in the same chat.

```text
Set up Twinfork (a local review of AI agents' branches: the app before and after, side by side) in this repository and
bring me to my first review. Do not edit the project's code: Twinfork only adds a `.twinfork/` folder.

1. Check macOS, Node 22+ and git (`node --version`, `git --version`). If one is missing, stop and tell me what to install.
2. Run `twinfork --version`. If the command is not found, run `npm install -g twinfork@latest`. If it is found, run
   `npx twinfork update --check` and tell me whether a newer version exists; update only after I say yes.
3. Run `npx twinfork plugin` and run the commands it prints (the Claude Code plugin; skip them if you are not Claude Code).
   The folder in its first command is the installed package. The plugin works from the next session on; in this
   session do its work by hand — steps 4–6.
4. Read `adapters/claude-code/commands/twinfork-open.md` in that package folder and do what it says: it sets the project
   up, asking me only what has no default, and starts the review of the current branch.
   If I am on the main branch, or the branch has nothing over main, committed or not, there is nothing to review yet: set the project up,
   do not start a review, and prove the setup as that file says — `npx twinfork init --check` starts my app once from what
   you wrote and stops it again.
5. I ask for reviews in this chat: read `.twinfork/agents-block.md` and follow it for every change you make in this session.
6. Finish in a few lines:
   - a review is up — give me its address as a link at once and stop there: do not write reasons or scenarios for
     work you did not write, unless I ask;
   - no review, and the check said `Config works` — say in the first line that Twinfork is ready and my app started with
     it, and ask me what to change. When I ask: a branch first, never main; as soon as the code is done run
     `npx twinfork review --reasons-follow` and give me the link at once, then write what the block asks for — after every
     change, until this session ends;
   - the check did not pass — do not say that Twinfork is ready or set up: the first line says what is missing, the next
     one what you need from me;
   - other branches with work that is not in main (`git branch --no-merged`) — name them, I may want one reviewed;
   - what you wrote into `.twinfork/config.yml`, in one line, and anything only I can do.
   Do not merge anything, do not commit `.twinfork/config.yml` or a script it runs (they are mine to commit to main),
   and do not ask me to run commands in a terminal.
```

## Quick start
```bash
npm install -g twinfork@0.1.0-beta.7   # a pre-release: name the exact version
cd your-project
npx twinfork                           # the portal: the “Branches” screen, a review of any branch by a button
```

The first run detects the project and writes `.twinfork/config.yml` into the main folder: a local file,
out of git (to share it with a team, `git add -f .twinfork/config.yml` on main). It asks one thing in a
terminal, and only when the front falls back to a `localhost` port no service of the config listens
on: the start command of that server. `npx twinfork review [branch]` starts the same review from a
terminal.

## How a review goes
1. **Two versions.** base and the branch start whole — their own worktrees, Postgres servers,
   backend and frontend on their own ports. Your running dev servers and your Postgres are not touched; a database
   other than Postgres is [not isolated](docs/guide.md#what-twinfork-does-not-do).
2. **Comparison.** Overlaid (a switch) or side by side; what you do in one version is repeated in the other.
3. **The list.** The branch's changes, read from its diff before any page is opened: one change in
   the code is one item, however many pages it shows on. What the comparison finds — changed elements,
   API responses, the database schema, slower requests, N+1 queries, writes — stands inside the item
   it comes from; a number that differs is traced to the place in the branch's code. Tests, comments and
   types cannot change what the app does: they are counted in one folded line.
4. **Scenarios.** Steps to hidden states (a dialog, a form step) are recorded once and replayed in both versions.
5. **Not shown yet.** A change you have not seen on screen says so, and Twinfork looks for it by itself: it opens pages
   of the app and presses its buttons in hidden frames, then takes you to the change. Requests that would write are
   stopped there — [what it presses and what it does not](docs/SECURITY.md#what-twinfork-opens-and-presses-by-itself).
   Not found — the agent is asked to show it, or to say why it cannot be shown, what was and what is.
6. **Decisions.** A change you saw is accepted or commented (a comment can be a question). Those that changed the code and nothing
   in the app are accepted together, with what proves it; what cannot be shown is read, not accepted.
7. **Send back to the agent.** Twinfork commits `.twinfork/feedback.md` into the branch: what to
   fix and where to look. The agent answers each item with `npx --no-install twinfork reply <id> …`.
8. **Next round.** The version you are looking at stays. When the agent has something newer, a line over the pages says so;
   “Show latest” moves the review to it and shows what changed since. The agent may move it once itself, when it says its code
   is done.
9. **Merge or Discard.** Merge is `git merge --no-ff` of exactly the commit you checked; Discard is
   `git branch -D`, with the command to get the branch back.

## Commands
```bash
npx twinfork                    # the repository's portal (writes the config first if there is none)
npx twinfork init               # detect the project again, with questions, and propose .twinfork/config.yml
npx twinfork init --check       # start the project once from that config, stop it, say whether it works
npx twinfork review [branch]    # start base and the branch, open the portal
npx twinfork status [branch]    # the state of the branch's review
npx twinfork branch <name>      # a new request on a branch of its own, compared with what you see now
npx twinfork merge [branch]     # merge a reviewed branch
npx twinfork discard [branch]   # delete a reviewed branch, print how to get it back
npx twinfork stop --all         # stop every review; nothing is deleted
npx twinfork reset              # remove Twinfork from this repository, decisions and config included; asks first
npx twinfork plugin             # how to install the Claude Code plugin
npx twinfork update             # replace this install with the latest version (--check: only look, --skip: not this one)
```

All commands and options — [Commands](docs/guide.md#commands) in the guide.

## Agents
Any agent works through the CLI and a block for `AGENTS.md` that `init` puts into `.twinfork/`:
it asks for stable `data-testid`, the branch's intent and scenarios, and says how to answer the
review. **Nothing starts in a chat where you did not ask for a review**: after a change you could see on a
screen the agent may ask once, and “no” is the last word in that chat; when a review is over and
there is new work, it may ask once more. The **Claude Code plugin** gives the block to the
chats that asked, brings each new commit into their review, and adds `/twinfork-feedback`, `/twinfork-open`, `/twinfork-tasks` and
`/twinfork-stop`. The plugin also has a skill: ask Claude to compare a branch with main or to
review an agent's work, and it opens the review. Install it:

```bash
claude plugin marketplace add dmtrvoid/twinfork
claude plugin install twinfork@twinfork
```

(`npx twinfork plugin` prints the same commands with the path of the installed package.) Details —
[Agents](docs/guide.md#agents) in the guide.

## What leaves the machine
Everything is local except one place: **the summary** (the “Summary” item of the decision menu opens a
sheet; its button “Send to Anthropic API” sends, opening the sheet does not) calls the Anthropic API (`@anthropic-ai/sdk`, needs the key `ANTHROPIC_API_KEY` in the
Twinfork daemon's environment). The request carries `.twinfork/intent.md` (the first 4000
characters), page addresses **without query and fragment**, the items' “before → after” texts, the
paths of changed files and the items' states — no code, but with what is seen on screen; at most 60
items (not accepted first), the answer is awaited up to 30 seconds. No summary needed — do not press
that button. The one other request: once a day Twinfork asks the npm registry which version is the latest
(the package's dist-tags at registry.npmjs.org; only the package name goes out) to tell you a newer one
exists. `TWINFORK_NO_UPDATE_CHECK=1` turns it off. Twinfork sends nothing else over the network.

The protection of the local setup (who can open the portal, frame a version, get the test user's
password) — in [docs/SECURITY.md](docs/SECURITY.md).

## Limits of the first version
- It does not edit the code of the project under review: only `.twinfork/` goes into the repository.
  If the project cannot start without code edits, Twinfork says so and stops.
- Web only, the local machine only. Postgres only: another database gets no server of the review's
  own, and `migrate` and `seed` are refused for it.
- Shadows, gradients, opacity and pictures are not compared — markup, the size and place of elements, their colours and fonts, and the backend's behaviour are.
- base is `git merge-base`, not the current main (or the point where the branch began, if `twinfork branch` made it on unmerged work); Twinfork does not connect to a running instance of main.

More — [What Twinfork does not do](docs/guide.md#what-twinfork-does-not-do) in the guide.

## Development
```bash
git clone https://github.com/dmtrvoid/twinfork.git && cd twinfork
npm ci                # installs from the lockfile
npm run build         # tsc + vite (the portal and the agent script)
npm link              # `twinfork` on your PATH, linked to this folder
npm run check:pack    # builds the package, installs the tarball into a fresh project and runs it
```

The public repository holds the sources the package is built from; the test suite, the demo project and the
tutorial are not published yet. Bugs and questions — [GitHub issues](https://github.com/dmtrvoid/twinfork/issues).
What each version brought — [CHANGELOG.md](CHANGELOG.md).

## License
Twinfork is source-available, not open source: the code is public, and you may use it under either of
two licences, whichever fits — the [PolyForm Noncommercial License 1.0.0](LICENSE) or the
[PolyForm Free Trial License 1.0.0](LICENSE-FREE-TRIAL). In plain words (the licence texts are what
counts, this is only a summary):

- **Free for noncommercial use** — learning, personal and hobby projects, research. Charities, schools,
  public research bodies and government institutions may use it free as well.
- **Free to try at work** — you, or your company, may evaluate whether Twinfork suits your project for
  less than 32 consecutive calendar days, on your work projects too (the Free Trial licence).
- **Commercial use beyond the trial needs a commercial licence** — using Twinfork at work or for a client,
  and building or offering a product or service on its code.
- **Commercial licences** are planned for individual developers (to bring Twinfork to work) and for
  companies. To get one, write to the author: dmitrii.igorevich.agapov@gmail.com.

Third-party code and notices — [NOTICE](NOTICE). Contributing — [CONTRIBUTING.md](https://github.com/dmtrvoid/twinfork/blob/main/CONTRIBUTING.md) in the source repository.
