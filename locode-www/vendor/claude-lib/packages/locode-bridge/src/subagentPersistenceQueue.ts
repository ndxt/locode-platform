import type { SubagentRun } from '@local/claude-code-agent-runtime/browser';

const TERMINAL = new Set<SubagentRun['state']>([
  'completed',
  'incomplete',
  'failed',
  'conflicted',
  'canceled',
  'interrupted',
]);

/** One in-flight save and one latest pending snapshot per child, rather than a save per token. */
export class SubagentPersistenceQueue {
  private readonly pending = new Map<string, SubagentRun>();
  private readonly terminalRuns = new Set<string>();
  private draining?: Promise<void>;
  private closed = false;

  constructor(
    private readonly persist: (run: SubagentRun) => Promise<unknown>,
    private readonly onError: (error: unknown) => void,
  ) {}

  enqueue(run: SubagentRun): void {
    if (this.closed || (this.terminalRuns.has(run.runId) && !TERMINAL.has(run.state))) return;
    if (TERMINAL.has(run.state)) this.terminalRuns.add(run.runId);
    this.pending.set(run.runId, run);
    this.startDrain();
  }

  async flush(): Promise<void> {
    while (this.draining) await this.draining;
  }

  close(): void {
    this.closed = true;
    // Finish already accepted snapshots, especially a queued terminal. Do not
    // start receiving events from a replacement session through this queue.
  }

  private startDrain(): void {
    if (this.draining) return;
    this.draining = this.drain().finally(() => {
      this.draining = undefined;
      if (this.pending.size > 0) this.startDrain();
    });
  }

  private async drain(): Promise<void> {
    while (this.pending.size > 0) {
      const next =
        [...this.pending.values()].find((run) => TERMINAL.has(run.state)) ??
        this.pending.values().next().value!;
      this.pending.delete(next.runId);
      try {
        await this.persist(next);
      } catch (error) {
        this.onError(error);
      }
    }
  }
}
