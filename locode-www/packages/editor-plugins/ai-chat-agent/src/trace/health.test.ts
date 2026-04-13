import { describe, expect, it } from 'vitest';
import {
  assessFirstTokenLatency,
  assessPromptChars,
  assessRepairCount,
  assessSessionTotalDuration,
  assessToolRetryCount,
  assessTurnTokens,
} from './health';

describe('trace health budgets', () => {
  it('classifies session duration with fixed thresholds', () => {
    expect(assessSessionTotalDuration(20_000).level).toBe('good');
    expect(assessSessionTotalDuration(20_001).level).toBe('warn');
    expect(assessSessionTotalDuration(45_001).level).toBe('critical');
  });

  it('classifies first-token latency with fixed thresholds', () => {
    expect(assessFirstTokenLatency(1_500).level).toBe('good');
    expect(assessFirstTokenLatency(1_501).level).toBe('warn');
    expect(assessFirstTokenLatency(3_001).level).toBe('critical');
  });

  it('uses different token budgets for planner and specialist turns', () => {
    expect(assessTurnTokens('planner', 6_000).level).toBe('good');
    expect(assessTurnTokens('planner', 6_001).level).toBe('warn');
    expect(assessTurnTokens('planner', 12_001).level).toBe('critical');

    expect(assessTurnTokens('page-specialist', 10_000).level).toBe('good');
    expect(assessTurnTokens('page-specialist', 10_001).level).toBe('warn');
    expect(assessTurnTokens('page-specialist', 18_001).level).toBe('critical');
  });

  it('classifies prompt size thresholds', () => {
    expect(assessPromptChars(12_000).level).toBe('good');
    expect(assessPromptChars(12_001).level).toBe('warn');
    expect(assessPromptChars(24_001).level).toBe('critical');
  });

  it('classifies repair counts', () => {
    expect(assessRepairCount(1).level).toBe('good');
    expect(assessRepairCount(2).level).toBe('warn');
    expect(assessRepairCount(3).level).toBe('critical');
  });

  it('classifies tool retry counts', () => {
    expect(assessToolRetryCount(0).level).toBe('good');
    expect(assessToolRetryCount(1).level).toBe('warn');
    expect(assessToolRetryCount(2).level).toBe('critical');
  });
});
