---
description: Work through the review comments of .twinfork/feedback.md item by item
---

The person reviewed the work in Twinfork and sent comments back. Work through them.

1. Read `.twinfork/feedback.md` of the current branch (in the top folder of the checkout, not the folder you work in). If there is no file or it has no open items, say so and stop. “To the whole branch” is work too; about a comment under “Withdrawn” do nothing, and undo what was done only for it.
2. Go item by item. Leave the “Accepted” section alone: do not edit or redo it.
3. For each item use the commands of its “Commands” line (the id there is already shell-quoted, take it as is):
   - before the work: `npx --no-install twinfork reply <id> taken`;
   - if it is a question or you disagree, answer and do not change code: `npx --no-install twinfork reply <id> answer "<answer>"`;
   - otherwise make the change, then: `npx --no-install twinfork reply <id> done "<what changed, 1–2 sentences>"`.
4. Do not edit `.twinfork/state.json` by hand — only the `twinfork reply` commands change it.
5. At the end commit the code with `.twinfork/state.json` in one commit and briefly tell the person what was done for each item.
