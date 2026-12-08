import { BackgroundWork } from '../../src/modules/email/background-work.js';

interface Work {
  name: string;
  work: () => Promise<unknown>;
}

/**
 * Background work a test controls. `hold` keeps the work until `runAll`, so
 * a test sees what a request left for after its response; `immediate`
 * starts it at once, as in production, and `settle` waits for it.
 */
export class TestBackgroundWork extends BackgroundWork {
  private readonly held: Work[] = [];
  private readonly running: Promise<void>[] = [];
  /** Work that threw, which production would only log. */
  readonly failures: { name: string; error: unknown }[] = [];

  constructor(private readonly mode: 'hold' | 'immediate' = 'hold') {
    super();
  }

  /** The names of the work held, in order. */
  get names(): string[] {
    return this.held.map(({ name }) => name);
  }

  run(name: string, work: () => Promise<unknown>): void {
    if (this.mode === 'hold') this.held.push({ name, work });
    else this.running.push(this.start({ name, work }));
  }

  /** Runs the held work one by one, and any work it holds in turn. */
  async runAll(): Promise<void> {
    for (let next = this.held.shift(); next; next = this.held.shift()) {
      await this.start(next);
    }
  }

  /** Waits for the work started so far, and any work it starts. */
  async settle(): Promise<void> {
    while (this.running.length > 0) {
      await Promise.all(this.running.splice(0));
    }
  }

  clear(): void {
    this.held.length = 0;
    this.failures.length = 0;
  }

  private async start({ name, work }: Work): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.failures.push({ name, error });
    }
  }
}
