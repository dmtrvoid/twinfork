// The agent's only line to the portal: postMessage across the iframe boundary. `post` wraps a
// message in the envelope (marker, pair, side) and sends it to the portal's exact origin;
// `listen` accepts only messages from that origin and that window, and hands each to its
// handler. The handler table is total: a new PortalMessage type without a handler here does
// not typecheck.
import {
  type AgentConfig,
  type AgentMessage,
  isWire,
  type PortalMessage,
} from "../compare/protocol.js";

export type PortalHandlers = {
  [T in PortalMessage["type"]]: (
    m: Extract<PortalMessage, { type: T }>,
    ports: readonly MessagePort[],
  ) => void;
};

export interface Channel {
  post(msg: AgentMessage): void;
  listen(handlers: PortalHandlers): void;
}

export function openChannel(cfg: Pick<AgentConfig, "pair" | "side" | "portalOrigin">): Channel {
  return {
    post: (msg) =>
      window.parent.postMessage(
        { twinfork: 1, pair: cfg.pair, side: cfg.side, ...msg },
        cfg.portalOrigin,
      ),
    listen(handlers) {
      addEventListener("message", (e: MessageEvent) => {
        if (e.origin !== cfg.portalOrigin || e.source !== window.parent || !isWire(e.data)) return;
        const m = e.data as unknown as PortalMessage;
        // A type this agent does not know (a newer portal) is ignored.
        if (!Object.hasOwn(handlers, m.type)) return;
        (handlers[m.type] as (m: PortalMessage, ports: readonly MessagePort[]) => void)(m, e.ports);
      });
    },
  };
}
