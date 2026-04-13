import type { CSSProperties } from 'react';
import type {
  AgentTraceRole,
  AgentTraceWarningSeverity,
} from '@shenbi/ai-contracts';

export type TraceHealthLevel = 'good' | 'warn' | 'critical' | 'neutral';

export interface TraceHealthResult {
  level: TraceHealthLevel;
  reason?: string;
}

interface ThresholdBudget {
  goodMax: number;
  warnMax: number;
  warnReason: string;
  criticalReason: string;
}

type TraceHealthTone = {
  color: string;
  backgroundColor: string;
  borderColor: string;
};

const TRACE_HEALTH_TONES: Record<Exclude<TraceHealthLevel, 'neutral'>, TraceHealthTone> = {
  good: {
    color: 'var(--trace-health-good)',
    backgroundColor: 'var(--trace-health-good-bg)',
    borderColor: 'var(--trace-health-good-border)',
  },
  warn: {
    color: 'var(--trace-health-warn)',
    backgroundColor: 'var(--trace-health-warn-bg)',
    borderColor: 'var(--trace-health-warn-border)',
  },
  critical: {
    color: 'var(--trace-health-critical)',
    backgroundColor: 'var(--trace-health-critical-bg)',
    borderColor: 'var(--trace-health-critical-border)',
  },
};

function evaluateThreshold(
  value: number | undefined,
  budget: ThresholdBudget,
): TraceHealthResult {
  if (value === undefined || value <= 0) {
    return { level: 'neutral' };
  }
  if (value <= budget.goodMax) {
    return { level: 'good' };
  }
  if (value <= budget.warnMax) {
    return {
      level: 'warn',
      reason: budget.warnReason,
    };
  }
  return {
    level: 'critical',
    reason: budget.criticalReason,
  };
}

export function assessSessionTotalDuration(durationMs: number | undefined): TraceHealthResult {
  return evaluateThreshold(durationMs, {
    goodMax: 20_000,
    warnMax: 45_000,
    warnReason: '总耗时接近预算上限',
    criticalReason: '总耗时超出预算',
  });
}

export function assessSlowestTurnDuration(durationMs: number | undefined): TraceHealthResult {
  return evaluateThreshold(durationMs, {
    goodMax: 8_000,
    warnMax: 15_000,
    warnReason: '最慢 turn 偏慢',
    criticalReason: '最慢 turn 明显超时',
  });
}

export function assessTurnDuration(durationMs: number | undefined): TraceHealthResult {
  return evaluateThreshold(durationMs, {
    goodMax: 8_000,
    warnMax: 15_000,
    warnReason: '本轮耗时偏慢',
    criticalReason: '本轮耗时明显超时',
  });
}

export function assessFirstTokenLatency(latencyMs: number | undefined): TraceHealthResult {
  return evaluateThreshold(latencyMs, {
    goodMax: 1_500,
    warnMax: 3_000,
    warnReason: '首 token 延迟偏高',
    criticalReason: '首 token 延迟过高',
  });
}

export function assessPromptChars(charCount: number | undefined): TraceHealthResult {
  return evaluateThreshold(charCount, {
    goodMax: 12_000,
    warnMax: 24_000,
    warnReason: 'prompt 体积偏大',
    criticalReason: 'prompt 体积过大',
  });
}

export function assessOutputBytes(byteCount: number | undefined): TraceHealthResult {
  return evaluateThreshold(byteCount, {
    goodMax: 20_000,
    warnMax: 50_000,
    warnReason: '输出体积偏大',
    criticalReason: '输出体积过大',
  });
}

export function assessRepairCount(count: number | undefined): TraceHealthResult {
  if (count === 0) {
    return { level: 'good' };
  }
  return evaluateThreshold(count, {
    goodMax: 1,
    warnMax: 2,
    warnReason: 'repair 次数偏多',
    criticalReason: 'repair 次数过多',
  });
}

export function assessToolRetryCount(count: number | undefined): TraceHealthResult {
  if (count === 0) {
    return { level: 'good' };
  }
  return evaluateThreshold(count, {
    goodMax: 0,
    warnMax: 1,
    warnReason: '已有 tool 重试',
    criticalReason: 'tool 重试次数过多',
  });
}

export function assessTurnInputTokens(
  role: AgentTraceRole,
  inputTokens: number | undefined,
): TraceHealthResult {
  if (role === 'planner') {
    return evaluateThreshold(inputTokens, {
      goodMax: 4_000,
      warnMax: 8_000,
      warnReason: 'planner 输入 token 偏高',
      criticalReason: 'planner 输入 token 过高',
    });
  }
  return evaluateThreshold(inputTokens, {
    goodMax: 6_000,
    warnMax: 10_000,
    warnReason: 'specialist 输入 token 偏高',
    criticalReason: 'specialist 输入 token 过高',
  });
}

export function assessTurnOutputTokens(
  role: AgentTraceRole,
  outputTokens: number | undefined,
): TraceHealthResult {
  if (role === 'planner') {
    return evaluateThreshold(outputTokens, {
      goodMax: 2_000,
      warnMax: 4_000,
      warnReason: 'planner 输出 token 偏高',
      criticalReason: 'planner 输出 token 过高',
    });
  }
  return evaluateThreshold(outputTokens, {
    goodMax: 4_000,
    warnMax: 8_000,
    warnReason: 'specialist 输出 token 偏高',
    criticalReason: 'specialist 输出 token 过高',
  });
}

export function assessTurnTokens(
  role: AgentTraceRole,
  totalTokens: number | undefined,
): TraceHealthResult {
  if (role === 'planner') {
    return evaluateThreshold(totalTokens, {
      goodMax: 6_000,
      warnMax: 12_000,
      warnReason: '接近 planner token 预算',
      criticalReason: '超出 planner token 预算',
    });
  }
  return evaluateThreshold(totalTokens, {
    goodMax: 10_000,
    warnMax: 18_000,
    warnReason: '接近 specialist token 预算',
    criticalReason: '超出 specialist token 预算',
  });
}

export function assessBooleanRisk(
  flagged: boolean,
  criticalReason: string,
): TraceHealthResult {
  return flagged
    ? {
      level: 'critical',
      reason: criticalReason,
    }
    : {
      level: 'good',
    };
}

export function assessWarningSeverity(
  severity: AgentTraceWarningSeverity | undefined,
): TraceHealthLevel {
  if (severity === 'error') {
    return 'critical';
  }
  if (severity === 'warn') {
    return 'warn';
  }
  return 'neutral';
}

function resolveTone(level: TraceHealthLevel): TraceHealthTone | undefined {
  if (level === 'neutral') {
    return undefined;
  }
  return TRACE_HEALTH_TONES[level];
}

export function getTraceHealthTextStyle(level: TraceHealthLevel): CSSProperties | undefined {
  const tone = resolveTone(level);
  if (!tone) {
    return undefined;
  }
  return {
    color: tone.color,
  };
}

export function getTraceHealthSurfaceStyle(level: TraceHealthLevel): CSSProperties | undefined {
  const tone = resolveTone(level);
  if (!tone) {
    return undefined;
  }
  return {
    borderColor: tone.borderColor,
    backgroundColor: tone.backgroundColor,
  };
}

export function getTraceHealthBadgeStyle(level: TraceHealthLevel): CSSProperties | undefined {
  const tone = resolveTone(level);
  if (!tone) {
    return undefined;
  }
  return {
    color: tone.color,
    borderColor: tone.borderColor,
    backgroundColor: tone.backgroundColor,
  };
}

export function getTraceHealthDotStyle(level: TraceHealthLevel): CSSProperties | undefined {
  const tone = resolveTone(level);
  if (!tone) {
    return undefined;
  }
  return {
    backgroundColor: tone.color,
  };
}
