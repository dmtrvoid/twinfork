---
description: Show how to add the Twinfork status line (✓ accepted/total · ✎ comments in progress)
---

The plugin cannot turn the status line on by itself: `statusLine` is set only in the user's settings. Do NOT edit the settings yourself.

Show the person this block and ask them to add it to `~/.claude/settings.json` themselves (if the file already has a `statusLine`, let them decide whether to replace it):

```json
{
  "statusLine": {
    "type": "command",
    "command": "npx --no-install twinfork adapter claude-code statusline"
  }
}
```

The line looks like `Twinfork ✓ 3/9 · ✎ 2`, and once every item is accepted — `Twinfork ✓ 9/9 · ready to merge`. Outside a branch under review it is empty. The `twinfork` package must be available in the project (`--no-install` does not download it).
