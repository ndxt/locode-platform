import { describe, expect, it } from 'vitest';
import type { RuntimeMessage } from '../packages/core/src/index.js';
import type { WebSubagentRunRecord } from '../packages/web/src/database.js';
import {
  analyzeLegacyPageMigration,
  buildPageMigrationPrompt,
  isPageWorkflowContinuation,
} from '../packages/locode-bridge/src/pageWorkflowMigration.js';

describe('Locode page workflow migration', () => {
  it('recovers a legacy timed-out page order once for the current protocol', () => {
    const messages = [
      assistantDelegate('call-1', pageWorkOrder('/workspace/账号管理/账号列表.page.json')),
    ];
    const first = analyzeLegacyPageMigration({
      messages,
      subagentRuns: [legacyPageRun()],
      resumedProtocolVersion: 'v1',
      currentProtocolVersion: 'v2',
    });

    expect(first.historicalRunIds).toEqual(['subrun-legacy']);
    expect(first.candidates).toHaveLength(1);
    expect(first.candidates[0]?.targetPathHash).toMatch(/^fnv1a-/);
    expect(buildPageMigrationPrompt(first.candidates, 'v2')).toContain(
      '立即分别调用 mcp__locode_page__delegate',
    );
    expect(buildPageMigrationPrompt(first.candidates, 'v2')).not.toContain('PageSchema');

    const repeated = analyzeLegacyPageMigration({
      messages,
      subagentRuns: [legacyPageRun()],
      resumedProtocolVersion: 'v1',
      currentProtocolVersion: 'v2',
      attempts: { [first.candidates[0]!.attemptKey]: new Date().toISOString() },
    });
    expect(repeated.candidates).toEqual([]);
  });

  it('does not migrate current-protocol or business failures', () => {
    const messages = [assistantDelegate('call-1', pageWorkOrder('/workspace/a.page.json'))];
    expect(
      analyzeLegacyPageMigration({
        messages,
        subagentRuns: [{ ...legacyPageRun(), pageWorkflowProtocolVersion: 'v2' }],
        resumedProtocolVersion: 'v2',
        currentProtocolVersion: 'v2',
      }).candidates,
    ).toEqual([]);
    expect(
      analyzeLegacyPageMigration({
        messages,
        subagentRuns: [{ ...legacyPageRun(), errorCode: 'AGENT_WRITE_CONFLICT' }],
        resumedProtocolVersion: 'v1',
        currentProtocolVersion: 'v2',
      }).candidates,
    ).toEqual([]);
  });

  it('recognizes short continuation commands but not unrelated requests', () => {
    expect(isPageWorkflowContinuation('继续')).toBe(true);
    expect(isPageWorkflowContinuation('完成剩余')).toBe(true);
    expect(isPageWorkflowContinuation('continue')).toBe(true);
    expect(isPageWorkflowContinuation('重新设计账号列表')).toBe(false);
  });
});

function assistantDelegate(id: string, workOrder: Record<string, unknown>): RuntimeMessage {
  return {
    id: `message-${id}`,
    role: 'assistant',
    content: '',
    toolCalls: [
      {
        id,
        name: 'mcp__locode_page__delegate',
        input: { work_order: workOrder },
      },
    ],
  };
}

function pageWorkOrder(path: string): Record<string, unknown> {
  return {
    applicationId: 'app-1',
    page: {
      fileId: 'page-account-list',
      moduleId: 'account-module',
      name: '账号列表',
      path,
      kind: 'list',
      mode: 'create',
      components: ['table'],
    },
    primaryKey: 'accountId',
    fields: [{ name: 'accountId', label: '账号ID', type: 'string', required: true }],
    apis: [],
    features: ['分页'],
    actions: ['查看'],
    referencedPages: [],
    acceptanceCriteria: ['页面可查询'],
  };
}

function legacyPageRun(): WebSubagentRunRecord {
  const timestamp = '2026-08-20T05:35:00.000Z';
  return {
    id: 'record-legacy',
    runId: 'subrun-legacy',
    rootRunId: 'root-legacy',
    traceId: 'trace-legacy',
    agentId: 'agent-legacy',
    displayName: '旧页面任务',
    colorIndex: 0,
    role: 'locode-page-writer',
    description: '生成账号列表',
    access: 'write',
    writeScopes: ['/workspace/账号管理/账号列表.page.json'],
    background: true,
    state: 'incomplete',
    errorCode: 'AGENT_PERMISSION_TIMEOUT',
    summary: 'waiting for Write permission',
    createdAt: timestamp,
    completedAt: timestamp,
    updatedAt: timestamp,
  };
}
