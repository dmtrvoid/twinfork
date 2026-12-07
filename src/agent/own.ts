// The environment of the version this agent runs in: what the keeper's proxy put in the agent's config.
// The capture masks it in the page's text and the React reader in the props, so a page that prints its own port or
// folder reads the same in both versions. One per page; unset — a page no keeper's proxy served.
import type { Own } from "../text/own.js";

let own: Own | undefined;

export const setOwn = (next: Own | undefined) => {
  own = next;
};

export const currentOwn = (): Own | undefined => own;
