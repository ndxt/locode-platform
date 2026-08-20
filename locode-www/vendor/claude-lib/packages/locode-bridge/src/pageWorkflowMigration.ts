import type { RuntimeMessage } from '@local/claude-code-agent-runtime/browser';
import type { WebSubagentRunRecord } from '@local/claude-code-agent-web';
import {
  LOCODE_PAGE_DELEGATE_TOOL_NAME,
  parseLocodePageWorkOrder,
  type LocodePageWorkOrder,
} from './locodePageRuntimeTools.js';
import { stableFingerprint } from './runtimeIdentity.js';

const LEGACY_TRANSIENT_CODES = new Set([
  'AGENT_TIMEOUT',
  'AGENT_PERMISSION_TIMEOUT',
  'AGENT_HOST_RESTARTED',
]);

export interface LegacyPageMigrationCandidate {
  workOrder: LocodePageWorkOrder;
  workOrderHash: string;
  targetPath: string;
  targetPathHash: string;
  attemptKey: string;
  sourceToolCallId: string;
}

export interface LegacyPageMigrationAnalysis {
  historicalRunIds: string[];
  candidates: LegacyPageMigrationCandidate[];
  invalidWorkOrders: Array<{ toolCallId: string; issue: string }>;
}

export function analyzeLegacyPageMigration(input: {
  messages: RuntimeMessage[];
  subagentRuns: WebSubagentRunRecord[];
  resumedProtocolVersion?: string;
  currentProtocolVersion: string;
  attempts?: Record<string, string>;
}): LegacyPageMigrationAnalysis {
  const historicalRuns = input.subagentRuns.filter((record) =>
    isLegacyTransientPageRun(record, input.currentProtocolVersion),
  );
  if (historicalRuns.length === 0) {
    return { historicalRunIds: [], candidates: [], invalidWorkOrders: [] };
  }

  const invalidWorkOrders: Array<{ toolCallId: string; issue: string }> = [];
  const candidatesByPath = new Map<string, LegacyPageMigrationCandidate>();
  for (const message of input.messages) {
    if (message.role !== 'assistant') continue;
    for (const call of message.toolCalls ?? []) {
      if (call.name !== LOCODE_PAGE_DELEGATE_TOOL_NAME) continue;
      const payload = asRecord(call.input);
      const parsed = parseLocodePageWorkOrder(payload?.work_order);
      if (!parsed.ok) {
        invalidWorkOrders.push({ toolCallId: call.id, issue: parsed.message });
        continue;
      }
      const workOrderHash = stableFingerprint(parsed.value);
      const targetPath = parsed.value.page.path;
      const targetPathHash = stableFingerprint(targetPath);
      const attemptKey = `${input.currentProtocolVersion}:${targetPathHash}`;
      if (input.attempts?.[attemptKey]) continue;
      candidatesByPath.set(normalizePath(targetPath), {
        workOrder: parsed.value,
        workOrderHash,
        targetPath,
        targetPathHash,
        attemptKey,
        sourceToolCallId: call.id,
      });
    }
  }

  return {
    historicalRunIds: historicalRuns.map((run) => run.runId),
    candidates: [...candidatesByPath.values()].slice(-3),
    invalidWorkOrders,
  };
}

export function isPageWorkflowContinuation(text: string): boolean {
  const normalized = text
    .trim()
    .replace(/[，。！？!?,.;；：:]/g, '')
    .toLowerCase();
  if (!normalized) return false;
  return /^(继续|继续吧|继续完成|完成剩余|完成剩下|接着做|往下做|可以|好的|好|ok|continue|resume|finish(?:theremaining)?|goon)$/i.test(
    normalized.replace(/\s+/g, ''),
  );
}

export function buildPageMigrationPrompt(
  candidates: LegacyPageMigrationCandidate[],
  currentProtocolVersion: string,
): string {
  const payload = candidates.map((candidate) => ({
    work_order: candidate.workOrder,
    source_work_order_hash: candidate.workOrderHash,
    target_path_hash: candidate.targetPathHash,
  }));
  return [
    '<locode-page-workflow-migration>',
    `当前页面工作流协议为 ${currentProtocolVersion}。以下目标在旧 Runtime 中因隐藏权限等待或基础设施超时而未完成；旧结论仅是历史记录，不能据此判断当前 Runtime 仍被权限阻塞。`,
    '立即分别调用 mcp__locode_page__delegate 重新委派这些完整工作订单，最多并行三个。不要修改、猜测或补写路径、文件 ID、模块 ID；不要在新的委派结果返回前降级为主 Agent 手工拼装页面。',
    JSON.stringify(payload),
    '</locode-page-workflow-migration>',
  ].join('\n');
}

export function isLegacyTransientPageRun(
  record: WebSubagentRunRecord,
  currentProtocolVersion = 'v2',
): boolean {
  if (record.role !== 'locode-page-writer') return false;
  if (record.pageWorkflowProtocolVersion === currentProtocolVersion) return false;
  if (record.errorCode) return LEGACY_TRANSIENT_CODES.has(record.errorCode);
  const text = `${record.summary ?? ''}\n${record.errorMessage ?? ''}\n${record.latestActivity ?? ''}`;
  return /write permission|waiting_permission|权限等待|permission timeout/i.test(text);
}

function normalizePath(value: string): string {
  return value.replaceAll('\\', '/').replace(/\/+$/, '').toLocaleLowerCase('en-US');
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
