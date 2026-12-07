// A changed file of the branch map as the review keeps it (a `FileSubject`): one mapping for the keeper (service.ts
// `toReview`) and the portal's fixtures, so the place the review counts by — the group, and
// whether a component behind an action was drawn — is copied the same way in both. Types only, and the uid.
import type { FileSubject } from "../review/types.js";
import { fileUid } from "../review/uid.js";
import type { MapFile } from "./types.js";

/** `digest` — a hash of its changed lines against base: an accept holds while it is the same. */
export function fileSubjectOf(f: MapFile, digest?: string): FileSubject {
  return {
    kind: "file",
    uid: fileUid(f.path),
    label: f.path.split("/").pop() ?? f.path,
    detail: `+${f.added} −${f.removed}`,
    path: f.path,
    added: f.added,
    removed: f.removed,
    ...(digest !== undefined ? { digest } : {}),
    layer: f.layer,
    group: f.at.group,
    ...(f.at.group === "behind-action" && f.at.drawn !== undefined ? { drawn: f.at.drawn } : {}),
    ...(f.at.group === "behind-action" && f.at.module ? { module: true as const } : {}),
    ...(f.at.group === "behind-action" && f.at.passing ? { passing: true as const } : {}),
    ...(f.at.group === "behind-action" && f.at.touches ? { touches: f.at.touches } : {}),
    ...((f.at.group === "behind-action" || f.at.group === "seen") && f.at.inPart
      ? { inPart: f.at.inPart }
      : {}),
    ...(f.adapts?.length ? { adapts: f.adapts } : {}),
    ...((f.at.group === "behind-action" || f.at.group === "seen") && f.at.place
      ? { place: f.at.place }
      : {}),
    // The runs of its changed lines no item of its page shows; of a server file, those that took
    // a field out of an answer the web code still reads.
    ...((f.at.group === "seen" || f.at.group === "backend") && f.at.unshown?.length
      ? { unshown: f.at.unshown }
      : {}),
    // Of a file that waits by its place, the runs the screen cannot prove (a timer, touch, a browser).
    ...(f.beyond?.length ? { beyond: f.beyond } : {}),
  };
}
