// A leaf: per key, one piece of work after another.

/**
 * Per key, one change after another: a change starts once the key's earlier ones have settled
 * (failed ones too), and a key with nothing in line is forgotten.
 */
export class Serial {
  private tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, change: () => Promise<T>): Promise<T> {
    const turn = (this.tails.get(key) ?? Promise.resolve()).then(change);
    const tail = turn.catch(() => {});
    this.tails.set(key, tail);
    void tail.then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    return turn;
  }

  /** Every change of the key in line now has settled; never fails. */
  settled(key: string): Promise<void> {
    return this.run(key, async () => {});
  }
}
