---
description: Work through the tasks the person set on page elements in Drawbridge or Agentation
---

The person set tasks on page elements in Drawbridge or Agentation. Bring them into Twinfork and work through them.

1. Get the tasks in:
   - if the person pasted Agentation markdown into the chat, save it to a temp file and run `npx --no-install twinfork tasks import <file>`;
   - otherwise, if `.twinfork/tasks.md` has no open tasks, run `npx --no-install twinfork tasks import` (it reads Drawbridge's `.moat/moat-tasks-detail.json` of the main checkout).
   Work on the branch of the current worktree, never on main.
2. Read `.twinfork/tasks.md`. Go task by task, using the commands of its “Commands” line (the id there is already shell-quoted, take it as is):
   - before the work: `npx --no-install twinfork reply <id> taken`;
   - if it is a question or you disagree, answer and do not change code: `npx --no-install twinfork reply <id> answer "<answer>"`;
   - otherwise make the change, then: `npx --no-install twinfork reply <id> done "<what changed, 1–2 sentences>"`.
3. Do not edit `.twinfork/state.json` by hand — only the `twinfork reply` commands change it.
4. At the end commit the code with `.twinfork/state.json` in one commit and briefly tell the person what was done for each task.
