# Changelog

All notable changes to Twinfork are listed here. Pre-release versions are named exactly
(`npx twinfork@0.1.0-beta.2`); a range such as `^0.1.0` does not pick them.

## Unreleased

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
