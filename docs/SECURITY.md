# Twinfork security — the model in words

Twinfork is local: it hosts nothing and signs in to no accounts. But on your machine it
opens ports, runs the code of someone else's branch, and keeps pages of different sites next to your browser.
Below: what exactly it listens on, what it checks, what it strips from foreign responses, what it trusts and what
it does not.

## What it listens on
Its own servers — on loopback only: the keeper of pairs and the proxy listen on `127.0.0.1` and `::1` (where `localhost` leads;
not `*`; `listenLoopback` in `src/ports.ts`), a version's Postgres — on `localhost`:
- **The keeper of pairs and the portal** — one per repository, a port from 40900–40999. The portal page, the JSON API,
  events (SSE). The address is written to `.twinfork/state/daemon.json`.
- **A version's proxy** — one per service of each version (base and branch), a port from 41000–48999. Through
  it the browser sees the app; it also brings the agent script into the page and records the traces of requests.
- **Each version's own Postgres** — `listen_addresses=localhost`, no unix socket, login by password only
  (`scram-sha-256`, `pg_hba.conf` is written at every start). The password comes from the project's database address, and if there is none
  there — the version has its own: the file `pgdata.password` next to its cluster (mode 0600). A process with your rights
  will read that file. The data in the database is a copy of the demo's or the project's seed, not your database.
- **The app's own dev servers** — the project starts them and they listen as it configured them (many
  dev servers listen on all interfaces). Twinfork only substitutes the port for them.

## What it checks
- **The portal, every request:** `Host` is `localhost:<port>` or `127.0.0.1:<port>`, otherwise 403 (`[::1]:<port>`
  is also refused: the socket listens on `::1`, but the name in the address bar is `localhost` or `127.0.0.1`, `refusal.ts`). So
  a foreign site's page rebound by DNS to `127.0.0.1` (DNS rebinding) reads nothing.
- **The portal, a request that changes something** (a button starts the install, migrations, the branch's servers):
  `Origin` (if present) is its own, exactly the same port, and the portal session's token is in the header
  `x-twinfork-token`. The token is put in a `<meta>` of the portal page — any `GET /` with the right
  `Host` gets it, any local process through `curl` included — and in `daemon.json` (mode 0600) for the CLI.
  This protects against browser pages, not against a local process (see “What it trusts”). A page of any other port — a version's site on a proxy port included — will not pass:
  the `localhost` cookies and `Sec-Fetch-Site` do not tell ports apart, the exact `Origin` and the token do.
- **There are no CORS headers anywhere**: a foreign page cannot read the response.
- **The portal cannot be embedded:** every response has `frame-ancestors 'none'` and `X-Frame-Options: DENY` —
  the buttons “Merge” and “Discard” cannot be pressed blindly through a transparent frame on a foreign page.
- **The proxy, every request and WebSocket:** `Host` is its own only (`localhost:<port>` or
  `127.0.0.1:<port>`), otherwise 421; a page rebound to the proxy's port will not read the pair's
  app. Requests of the app's own server to itself through the same `Host` (SSR) pass.
- **The test user's password** (`login` from `config.yml`) does not get into the page: in
  `data-twinfork-config` on the tag `<script src="/__twinfork/agent.js">` there are the login path and the name (not a global and not an
  inline script). The agent asks the proxy for the password (`/__twinfork/login`) and
  gets it only if the request is from a page of that version (`Sec-Fetch-Site: same-origin`), any page of it: an app may
  draw its sign-in form over every page. Another site — refused: this header is set by the browser, a page cannot forge it.
  The branch's own pages run on that origin and can ask too — one more reason the password must be a test one. A request without the header (`curl`, the app's server) is also
  refused, but that is not a protection against them: **a local process will set the header itself and get the password**, as it would
  read it in `config.yml` (pinned by a proxy test). So the password must be a test one. The login mode is changed by `POST /api/pairs/<hash>/login` under the token; `GET /view`
  changes nothing.
- **“Sign in myself”:** what you type goes to the app in a window of its own; the portal hears only that a version is signed in. What the app keeps
  in that tab (`sessionStorage`) goes to the version's own page over a channel of its origin, not through the portal.
- **The test user's session**, where the script of `login.create` made one (`TWINFORK_SESSION`), is a file of mode 0600 beside the version's
  folder. It is put into the browser by a page of the proxy (`/__twinfork/session`) under the same rule as the password: only for a page of that
  version, not for another site; a local process can ask for it as well. It opens the review's own databases, nothing else.
- **Agent → portal:** `postMessage` only to the portal's exact origin.

## What it strips and what it changes in the app's responses
- The app's `X-Frame-Options` is removed, and its `frame-ancestors` is replaced by
  `frame-ancestors 'self' <portal origin>`: the portal shows the version in a frame, and inside it — its own pages (an app
  whose editor is made of nested documents opens); another version (another port), other services and any foreign
  page cannot embed it (Twinfork's API and pages cannot either). A site's nested document is neither the agent nor the portal: the portal hears
  only the window of the version's frame. The app's other CSP directives
  stay.
- Cookie names get the version's prefix (`tf<hash><b|r>_`), the cookies' `Domain` is removed: base and branch on
  one host do not share storage. The “Logged out” mode has a prefix of its own.
- The agent script is inserted into HTML documents (at the end of `<head>`), the documents get `cache-control:
  no-store`. The agent starts under `script-src 'self'`: the config is a tag attribute, the script comes from the proxy's
  origin, `unsafe-inline` is not needed. It does not start when the scripts directive (`script-src-elem` → `script-src` →
  `default-src`) does not cover the proxy's origin (`'none'`, only foreign hosts) or has `'strict-dynamic'`
  in it (`src/proxy/csp.ts`). The screen says so by the response header and by `<meta http-equiv="Content-Security-Policy">`
  in `<head>` before the place where the agent is inserted (`metaPolicies`; the browser ignores `frame-ancestors` in `<meta>` — and so do we).
- The portal's origin for `frame-ancestors` is one and does not change: `http://localhost:<socket port>`, set when the version's
  proxy is created. A portal page opened as `127.0.0.1:<port>` is redirected (302) to `localhost` — two tabs
  do not take frames from each other.
- `Location` to the dev server's address is rewritten to the proxy's address.

## What Twinfork opens and presses by itself
To find where a change shows, the portal opens the app's pages in hidden frames, in both versions, and presses buttons there
(up to 300 presses in one walk). It starts when you select a change nobody has seen, and waits while you act. It works on
the versions Twinfork started, not on your running app.

In the frames where it opens pages and presses buttons, what the page keeps in the browser is its own and goes with the frame:
`localStorage`, `sessionStorage`, IndexedDB and the cookies a script sets. They start with a copy of the cookies, and of the
`localStorage` and `sessionStorage` of the version you look at: an app that keeps its sign-in there opens signed in. That copy
holds the sign-in, so:
- **It stays in memory.** The version's page hands it to an empty page on the hidden frames' own port, through a channel the
  portal's code does not read, and it is gone when the search ends. Twinfork puts it in no file, log, address or request.
- **Each version gets only its own.** The two are of different origins, and the browser keeps them apart.
- **Nothing is written back** to the version you look at.

IndexedDB is not copied. What the app itself writes to IndexedDB in a hidden frame, the browser keeps under a name of that frame's
own, and it is deleted when the frame goes.

In the frame where it presses buttons:
- **Requests that would write are refused** — every method but `GET`, `HEAD` and `OPTIONS`, through `fetch` and
  `XMLHttpRequest`; beacons, forms and messages to a WebSocket are not sent. The app sees a failed request.
- **Questions are answered “no”** (`confirm`, `prompt`), and no other document is opened: a link, `window.open`, and
  `location` where the browser has the Navigation API.
- **A button whose words say “log out” or “sign out” is not pressed** (English and Russian). Another language is not recognised:
  its button is pressed, and only a request that writes or a move to another page is stopped.
- **Your code is not modified.** With a dev server such as Vite, the branch's changed modules get a call that says they ran; it is
  added to the answer on its way to the hidden frame. Nothing is written to disk, and the page you look at gets the module as
  the dev server gave it.

What these rules do not stop:
- **A `GET` that changes something.** A server that deletes, sends or signs out on a `GET` does it here too.
- **Requests a Web Worker or a Service Worker makes**, writes included: the rules stand in the page, not in the worker.
- **`Set-Cookie` in the answer to a `GET`**: the cookie reaches the version you look at.

A review's Postgres is its own, so what gets through stays in a copy. A database of another kind and an outside service (mail,
payments) are whatever the project's environment points at: give a review test keys, as for any run of the branch.

## What it trusts and what it does not — the boundary of trust
- **The branch's code is not trusted for the snapshot, it is trusted for running.** The agent script works in the same
  page as the branch's code, which an agent wrote. The branch can fake the snapshot, hide an element from
  the walk, forge `postMessage` — this is a known limit. The traces of requests (proxy) and the database (its own
  Postgres) are taken on the server side, a page cannot forge them: the independence of observation
  rests on them.
- **A person's decision is not accepted from a frame.** The same `postMessage` can forge a decision too:
  the pair's hash and the proxy's origin lie in `data-twinfork-config`, and the portal's controller checks only them and
  the frame's window — all of this holds for the page's own script as well. So accepting an item, taking the acceptance back and
  writing a comment is possible only by a trusted event (a click, Enter, a key) in the portal's document; from
  the frame only navigation is executed. The page never moves the focus to a decision button: the key A / C in the site only outlines the
  button in the panel, the callout has no buttons. The agent forwards only real keys (`isTrusted`), and typed
  text does not go to the portal as keys: neither from a field, nor from a field in an open shadow root (by the event's path, not
  by `target`), nor from a field in a closed one — the key waits for the release and goes only if the page typed nothing
  and did not take it for itself. The rule that replaces answers (the `answer` step) is set only by the portal, through
  `POST /api/pairs/:hash/answer-rules` with the token and the exact `Origin`; the version's proxy at
  `/__twinfork/answers` answers 403 and takes no rules, a frame message with the `answer` step is not let
  into the session.
  The `modules` message also comes from the frame — it is not a decision, but it can declare a file “loaded”;
  this is a known limit.
- **Twinfork runs the branch's code on your machine with your rights**: the install of dependencies,
  migrations, the seed, the server. It is not a sandbox. Do not review a branch you do not trust as code.
  The pair's commands inherit the environment of the shell that started Twinfork (`ANTHROPIC_API_KEY` and
  other keys included), as any command of the project you run yourself does.
- **Nothing is trusted to a foreign site's page**, even one on `localhost`: another port is another
  origin, and `Origin` and the token decide.
- **Another user of the same machine is not considered an enemy**: loopback is visible to all local
  users, the portal's and the proxy's ports included. A version's database lets in by password only, the file with it is
  readable by the owner only. The token protects against browser pages, not against a
  local process with your rights: it lies in the `<meta>` of every `GET /` of the portal with the right `Host` and in
  `daemon.json`.
- **The limit: the branch's server code can take the portal's token and act under it**. The branch's code runs on your machine; the version's server can make a `GET /` of the portal
  with the right `Host`, read the token from the `<meta>` and call any route that is closed only by the token and
  `Origin` (it sets the same `Origin` itself): `answer-rules` included. A page and the agent script cannot do so —
  they have the version's `Origin` and no token. Do not review a branch you do not trust as code.

## Secrets in the repository's files
- `.twinfork/config.yml` is committed. `init` does not write the database password into it (the address is `postgres://user@…`):
  a version has its own server with its own password (see “What it listens on”). The test user `login` is written with a password — the password
  must be a test one, not a real one (the file says so above the block).
- `.twinfork/state/` (review drafts, the pairs' state, `daemon.json` with the token) is in `.gitignore`;
  `init` and the keeper of pairs append this line even if the `.gitignore` file was already there.
- Recorded scenarios are committed: the values of password fields, one-time codes, cards and tokens (by
  `type=password`, `autocomplete` and the field's name) are not written — the step is marked `secret`.

## What goes over the network
One place: **the summary** sends to the Anthropic API (`@anthropic-ai/sdk`, the key
`ANTHROPIC_API_KEY` in the keeper of pairs' environment) the branch's intent (`intent.md`, up to 4000 characters), up to 60
items — kind, label, “was → became”, the paths of changed files, state — and page addresses without
query and fragment. No code. The answer's timeout is 30 seconds. Twinfork sends nothing else over the network
and has no telemetry.

## Limits we do not fix
- Cookies on `localhost` are shared by all ports (browsers work this way): the version's prefix separates base and
  branch, but does not separate them from other local sites.
- There is no TLS and there are no accounts — this is not among Twinfork's tasks (a local tool).
- The project's dev servers listen as they listen (see above); Twinfork does not change their interfaces.

## How to report a problem
Report a vulnerability privately, not in a public issue: through GitHub's private vulnerability reporting —
<https://github.com/dmtrvoid/twinfork/security/advisories/new>. Say what you did, what you saw and the
version (`npx twinfork --version`, or the commit). A vulnerability from a
foreign page (a frame, `Host`, the token) is the most valuable; attach the page that shows it.
