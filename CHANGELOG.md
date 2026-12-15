# Changelog

All notable changes to Twinfork are listed here. Pre-release versions are named exactly
(`npx twinfork@0.1.0-beta.3`); a range such as `^0.1.0` does not pick them.

## Unreleased

## 0.1.0-beta.3 — 2026-12-15

### Changed

- **If a script merges with `twinfork merge`, expect more refusals: decide in the portal first, or pass `--force`.** Files
  accepted without viewing, and changed lines a preview cannot prove (touch, a phone, another browser, a timer), now hold
  the merge. The portal names them, and “Merge anyway” stays grey until you tick “I checked these N myself”. “Ready to
  merge” now means the same in the panel, the merge dialog, the list of reviews, `twinfork status` and the merge itself.
- Colours and fonts are compared: an element whose own text colour, background, border or font changed is an item, with a
  dot of the old colour and one of the new. Before, a restyled page could say “Nothing differs on this page”.
- The selected item is easier to find and judge: everything round it is dimmed, the lens opens where the element stands
  and fits its size, “Comment” opens inside the item's card, and the toolbar says its icons in words.

### Added

- Twinfork leads you to the change. When the open page has no difference, the middle of the screen says so and offers the
  pages that have one. A scenario the agent left in `.twinfork/scenarios/` plays by itself when the review opens. An item
  in a closed tab, a dialog or a popover opens it in both versions when you pick it, and a change only a state shows
  (hover, enabled, dark) opens in the lens in that state.
- Both versions follow more of what you do: typing, an editor's shortcuts and the page's own keys now repeat as clicks do.
  Zoom them together (25–400 %, ⌘ + / ⌘ −, pinch), pick the window the site sees — a laptop, a desktop, a phone, a tablet
  or your own size — and reload both with ↻.
- `npx twinfork update` installs the latest version; Twinfork looks for one once a day (`TWINFORK_NO_UPDATE_CHECK=1` turns
  that off). “Start over…” begins a review again, databases included. When a version does not come up, or its first page
  fails, the screen has a ready message for the agent.

### Fixed

- More apps can be reviewed: with a Service Worker, a strict Content-Security-Policy (nonce), SvelteKit, Vue Router and
  Nuxt, a sign-in form the server takes by POST or with a password alone, and a request that stays open (a chat, a game).
- Fewer false differences: a renamed heading is one item, not the block under it removed and added; values the server
  makes anew, session tokens and render times are set aside; and clicks on icon buttons, Radix tabs, comboboxes and
  renamed buttons repeat in the other version instead of parting the two.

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
