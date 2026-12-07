// Who the portal answers. A button on its page runs a branch's code (install, migrations,
// servers), so a request that changes something is taken only from the portal's own page — or
// from the CLI, which reads the token from `.twinfork/state/daemon.json`. Any other tab of the
// same browser is refused, a site on a proxy port of a pair included: `localhost` cookies and
// `Sec-Fetch-Site` do not tell ports apart, an exact `Origin` and the token do.
// The rule itself is src/refusal.ts, shared with the playground's guard.
import type { IncomingMessage } from "node:http";
import { newToken, refusal as refuse } from "../refusal.js";
import { TOKEN_HEADER, tokenMeta } from "./token.js";

export { newToken, tokenMeta };

/** Why the request is refused, or null (src/refusal.ts); the answer names the portal. */
export function refusal(req: IncomingMessage, port: number, token: string): string | null {
  const given = req.headers[TOKEN_HEADER];
  return refuse(
    {
      method: req.method,
      host: req.headers.host,
      origin: req.headers.origin,
      token: typeof given === "string" ? given : undefined,
    },
    port,
    token,
    "portal",
  );
}
