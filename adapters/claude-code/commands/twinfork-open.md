---
description: Start Twinfork's review of the current branch and open the portal
---

Show the person the work of this branch in Twinfork, so they can review it. Work in the current worktree (the branch of the current checkout; never main).

## First: is the project set up?

Run `npx --no-install twinfork init --questions`. It writes nothing and prints one JSON. `configExists: true` — the project is set up (its config is in the main checkout, not necessarily in this worktree): go to «Start the review». Otherwise set it up first.

## Set the project up here, in the chat

The person answers in this chat, never in a terminal. Twinfork writes the config; you only pass on what the person chose.

1. Read the JSON of `init --questions`:
   - `found` — what Twinfork found (install, services, the links between them, the database), one line each;
   - `questions` — each with `id`, `prompt` and, when it has one, `default` (`answer` and its `meaning`);
   - `unlinkedOrigins` — a front that falls back to a local port no service listens on: `id` (`origin:<NAME>`), `name`, `port`, `source`, `services`. This has no default: without the right server the review would talk to the person's own running instance;
   - `needsPerson` — what a written config would still lack; say it to the person as it is.
2. Tell the person in a few short lines what was found (`found`), in their language. Then ask **one** question with your question tool (AskUserQuestion; with no such tool, as a plain message with numbered choices):
   - «Standard install (recommended)» — every default as it is, nothing else asked; its description names what the defaults mean (from `meaning`, e.g. no test login);
   - «Configure» — go through `questions` here: ask them with the same tool, up to four at a time, each with its default as the first choice.
   If `needsPerson` is not empty, say its words before the question, and name in «Standard install» what it leaves unfinished. When answering `questions` could fill that gap (no service found, and a `service:` question asks for a start command), recommend «Configure» instead and put it first: a standard install would write a config that cannot start.
3. For each of `unlinkedOrigins` (asked also on a standard install): find in the repository the command that starts the server listening on that `port` — `package.json` scripts, a server that reads `PORT` or defaults to that port. Read only; change nothing. Ask the person with the question tool — in the same call as the question of step 2 when the tool takes several:
   - the command you found, first, with where you found it and why it fits;
   - «Not now» — nothing is written and the review does not start; say that the review needs that server;
   - the person can type their own command.
   The command runs from the repository root, and Twinfork gives the server its port in `PORT`. A command you found is a guess, so the person confirms it; links Twinfork found itself (in `found`) are not asked.
4. Write the config: `npx --no-install twinfork init --yes --answer='<id>=<value>' …` — one `--answer` per answered question and per server command, each in single quotes; questions not answered take their defaults. The defaults it lists are those the person already chose; do not repeat them.
5. If it refuses, show its words as they are and stop: do not edit `.twinfork/config.yml` or the project to get past it. If it says the config is written but not finished, say what it lists and stop.

## Start the review

1. Run `npx --no-install twinfork review`. It starts base and the branch, prints the portal's address and opens it.
2. If it fails, show its message as it is and stop: do not edit `.twinfork/config.yml` or the project to get past it.
3. Say the address it printed. After a setup here, add in one line that `.twinfork/config.yml` is worth committing with the project. The review keeps running in the background; to stop it from a terminal: `npx --no-install twinfork stop` (this branch) or `npx --no-install twinfork stop --all` (every review of the repository).

Do not start the review again if one is already running for this branch — `review` says so.
