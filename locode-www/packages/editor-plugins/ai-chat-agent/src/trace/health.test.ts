import { describe, expect, it } from 'vitest';
import {
  assessFirstTokenLatency,
  assessTurnDuration,
  assessTurnInputTokens,
  assessTurnOutputTokens,
} from './health';

describe('trace health thresholds', () => {
  it('grades turn duration with good/warn/critical thresholds', () => {
    expect(assessTurnDuration(7_500).level).toBe('good');
    expect(assessTurnDuration(12_000).level).toBe('warn');
    expect(assessTurnDuration(16_000).level).toBe('critical');
    expect(assessTurnDuration(undefined).level).toBe('neutral');
  });

  it('grades planner and specialist input tokens with role-specific budgets', () => {
    expect(assessTurnInputTokens('planner', 3_900).level).toBe('good');
    expect(assessTurnInputTokens('planner', 7_900).level).toBe('warn');
    expect(assessTurnInputTokens('planner', 8_100).level).toBe('critical');

    expect(assessTurnInputTokens('page-specialist', 5_900).level).toBe('good');
    expect(assessTurnInputTokens('page-specialist', 9_500).level).toBe('warn');
    expect(assessTurnInputTokens('page-specialist', 10_100).level).toBe('critical');
  });

  it('grades planner and specialist output tokens with role-specific budgets', () => {
    expect(assessTurnOutputTokens('planner', 1_900).level).toBe('good');
    expect(assessTurnOutputTokens('planner', 3_900).level).toBe('warn');
    expect(assessTurnOutputTokens('planner', 4_100).level).toBe('critical');

    expect(assessTurnOutputTokens('api-specialist', 3_900).level).toBe('good');
    expect(assessTurnOutputTokens('api-specialist', 7_900).level).toBe('warn');
    expect(assessTurnOutputTokens('api-specialist', 8_100).level).toBe('critical');
  });

  it('keeps first-token latency thresholds aligned with existing budgets', () => {
    expect(assessFirstTokenLatency(1_000).level).toBe('good');
    expect(assessFirstTokenLatency(2_000).level).toBe('warn');
    expect(assessFirstTokenLatency(3_500).level).toBe('critical');
  });
});
