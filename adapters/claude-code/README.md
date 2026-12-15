# Twinfork for Claude Code

Compare an AI agent's branch with main as two **running apps** — overlaid with an instant switch or
side by side — see every changed element of the interface and meaningful changes of the backend
(API shapes, database schema, slow requests, writes), accept or comment item by item, send the
comments back to the agent, then merge or discard.

This plugin is the glue between Claude Code and the [Twinfork](https://github.com/dmtrvoid/twinfork)
CLI. It has no logic of its own: every hook and command calls `npx --no-install twinfork`.

## What it adds
- **Skill `twinfork-review`** — Claude opens the review when you ask to compare branches, preview a
  branch or review an agent's work.
- **Hooks** — the session gets the review block (`data-testid`, scenarios, `reply`); after a turn
  that changed the branch, the review window opens (once per new commit).
- **Commands** — `/twinfork-open`, `/twinfork-feedback`, `/twinfork-tasks`, `/twinfork-stop`,
  `/twinfork-statusline`.

## Install
Requirements: macOS, Node 22+, git. Twinfork itself must be installed (the hooks never download it):

```bash
npm install -g twinfork@0.1.0-beta.2
claude plugin marketplace add dmtrvoid/twinfork
claude plugin install twinfork@twinfork
```

Then, in a project: `/twinfork-open`. Guide: [docs/guide.md](../../docs/guide.md). Beta; license
PolyForm Noncommercial 1.0.0.
