---
description: Stop Twinfork's reviews and its background process; worktrees and data stay
---

The person wants Twinfork stopped — for example to pick up a new build, or because no terminal is open to stop it from.

1. Run `npx --no-install twinfork stop --all` in the repository. It stops every review's processes and the background keeper; nothing is deleted.
2. If it fails, show its message as it is and stop: do not kill processes by hand. A keeper of another build is named with its pid — leave it to the person.
3. Say what it stopped. Starting again is `npx --no-install twinfork` (or `/twinfork-open` for the current branch).

Do not use `npx --no-install twinfork clean`: it removes the reviews' worktrees and data.
