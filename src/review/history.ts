// A word of a conversation as one line of «History» in the files written for the agent. Pure.
import { indent } from "./markdown.js";
import { isQuestion } from "./notes.js";
import type { Message } from "./types.js";

export function historyLine(m: Message): string {
  const who = m.from === "person" ? "you" : "agent";
  switch (m.type) {
    case "remark":
      return `round ${m.round}, ${who}: ${isQuestion(m) ? "question" : "comment"} — ${indent(m.text, "    ")}`;
    case "accept":
      return `round ${m.round}, ${who}: accepted${m.note ? ` (${m.note})` : ""}`;
    case "unaccept":
      return `round ${m.round}, ${who}: acceptance undone`;
    case "taken":
      return `round ${m.round}, ${who}: taken`;
    case "done":
      return `round ${m.round}, ${who}: done${m.text ? ` — ${indent(m.text, "    ")}` : ""}`;
    case "answered":
      return `round ${m.round}, ${who}: answer${m.text ? ` — ${indent(m.text, "    ")}` : ""}`;
    case "objection":
      return `round ${m.round}, ${who}: objection on “${m.effect.label}”${m.text ? ` — ${indent(m.text, "    ")}` : ""}`;
    case "withdraw":
      return `round ${m.round}, ${who}: objection withdrawn`;
  }
}
