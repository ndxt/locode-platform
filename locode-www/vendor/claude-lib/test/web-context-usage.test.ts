import React from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { AgentStreamEvent } from '../packages/core/src/protocol/events.js';
import { ChatTimeline } from '../packages/web-ui/src/chat/ChatTimeline.js';
import { ContextUsageRing } from '../packages/web-ui/src/chat/ContextUsageRing.js';
import { ContextUsageSummary } from '../packages/web-ui/src/chat/ContextUsageSummary.js';
import { CompactCard } from '../packages/web-ui/src/chat/TimelineStatusCards.js';
import { getLatestContextUsage } from '../packages/web-ui/src/chat/commands/commandRunner.js';
import {
  appendLocalContextTimelineItem,
  createRuntimeEventRecord,
  reduceTimelineEvent,
} from '../packages/web-ui/src/chat/timelineReducer.js';
import type { TimelineItem } from '../packages/web-ui/src/chat/types.js';

type ContextEvent = Extract<AgentStreamEvent, { type: 'context_usage' }>;
const now = Date.UTC(2026, 8, 23, 12);
function measurement(overrides: Partial<ContextEvent> = {}): ContextEvent {
  return {
    type: 'context_usage',
    sessionId: 'main-session',
    status: 'ok',
    mode: 'compact',
    messageCount: 3,
    bodyChars: 20,
    toolResultChars: 10,
    inputTokensEstimate: 2100,
    maxInputTokens: 1000000,
    warnAt: 900000,
    compactAt: 950000,
    blockAt: 990000,
    measuredAt: now,
    estimateSource: 'local',
    breakdown: {
      systemTokens: 100,
      toolSchemaTokens: 200,
      messageTokens: 300,
      toolResultTokens: 400,
      reasoningTokens: 500,
      imageTokens: 600,
    },
    sourceBreakdown: {
      skillEntryTokens: 80,
      skillReferenceTokens: 120,
      toolResultTokens: 150,
      historyTokens: 300,
      unattributedTokens: 50,
    },
    providerInputTokens: 3456,
    modelRequestId: 'request-1',
    ...overrides,
  };
}

beforeEach(async () => {
  await changeLanguage('en-US');
});

describe('current context selection', () => {
  it('keeps /context snapshots historical after live usage falls following compaction', () => {
    const initial = measurement({ inputTokensEstimate: 195000, status: 'compact' });
    let items = reduceTimelineEvent([], initial, now);
    items = appendLocalContextTimelineItem(items, getLatestContextUsage(items, [])!, now + 1);
    items = reduceTimelineEvent(
      items,
      measurement({ inputTokensEstimate: 25000, measuredAt: now + 2 }),
      now + 2,
    );
    expect(getLatestContextUsage(items, [], 'main-session')).toMatchObject({
      inputTokensEstimate: 25000,
      status: 'ok',
      measuredAt: now + 2,
    });
    expect(items.at(-1)).toMatchObject({
      snapshot: true,
      inputTokensEstimate: 195000,
      compactAt: 950000,
    });
  });

  it('excludes child measurements, other sessions, and legacy /context snapshots', () => {
    const main = createRuntimeEventRecord(measurement(), now);
    const child = createRuntimeEventRecord(
      measurement({ agentId: 'child', measuredAt: now + 1 }),
      now + 1,
    );
    const other = createRuntimeEventRecord(
      measurement({ sessionId: 'other-session', measuredAt: now + 2 }),
      now + 2,
    );
    const legacySnapshot: TimelineItem = {
      ...measurement({ measuredAt: now + 3, inputTokensEstimate: 900000 }),
      type: 'context',
      id: 'local_context_legacy',
      createdAt: now + 3,
      updatedAt: now + 3,
    };
    expect(
      getLatestContextUsage([legacySnapshot], [main, child, other], 'main-session'),
    ).toMatchObject({
      sessionId: 'main-session',
      inputTokensEstimate: 2100,
    });
    expect(getLatestContextUsage([], [child], 'main-session')).toBeUndefined();
    expect(getLatestContextUsage([legacySnapshot], [], 'main-session')).toBeUndefined();
  });

  it('orders by measurement time even when received out of order and retains request details', () => {
    const fresh = measurement({ measuredAt: now + 2 });
    let items = reduceTimelineEvent([], fresh, now + 3);
    items = reduceTimelineEvent(
      items,
      measurement({ measuredAt: now, inputTokensEstimate: 99 }),
      now + 4,
    );
    const raw = [createRuntimeEventRecord(measurement({ measuredAt: now + 1 }), now + 5)];
    expect(getLatestContextUsage(items, raw, 'main-session')).toMatchObject({
      measuredAt: now + 2,
      inputTokensEstimate: 2100,
      providerInputTokens: 3456,
      modelRequestId: 'request-1',
      breakdown: fresh.breakdown,
      sourceBreakdown: fresh.sourceBreakdown,
    });
  });

  it('uses receive time for legacy events and clears omitted details on a new event', () => {
    let items = reduceTimelineEvent([], measurement(), now);
    items = reduceTimelineEvent(
      items,
      measurement({
        measuredAt: undefined,
        breakdown: undefined,
        sourceBreakdown: undefined,
        estimateSource: undefined,
        providerInputTokens: undefined,
        modelRequestId: undefined,
      }),
      now + 2,
    );
    expect(getLatestContextUsage(items, [])).toMatchObject({
      measuredAt: now + 2,
      providerInputTokens: undefined,
      modelRequestId: undefined,
    });
    expect(getLatestContextUsage(items, [])?.breakdown).toBeUndefined();
    expect(getLatestContextUsage(items, [])?.sourceBreakdown).toBeUndefined();
  });
});

describe('context presentation', () => {
  it('keeps source attribution in historical snapshots without replacing fresh measurements', () => {
    let items = reduceTimelineEvent([], measurement(), now);
    items = appendLocalContextTimelineItem(items, getLatestContextUsage(items, [])!, now + 1);
    items = reduceTimelineEvent(
      items,
      measurement({ sourceBreakdown: undefined, measuredAt: now + 2 }),
      now + 2,
    );
    expect(items.find((item) => item.type === 'context' && item.snapshot)).toMatchObject({
      sourceBreakdown: measurement().sourceBreakdown,
    });
    expect(getLatestContextUsage(items, [])?.sourceBreakdown).toBeUndefined();
  });

  it('shows five source bars with the parent denominator, without adding them to context or provider usage', () => {
    const usage = measurement({ estimateSource: 'adapter' });
    const html = renderToString(React.createElement(ContextUsageSummary, { usage }));
    for (const label of [
      'Skill entries',
      'Skill references',
      'Other tool results',
      'Conversation history',
      'Unattributed',
    ])
      expect(html).toContain(label);
    expect(html.match(/<meter /g)).toHaveLength(5);
    expect(html.match(/max="700"/g)).toHaveLength(5);
    expect(html).toContain('already included in the total; not provider usage');
    expect(html).toContain('2,100');
    expect(html).not.toContain('2,800');
    const ring = renderToString(React.createElement(ContextUsageRing, { usage }));
    expect(ring).toContain('Skill references: 120');
    expect(ring).toContain('--context-progress:0.21%');
  });

  it('distinguishes unmeasured sources from measured zero values', () => {
    const missing = renderToString(
      React.createElement(ContextUsageSummary, {
        usage: measurement({ sourceBreakdown: undefined }),
      }),
    );
    expect(missing).toContain('Source attribution not measured');
    expect(missing).not.toContain('<meter ');
    const zero = renderToString(
      React.createElement(ContextUsageSummary, {
        usage: measurement({
          sourceBreakdown: {
            skillEntryTokens: 0,
            skillReferenceTokens: 0,
            toolResultTokens: 0,
            historyTokens: 0,
            unattributedTokens: 0,
          },
        }),
      }),
    );
    expect(zero).not.toContain('Source attribution not measured');
    expect(zero.match(/value="0"/g)).toHaveLength(5);
  });
  it('pins current usage above chronological messages and labels historical snapshots', () => {
    let items = reduceTimelineEvent([], measurement(), now);
    items.push({
      type: 'assistant',
      id: 'answer',
      messageId: 'answer',
      text: 'Historical answer',
      streaming: false,
      createdAt: now + 1,
      updatedAt: now + 1,
    });
    items = appendLocalContextTimelineItem(items, getLatestContextUsage(items, [])!, now + 2);
    const html = renderToString(
      React.createElement(ChatTimeline, {
        items,
        running: false,
        currentSessionId: 'main-session',
        pendingPermissions: [],
        onResolvePermission() {},
        onRetryLastError() {},
        onOpenFile() {},
      }),
    );
    expect(html.match(/Current context/g)).toHaveLength(1);
    expect(html).toContain('Context snapshot');
    expect(html).toContain('Updated:');
    expect(html).toContain('Measured:');
    expect(html.indexOf('Current context')).toBeLessThan(html.indexOf('class="chat-timeline"'));
    expect(html.indexOf('Historical answer')).toBeLessThan(html.indexOf('Context snapshot'));
  });

  it('shows local breakdown and provider actual input separately without adding the totals', () => {
    const html = renderToString(React.createElement(ContextUsageSummary, { usage: measurement() }));
    expect(html).toContain('2,100');
    expect(html).toContain('1,000,000');
    expect(html).toContain('Estimate breakdown');
    for (const label of [
      'System prompt',
      'Tool schemas',
      'Messages',
      'Tool results',
      'Reasoning',
      'Images',
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('Provider input (latest request)');
    expect(html).toContain('3,456');
    expect(html).not.toContain('5,556');
    const ring = renderToString(React.createElement(ContextUsageRing, { usage: measurement() }));
    expect(ring).toContain('--context-progress:0.21%');
    expect(ring).toContain('Provider input (latest request): 3,456');
    expect(ring).toContain('System prompt: 100');
  });

  it('does not show a different session or a child as the current context', () => {
    const items = reduceTimelineEvent([], measurement({ agentId: 'child' }), now);
    const html = renderToString(
      React.createElement(ChatTimeline, {
        items,
        running: false,
        currentSessionId: 'main-session',
        pendingPermissions: [],
        contextUsage: measurement({ sessionId: 'old-session' }),
        onResolvePermission() {},
        onRetryLastError() {},
        onOpenFile() {},
      }),
    );
    expect(html).not.toContain('Current context');
  });

  it('renders current context and a skipped compaction in Chinese', async () => {
    await changeLanguage('zh-CN');
    const context = renderToString(
      React.createElement(ContextUsageSummary, { usage: measurement({ status: 'blocked' }) }),
    );
    expect(context).toContain('当前上下文');
    expect(context).toContain('更新时间');
    expect(context).toContain('估算分项');
    expect(context).toContain('最近请求的供应商输入');
    expect(context).toContain('技能参考资料');
    expect(context).toContain('已计入总量；非供应商实测');
    expect(context).toContain('已达上限');
    const compact = renderToString(
      React.createElement(CompactCard, {
        item: {
          type: 'compact',
          id: 'compact',
          createdAt: now,
          updatedAt: now,
          metadata: { compacted: false },
        },
      }),
    );
    expect(compact).toContain('已跳过上下文压缩');
    expect(compact).not.toContain('上下文已压缩');
  });

  it.each([
    [{ outcome: 'compacted', compacted: true }, 'Context compacted'],
    [{ outcome: 'skipped', compacted: false }, 'Context compaction skipped'],
    [{ outcome: 'failed', compacted: false }, 'Context compaction failed'],
    [{ compacted: true }, 'Context compacted'],
    [{ compacted: false }, 'Context compaction skipped'],
    [{}, 'Context compaction record (result unknown)'],
    [undefined, 'Context compaction record (result unknown)'],
  ])('renders compaction outcome %# accurately for new and restored records', (metadata, title) => {
    const html = renderToString(
      React.createElement(CompactCard, {
        item: { type: 'compact', id: 'compact', createdAt: now, updatedAt: now, metadata },
      }),
    );
    expect(html).toContain(title);
    if (title !== 'Context compacted') expect(html).not.toContain('Context compacted');
  });

  it('shows actual before/after and unmet target without mislabeling a reduced local fallback', () => {
    const html = renderToString(
      React.createElement(CompactCard, {
        item: {
          type: 'compact',
          id: 'compact',
          createdAt: now,
          updatedAt: now,
          metadata: {
            outcome: 'compacted',
            compacted: true,
            inputTokensBefore: 300000,
            inputTokensAfter: 250000,
            targetInputTokens: 200000,
            statusReason: 'target_not_reached',
            summaryFallbackReason: 'summary_failed',
          },
        },
      }),
    );
    expect(html).toContain('Context compacted');
    expect(html).toContain('300,000');
    expect(html).toContain('250,000');
    expect(html).toContain('Context still exceeds the target');
    expect(html).toContain('Target: 200,000 tokens');
  });
});
