import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentStreamEvent } from '@local/claude-code-agent-runtime';
import { renderEvent } from '../apps/cwd/src/terminalRenderer.js';

type SchedulerEvent = Extract<AgentStreamEvent, { type: 'scheduler_status' }>;
type UserInputEvent = Extract<AgentStreamEvent, { type: 'user_input_status' }>;

function renderer() {
  const activity = { clear: vi.fn(), start: vi.fn(), update: vi.fn(), stop: vi.fn() };
  const thinking = { flush: vi.fn() };
  const output = { ensureNewline: vi.fn(), write: vi.fn() };
  const resolvePermission = vi.fn();
  const render = (event: AgentStreamEvent) =>
    renderEvent(
      event,
      { resolvePermission } as unknown as Parameters<typeof renderEvent>[1],
      {} as Parameters<typeof renderEvent>[2],
      '  ',
      activity as unknown as Parameters<typeof renderEvent>[4],
      thinking as unknown as Parameters<typeof renderEvent>[5],
      output as unknown as Parameters<typeof renderEvent>[6],
      { allowAll: false },
    );
  return { render, activity, thinking, output, resolvePermission };
}

afterEach(() => vi.restoreAllMocks());

describe('cwd queued input rendering', () => {
  it.each<UserInputEvent['status']>(['queued', 'applied'])(
    'acknowledges %s input without dispatching a permission request or assistant text',
    async (status) => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const run = renderer();
      await expect(
        run.render({
          type: 'user_input_status',
          id: 'input-1',
          sessionId: 'terminal-session',
          engineId: 'claude',
          status,
          queuedAt: 1,
          message: { id: 'message-1', role: 'user', content: 'Additional instructions' },
        }),
      ).resolves.toBe(false);
      expect(log).toHaveBeenCalledWith(`  [user_input] ${status}: input-1`);
      expect(run.output.ensureNewline).toHaveBeenCalledOnce();
      expect(run.output.write).not.toHaveBeenCalled();
      expect(run.resolvePermission).not.toHaveBeenCalled();
      expect(run.activity.update).toHaveBeenCalledWith(
        status === 'queued' ? 'Input queued' : 'Input applied',
        'input-1',
      );
    },
  );
});

describe('cwd scheduler status rendering', () => {
  it.each<SchedulerEvent['phase']>([
    'queued',
    'admitted',
    'waiting_rate_limit',
    'retrying',
    'resumed',
    'released',
    'failed',
  ])('handles %s without treating it as assistant text or a permission request', async (phase) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const run = renderer();
    const state =
      phase === 'queued'
        ? 'queued'
        : phase === 'waiting_rate_limit'
          ? 'waiting_rate_limit'
          : 'running';
    await expect(run.render({ type: 'scheduler_status', phase, state })).resolves.toBe(false);
    expect(log).toHaveBeenCalledWith(`  [scheduler] ${phase}: ${state}`);
    expect(run.output.ensureNewline).toHaveBeenCalledOnce();
    expect(run.output.write).not.toHaveBeenCalled();
    expect(run.resolvePermission).not.toHaveBeenCalled();
    if (phase === 'released' || phase === 'failed') {
      expect(run.activity.stop).toHaveBeenCalledOnce();
      expect(run.activity.update).not.toHaveBeenCalled();
    } else {
      expect(run.activity.update).toHaveBeenCalledWith(`Scheduler ${phase}`, state);
      expect(run.activity.stop).not.toHaveBeenCalled();
    }
  });

  it('shows rate-limit and retry evidence, including zero-valued counters', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const run = renderer();
    await run.render({
      type: 'scheduler_status',
      phase: 'waiting_rate_limit',
      state: 'waiting_rate_limit',
      attempt: 0,
      queueWaitMs: 0,
      limitingDimension: 'requests',
      retryAt: '2026-09-28T01:02:03Z',
      errorCode: 'RATE_LIMIT',
    });
    expect(log.mock.calls[0]?.[0]).toContain(
      'limit=requests, attempt=0, retryAt=2026-09-28T01:02:03Z',
    );
    expect(log.mock.calls[0]?.[0]).toContain('queued=');
    expect(log.mock.calls[0]?.[0]).toContain('error=RATE_LIMIT');
    expect(run.activity.update).toHaveBeenCalledWith(
      'Scheduler waiting_rate_limit',
      expect.any(String),
    );
  });

  it('keeps the exhaustive unknown-event guard', async () => {
    await expect(
      renderer().render({ type: 'future_unhandled_event' } as unknown as AgentStreamEvent),
    ).rejects.toThrow('Unhandled event:');
  });
});
