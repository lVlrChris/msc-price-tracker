// Stops someone from trying codes until one works. It counts wrong codes from everybody together:
// behind the cluster's proxy every request seems to come from the same place. So someone guessing
// can hold up pairing for a while, but never devices that are already paired.
const ALLOWED = 10;
const WINDOW_MS = 10 * 60_000;

export class Attempts {
  private wrong: number[] = [];
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  // Seconds until a code may be tried again; 0 when it may now.
  wait(): number {
    this.wrong = this.wrong.filter((at) => at > this.now() - WINDOW_MS);
    if (this.wrong.length < ALLOWED) return 0;
    return Math.ceil((this.wrong[0] + WINDOW_MS - this.now()) / 1000);
  }

  wasWrong(): void {
    this.wrong.push(this.now());
  }
}
