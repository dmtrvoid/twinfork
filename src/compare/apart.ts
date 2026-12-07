// The two versions stand on different addresses, and nothing is on its way that could bring them
// together. The one place that answers, for a pair of addresses, whether its snapshots can be compared by address:
// `null` — yes, or not yet; `meet` — the wait is out, say it and send the other version over, once; `never` — it was
// sent and does not stay there, so what each shows is compared as it is. What «on its way» means is the caller's:
// `settled` holds Catchup, a replay, a login, a version sent along after Back. Time is measured only while that holds.

import { APART_WAIT_MS } from "../text/rules.js";

export type Parting = "meet" | "never";

export class Apart {
  /** The pair of addresses being waited out, and since when; null — none. */
  private key: string | null = null;
  private since = 0;
  /** The leader's address the other version was sent to: once for an address. */
  private sent: string | null = null;
  /** The pair given up on: told once. */
  private given: string | null = null;

  /** `leader`, `other` — the addresses of the versions' snapshots, null — no snapshot yet. */
  look(leader: string | null, other: string | null, settled: boolean, now: number): Parting | null {
    if (leader === null || other === null) return null;
    if (leader === other) {
      this.forget();
      return null;
    }
    const key = `${leader}\n${other}`;
    if (key !== this.key || !settled) {
      this.key = key;
      this.since = now;
      return null;
    }
    if (now - this.since < APART_WAIT_MS || key === this.given) return null;
    this.since = now;
    if (this.sent !== leader) {
      this.sent = leader;
      return "meet";
    }
    this.given = key;
    return "never";
  }

  /** They stand together, or something walks them anew (a run, another app): all is to be seen again. */
  forget() {
    this.key = null;
    this.sent = null;
    this.given = null;
  }
}
