---
description: Start Twinfork's review of the current branch and open the portal
---

Show the person the work of this branch in Twinfork, so they can review it. Work in the current worktree (the branch of the current checkout; never main).

## First: is the project set up?

Run `npx --no-install twinfork init --questions`. It writes nothing and prints one JSON. `configExists: true` — the project is set up (its config is in the main checkout, not necessarily in this worktree). Otherwise set it up first.

Then go to «Start the review» — or, when there is nothing to review yet, to «Nothing to review yet: prove the setup»: the main branch, or a branch with nothing over main, neither committed nor in its files (`git status --short`). No review starts there.

## Set the project up here, in the chat

The person asked for a review, not for a setup: do not ask how to set up. Ask only what nobody but the person can answer — here, in the chat, never in a terminal.

1. Read the JSON of `init --questions`:
   - `found` — what Twinfork found (install, services, the links between them, the database), one line each;
   - `questions` — each with `id`, `prompt` and, when it has one, `default` (`answer` and its `meaning`);
   - `unlinkedOrigins` — a front that falls back to a local port no service listens on: `id` (`origin:<NAME>`), `name`, `port`, `source`, `services`. This has no default: without the right server the review would talk to the person's own running instance;
   - `needsPerson` — what a written config would still lack.
2. A question with a `default` is not asked: the default is taken. If the project itself says better — `needsPerson` says no service was found, and a `service:` question asks for a start command you can read in `package.json` — answer it yourself. The test user (`login`) is not asked here either: see «When the app is behind a sign-in».
3. For each of `unlinkedOrigins`, and for a question without a `default`: find the answer in the repository, read only — for an origin, the command that starts the server listening on that `port` (`package.json` scripts, a server that reads `PORT` or defaults to that port). Then ask the person with your question tool (AskUserQuestion; with no such tool, as a plain message with numbered choices), all of them in one call:
   - the command you found, first, with where you found it and why it fits;
   - «Not now» — nothing is written and the review does not start; say that the review needs that server;
   - the person can type their own command.
   The command runs from the repository root, and Twinfork gives the server its port in `PORT`. A command you found is a guess, so the person confirms it; links Twinfork found itself (in `found`) are not asked. Nothing of this kind in the JSON — no question at all.
4. Write the config: `npx --no-install twinfork init --yes --answer='<id>=<value>' …` — one `--answer` per answered question and per server command, each in single quotes; questions not answered take their defaults.
5. If it says the config is written but not finished, fill in what it lists — see «When the project does not start» — and go on. If it says the project's database is not Postgres, ask the person before you take the migrations or the seed out of the config. The same with `serverSheets: allow`, which lets the app's server write to the person's real Google Sheets from both versions: write it only after the person says yes to exactly that. If it refuses, show its words as they are and stop.

## Nothing to review yet: prove the setup

A config that never started the project is a guess, whoever wrote it. A review proves it by starting; with nothing to review, this does:

1. Run `npx --no-install twinfork init --check`. It starts the project once from the config, on a copy of main with a database of its own, and takes everything away again. It answers when it is done: seconds, or minutes where a build is long — give the command the longest time your shell allows, and do not start a second one beside it.
2. `Config does not work: …` — the reason is on that line and the key to change under it: see «When the project does not start», and run the check again (the key is `login.create` — the user's script: step 6 of the sign-in section). `Not known whether the config works: …` — the machine got in the way (a full disk): leave the config as it is and tell the person.
3. `Config works`, and `login:` in `.twinfork/config.yml` is `null` — go on to «When the app is behind a sign-in»: a user made now is there for the first change. Come back here from it, whatever step it stops at.
4. Say that Twinfork is ready only when the last check said `Config works`; say it in the first line, with the fact that the app started with it. Do not hand on what the check has answered, such as a «port not confirmed» note of `init`. Nothing is left running, so give no command, port or address of the app. If the check did not pass, do not say «ready» or «set up»: the first line says what is missing, the next one what you need from the person.

## Start the review

1. Run `npx --no-install twinfork review`. It starts base and the branch and prints the review's address (`Review: …`).
2. If it fails, or says that no service answers with a page, see «When the project does not start».
3. Say the address it printed, as a link: run by you, it does not open the browser. After a setup here, add in one line that you wrote `.twinfork/config.yml` — how the project is started, in the words of `found` — and that it is theirs to commit to the main branch when they want the team to have it. Do not commit it yourself, and never together with a change: on a branch it would be one more change to review. The review keeps running in the background; to stop it from a terminal: `npx --no-install twinfork stop` (this branch) or `npx --no-install twinfork stop --all` (every review of the repository).
4. Is `login:` in `.twinfork/config.yml` `null`? Then go on to «When the app is behind a sign-in» before you finish, every time. «Both versions respond» says nothing about it: a version that shows its sign-in page responds too.

Do not start the review again if one is already running for this branch — `review` says so.

## When the app is behind a sign-in

Only after the review is up and its address is said — or, with nothing to review yet, after `init --check` said `Config works` — and only when `login:` in `.twinfork/config.yml` is `null`. Without a user both versions stop at the sign-in page, and the pages behind it are not compared.

The databases of a review are Twinfork's own: made for it, filled by the project's seed and thrown away with it. So do not look for an account and do not ask for one: make a user of the review's own there, and say so. Never take a user or a password from the README, the seeds, the person's `.env` or anywhere else.

1. Find out in the code, not from the running app, whether the pages the branch changes need a sign-in: take the files of `git diff --name-only <main>...HEAD`, the pages they are shown on, and look for a guard before those pages (a `middleware`, a layout or a route that redirects, a check of the session) and for a sign-in page. No guard — say nothing and stop here. With nothing to review yet there is no such diff: take the pages a person comes to first.
2. No user can be made when the config has no `database:`, or when the session is an outside service's own and the app only asks that service about it (Clerk, Auth0 with no session of the app's). Say in one line that the pages behind the sign-in are not compared and why, and that the review's screen has “Sign in myself” for the person; leave `login: null` and stop here. A sign-in with no form to fill — Google or another site, a link or a code sent by mail, a second factor — is no such case when the app keeps the session itself: see step 4.
3. Write `.twinfork/test-user.ts` (`.mjs`, `.py` — what the project runs) in the main checkout. Like `config.yml` it is the project's setup: do not commit it, and never with a change — on a branch it would be one more change to review. Twinfork brings it to the version's folder and runs it from its root after the seed, with the database's address in the environment:
   - the user is `twinfork@example.com` (`twinfork` where the app takes a name) with the password `twinfork-review`;
   - let the project or the database make the ids;
   - import the project's own code for the database and for the hash of the password (`../src/…`: the script stands in `.twinfork/`);
   - let the user see the data the seed made: the same team, workspace or role, or make them the owner of the seeded records. Read how the pages the branch changes choose what to show. No seeded data — add a few records of the user's own;
   - at the end count what the user will see on those pages and exit with an error when it is nothing: an empty page compares nothing;
   - put the work in an async function (top-level `await` may not run), close the connection at the end; running twice must not fail.
4. The app signs in by one form with a password — go on. Otherwise the script also makes that user's session, past the form, and Twinfork puts it into both versions' browsers:
   - find what the app checks on a request: a row of a sessions table, or a token it signs. Make it with the project's own code and the project's own secret from the environment, valid for a year (the script has the variables of the project's `.env`, and those the config gives an app that is one service; with several, name a secret the config gives to one of them in the command of `create`); a row goes into the database the script already writes to;
   - write it as JSON to the file named in the variable `TWINFORK_SESSION`: `{"cookies": [{"name": "…", "value": "…"}], "localStorage": {"…": "…"}}` — only what the app reads. Add `"script": true` to a cookie the page's own script reads. The cookie's name is the one the app uses on plain `http://localhost`;
   - leave `password` out of the block below: without it a script that wrote no session is an error, not a silent guest;
   - a session the app keeps only in its server's memory cannot be made this way: say so in one line, and that the review's screen has “Sign in myself” for the person; leave `login: null` and stop here. Never change the project's code for it.
5. Write it into `.twinfork/config.yml`:

   ```yaml
   login:
     path: /login   # the page with the sign-in form
     user: twinfork@example.com
     password: twinfork-review
     create: npx --no-install tsx .twinfork/test-user.ts   # makes this user, after the seed
   ```

   Run the script the way the project runs its own (its seed, its scripts in `package.json`), so that nothing is downloaded for it. The project has no runner for TypeScript — write a `.mjs` and run it with `node`.
6. Run `npx --no-install twinfork review --recreate`: the databases are made anew, with the user in them. With nothing to review yet, run `npx --no-install twinfork init --check` instead: it makes the user too. If it fails at the script, fix the script or this block and run it again, three tries at most; after the third put `login: null` back, run it once more and say what stopped you.
7. Say in one line that both versions are signed in as a user made for the review, and tell the person to reload the review page. With nothing to review yet, there is nothing to say of it.

## When the project does not start

`.twinfork/config.yml` in the main checkout is Twinfork's own file: it says how the project is started, and you may fix it yourself. Do so when the base version or both fail, or when the config is not finished; if only the branch fails, its own code is the likely cause: show the message and offer to fix it on the branch.

1. Read the message and the log it names, find the cause in the project: its README, `package.json` scripts, compose files, CI. Read only.
2. Change only `.twinfork/config.yml` in the main checkout. Never change the project's own files or its `.env`, and never point the config at the person's own running server or database.
3. Do not leave out migrations, a seed or a server only to get past a failure. If the project truly starts without one, say so in your last line.
4. A server that answers is not enough: the review opens the app's own page. If the front end is a server of its own, it must be a service too, linked to its API (`env` may use `{{<service>.url}}`).
5. Run `npx --no-install twinfork review` again — with nothing to review yet, `npx --no-install twinfork init --check`. Three tries at most; after the third failure show its last message, what you tried and what you think is wrong, and stop.
6. If only the person can give what is missing — a password, a key, a program to install on the machine — ask for exactly that. Never write a real password or key into the config: it is plain text.
7. When it is up, say in one line what was wrong and what you changed in the config.
