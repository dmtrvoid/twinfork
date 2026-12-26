---
name: twinfork-review
description: Use when the person wants to compare two git branches (or a branch against main/base) as running apps, see what an AI agent's branch changed on screen and in the backend, review or accept an agent's work before merging, or preview a branch side by side. Opens Twinfork's review of the current branch.
---

Twinfork starts the base and the branch as two isolated running copies of the app, overlays them
in the browser, lists the branch's changes — each once, with everything it shows on screen — and lets the person accept,
comment or decide merge or discard.

When the person asks for this kind of comparison or review:

1. If the person named a branch, or you are in a worktree of the branch to review, use that
   branch; otherwise ask which one. Never review main itself.
2. Follow the steps of the `/twinfork-open` command (set the project up if `.twinfork/config.yml`
   is missing, start the review and open the portal; if the project does not start, fix
   `.twinfork/config.yml` as that command says).
3. If `npx --no-install twinfork` says the package is not installed, do not run a bare `npx`
   (it would download an unrelated package). Tell the person to install it first:
   `npm install -g twinfork@0.1.0-beta.5`, then continue.
4. When the person sends comments back, `/twinfork-feedback` works through them.

Twinfork never edits the project under review: only `.twinfork/` is written.
