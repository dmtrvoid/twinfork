// The services' logs of one version (`service-<name>.log`), from a place on: a service writes straight into its file.
import { open, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { ServiceLogs } from "../compare/service-log.js";

/** A step that writes more is read by its end. */
const READ_MAX = 256 * 1024;

export async function readServiceLogs(
  dir: string,
  since: Record<string, number> | null,
): Promise<ServiceLogs> {
  const files = await readdir(dir).catch(() => []);
  const out: ServiceLogs = {};
  for (const file of files.sort()) {
    const name = /^service-(.+)\.log$/.exec(file)?.[1];
    if (!name) continue;
    const log = await open(join(dir, file), "r");
    try {
      const end = (await log.stat()).size;
      if (!since) {
        out[name] = { end };
        continue;
      }
      // Shorter than it was: the service began anew, and its file with it.
      const mark = since[name] ?? 0;
      const asked = mark > end ? 0 : mark;
      const from = Math.max(asked, end - READ_MAX);
      const { buffer, bytesRead } = await log.read(Buffer.alloc(end - from), 0, end - from, from);
      const text = buffer.toString("utf8", 0, bytesRead);
      // Cut in the middle of a line: that line is no whole one.
      out[name] = { end, text: from > asked ? text.slice(text.indexOf("\n") + 1) : text };
    } finally {
      await log.close();
    }
  }
  return out;
}
