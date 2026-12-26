// Which versions are still to sign in. A run waits for it (`Runner.start`): the sign-in reloads the page and leads it away, and a
// step sent into it is lost. Known from the agents' own words — from the first moment of a document, before the sign-in begins.
import { SIDES, type Side } from "../types.js";
import type { LoginState, Snapshot } from "./protocol.js";

export class SigningIn {
  /** The version's agent is not done with its sign-in (`hello.signsIn`, `signs-in`). */
  private on: Record<Side, boolean> = { base: false, branch: false };
  /** It signed in just now: the page that led to is still being drawn, and the app may lead it on by itself. */
  private landing: Record<Side, boolean> = { base: false, branch: false };

  said(side: Side, on: boolean) {
    this.on[side] = on;
  }

  login(side: Side, state: LoginState) {
    if (state === "trying") this.landing[side] = true;
    else if (state === "failed" || state === "guest") this.landing[side] = false;
  }

  snapshot(side: Side, s: Pick<Snapshot, "login" | "loading">) {
    this.login(side, s.login);
    if (!this.on[side] && s.login !== "trying" && !s.loading) this.landing[side] = false;
  }

  /** The versions a run has to wait for. */
  get sides(): Side[] {
    return SIDES.filter((s) => this.on[s] || this.landing[s]);
  }
}
