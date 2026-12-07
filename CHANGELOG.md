# Changelog

All notable changes to Twinfork are listed here. Pre-release versions are named exactly
(`npx twinfork@0.1.0-beta.1`); a range such as `^0.1.0` does not pick them.

## 0.1.0-beta.1 — unreleased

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
