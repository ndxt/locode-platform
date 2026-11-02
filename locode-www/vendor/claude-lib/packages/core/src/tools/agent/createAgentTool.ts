import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';
import {
  formatSubagentRunsForTool,
  formatSubagentResultForTool,
  subagentResultFacts,
  SUBAGENT_RESULT_DETAIL_FIELDS,
  SUBAGENT_RESULT_PAGE_DEFAULT,
} from '../../protocol/subagents.js';
import type { SubagentRun, SubagentResultField } from '../../protocol/subagents.js';
import type { ToolExecutionContext, ToolExecutionResult } from '../types.js';

export function createAgentTool(): RuntimeTool {
  return {
    name: 'Agent',
    effects: { workspace: 'none' },
    description:
      'Starts a bounded sub-agent with an isolated context. Use read access for analyze/verify roles and implement with write access plus explicit write_scopes for implementation. Set run_in_background to continue while it works.',
    inputSchema: {
      type: 'object',
      properties: {
        subagent_type: {
          type: 'string',
          description:
            'Agent type to run. analyze and verify are read-only; use implement for workspace changes.',
        },
        description: {
          type: 'string',
          description: 'Short 3-5 word summary of the delegated work.',
        },
        prompt: {
          type: 'string',
          description: 'Complete task instructions, including exact file or directory ownership.',
        },
        model: { type: 'string' },
        maxTurns: {
          type: 'integer',
          minimum: 1,
          description:
            "Optional override of this agent's declared default turn budget. Effective/default budgets are reported with the run; this does not change the execution deadline.",
        },
        run_in_background: { type: 'boolean' },
        access: {
          type: 'string',
          enum: ['read', 'write'],
          description: 'Required explicit access. Only implement should use write.',
        },
        write_scopes: {
          type: 'array',
          minItems: 1,
          items: { type: 'string' },
          description: 'Required for write access. Use non-overlapping file or directory scopes.',
        },
        acceptance_criteria: { type: 'array', items: { type: 'string' } },
        referenced_paths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Workspace-relative paths that the child should inspect first.',
        },
        context_summary: {
          type: 'string',
          description: 'Only the bounded parent context required to perform this delegated task.',
        },
      },
      required: ['subagent_type', 'description', 'prompt', 'access'],
      allOf: [
        {
          if: { properties: { access: { const: 'write' } }, required: ['access'] },
          then: { required: ['write_scopes'] },
        },
      ],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as {
        subagent_type?: string;
        description?: string;
        prompt?: string;
        model?: string;
        maxTurns?: number;
        run_in_background?: boolean;
        access?: 'read' | 'write';
        write_scopes?: string[];
        acceptance_criteria?: string[];
        referenced_paths?: string[];
        context_summary?: string;
      };
      if (!parsed.subagent_type || !parsed.description || !parsed.prompt || !parsed.access) {
        return toolError(
          'Agent failed: subagent_type, description, prompt, and explicit access are required.',
        );
      }
      if (parsed.access === 'write' && !parsed.write_scopes?.length) {
        return toolError(
          'Agent failed: write access requires at least one explicit write_scopes entry.',
        );
      }
      let result = '';
      let isError = false;
      let errorCode: string | undefined;
      let runId: string | undefined;
      let status: string | undefined;
      const iterator = context.runSubagent({
        agentType: parsed.subagent_type,
        description: parsed.description,
        prompt: parsed.prompt,
        model: parsed.model,
        maxTurns: parsed.maxTurns,
        runInBackground: parsed.run_in_background,
        access: parsed.access,
        writeScopes: parsed.write_scopes,
        acceptanceCriteria: parsed.acceptance_criteria,
        referencedPaths: parsed.referenced_paths,
        contextSummary: parsed.context_summary,
        parentToolUseId: context.toolUseId,
      });
      while (true) {
        const step = await iterator.next();
        if (step.done) {
          if (!result) result = step.value;
          break;
        }
        yield step.value;
        if (step.value.type === 'subagent_start') runId = step.value.runId;
        if (step.value.type === 'subagent_result' && typeof step.value.result === 'string') {
          runId = step.value.runId ?? runId;
          status = step.value.state;
          result = step.value.result;
          isError = Boolean(step.value.isError);
          errorCode = step.value.errorCode;
        }
      }
      const run = runId
        ? context.subagents?.list(context.rootRunId).find((item) => item.runId === runId)
        : undefined;
      if (run) {
        const projected = run.result
          ? formatSubagentResultForTool(run.result, context.toolResultMaxChars)
          : formatSubagentRunsForTool([run], context.toolResultMaxChars);
        const { content, ...data } = projected;
        return isError ? toolError(content, data, errorCode) : toolResult(content, data);
      }
      const data = { summary: result, ...(runId ? { runId } : {}), ...(status ? { status } : {}) };
      return isError
        ? toolError(result || 'Subagent failed.', data, errorCode)
        : toolResult(result || 'Subagent completed.', data);
    },
  };
}

export function createAgentListTool(): RuntimeTool {
  return {
    name: 'AgentList',
    effects: { workspace: 'none' },
    description:
      'Lists bounded child-agent previews, including queued and completed runs. summaryTruncated marks incomplete previews; read a full report with AgentWait using that runId and result_offset.',
    inputSchema: {
      type: 'object',
      properties: { root_run_id: { type: 'string' } },
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      const rootRunId = (input as { root_run_id?: string } | undefined)?.root_run_id;
      const runs = context.subagents?.list(rootRunId ?? context.rootRunId) ?? [];
      const { content, ...data } = formatSubagentRunsForTool(runs, context.toolResultMaxChars);
      return toolResult(content, data);
    },
  };
}

export function createAgentWaitTool(): RuntimeTool {
  return {
    name: 'AgentWait',
    effects: { workspace: 'none' },
    description:
      'Waits for child agents, returning bounded previews. With result_offset or result_field, reads one completed result in this live root task without starting another agent. Summary is original text; structured detail fields are JSON text. All offsets/limits count Unicode code points. Read omittedFields with result_field; preserve actual status and original errors. Returns attentionRequired for permission waiting.',
    inputSchema: {
      type: 'object',
      properties: {
        run_ids: { type: 'array', items: { type: 'string' } },
        timeout_ms: { type: 'number' },
        result_field: {
          type: 'string',
          enum: ['summary', ...SUBAGENT_RESULT_DETAIL_FIELDS],
          description:
            'Original result field to read; summary is the default. Arrays are serialized once as JSON text, not interpreted as saved/verified evidence.',
        },
        result_offset: {
          type: 'integer',
          minimum: 0,
          description:
            'Read the original report for exactly one explicit run_ids entry. Zero-based Unicode code-point offset, not bytes or UTF-16 units. Available only in this live root task.',
        },
        result_limit: {
          type: 'integer',
          minimum: 1,
          description: `Maximum Unicode code points in the report page; default ${SUBAGENT_RESULT_PAGE_DEFAULT}. The actual page may be smaller to fit the model result budget.`,
        },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      if (!context.subagents) return toolError('Sub-agent control is unavailable.');
      const parsed = input as {
        run_ids?: string[];
        timeout_ms?: number;
        result_offset?: number;
        result_limit?: number;
        result_field?: SubagentResultField;
      };
      const readResult =
        parsed.result_field !== undefined ||
        parsed.result_offset !== undefined ||
        parsed.result_limit !== undefined;
      if (readResult && (!context.rootRunId || parsed.run_ids?.length !== 1)) {
        return toolError(
          'Reading a report requires exactly one run_ids entry in the current live root task.',
          undefined,
          'AGENT_WAIT_SCOPE_VIOLATION',
        );
      }
      const scopedRuns = context.subagents.list(context.rootRunId);
      if (parsed.run_ids?.length) {
        const scopedIds = new Set(scopedRuns.map((run) => run.runId));
        const invalid = parsed.run_ids.filter((runId) => !scopedIds.has(runId));
        if (invalid.length > 0) {
          return toolError(
            `AgentWait can only wait for child runs in the current root task. Unknown run(s): ${invalid.join(', ')}`,
            { invalidRunIds: invalid },
            'AGENT_WAIT_SCOPE_VIOLATION',
          );
        }
      }
      if (readResult) {
        return readSubagentReportPage(
          scopedRuns.find((run) => run.runId === parsed.run_ids![0])!,
          parsed,
          context,
        );
      }
      const runIds = parsed.run_ids?.length ? parsed.run_ids : scopedRuns.map((run) => run.runId);
      const runs = await context.subagents.wait(runIds, parsed.timeout_ms, {
        returnOnAttention: true,
      });
      const permissionRuns = runs.filter((run) => run.attentionRequired?.type === 'permission');
      const { content, ...data } = formatSubagentRunsForTool(runs, context.toolResultMaxChars);
      if (permissionRuns.length > 0) {
        const attentionRequired = {
          type: 'permission' as const,
          runs: permissionRuns.map((run) => ({
            runId: run.runId,
            displayName: run.displayName,
            toolName: run.attentionRequired!.toolName,
            requestId: run.attentionRequired!.requestId,
            requestedAt: run.attentionRequired!.requestedAt,
          })),
        };
        return toolResult(
          `ATTENTION_REQUIRED: ${permissionRuns.length} sub-agent(s) are waiting for user permission. Surface the pending permission request now; do not call AgentWait again until the user resolves it.\n${content}`,
          { ...data, attentionRequired },
        );
      }
      return toolResult(content, data);
    },
  };
}

function readSubagentReportPage(
  run: SubagentRun,
  input: { result_offset?: number; result_limit?: number; result_field?: SubagentResultField },
  context: ToolExecutionContext,
): ToolExecutionResult {
  const offset = input.result_offset ?? 0;
  const limit = input.result_limit ?? SUBAGENT_RESULT_PAGE_DEFAULT;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1) {
    return toolError(
      'Report pages require a nonnegative integer result_offset and a positive integer result_limit.',
      undefined,
      'AGENT_RESULT_PAGE_INPUT_INVALID',
    );
  }
  if (!run.result) {
    return toolError(
      'The selected run has no terminal report in this live root task. Inspect its current state; do not start another agent to recover it.',
      { runId: run.runId, status: run.state },
      'AGENT_RESULT_UNAVAILABLE',
    );
  }
  const field = input.result_field ?? 'summary';
  if (field !== 'summary' && !SUBAGENT_RESULT_DETAIL_FIELDS.includes(field))
    return toolError(
      'Unknown original result field.',
      undefined,
      'AGENT_RESULT_PAGE_INPUT_INVALID',
    );
  const source = run.result[field];
  if (source === undefined)
    return toolError(
      'The original result did not provide this field.',
      { runId: run.runId, field },
      'AGENT_RESULT_FIELD_UNAVAILABLE',
    );
  const points = Array.from(field === 'summary' ? (source as string) : JSON.stringify(source));
  if (offset > points.length)
    return toolError(
      'result_offset exceeds the original report length.',
      { runId: run.runId, total: points.length, unit: 'unicode-codepoints' },
      'AGENT_RESULT_OFFSET_OUT_OF_RANGE',
    );
  const budget = context.toolResultMaxChars;
  const maxChars = budget && Number.isFinite(budget) && budget > 0 ? Math.floor(budget) : 16_000;
  const pageAt = (end: number) => ({
    ...subagentResultFacts(run.result!),
    field,
    unit: 'unicode-codepoints',
    offset,
    total: points.length,
    nextOffset: end === points.length ? null : end,
    complete: end === points.length,
    ...(field === 'summary'
      ? { summary: points.slice(offset, end).join('') }
      : { text: points.slice(offset, end).join('') }),
  });
  let end = Math.min(points.length, offset + limit);
  if (JSON.stringify(pageAt(end)).length > maxChars) {
    let low = offset;
    let high = end - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (JSON.stringify(pageAt(middle)).length <= maxChars) low = middle;
      else high = middle - 1;
    }
    end = low;
  }
  const page = pageAt(end);
  const content = JSON.stringify(page);
  if (content.length > maxChars || (end === offset && offset < points.length)) {
    return toolError(
      'The model result budget cannot fit a report page. No report offset advanced.',
      { runId: run.runId, offset, total: points.length, unit: 'unicode-codepoints' },
      'AGENT_RESULT_BUDGET_UNAVAILABLE',
    );
  }
  return toolResult(content, page);
}

export function createAgentCancelTool(): RuntimeTool {
  return {
    name: 'AgentCancel',
    effects: { workspace: 'none' },
    description: 'Cancels one child agent or all child agents for the current root run.',
    inputSchema: {
      type: 'object',
      properties: {
        run_id: { type: 'string' },
        root_run_id: { type: 'string' },
        all: { type: 'boolean' },
        reason: { type: 'string' },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      if (!context.subagents) return toolError('Sub-agent control is unavailable.');
      const parsed = input as {
        run_id?: string;
        root_run_id?: string;
        all?: boolean;
        reason?: string;
      };
      if (parsed.all) {
        const count = context.subagents.cancelAll(
          parsed.root_run_id ?? context.rootRunId,
          parsed.reason,
        );
        return toolResult(`Canceled ${count} sub-agent(s).`, { count });
      }
      if (!parsed.run_id) return toolError('AgentCancel requires run_id or all=true.');
      const canceled = context.subagents.cancel(parsed.run_id, parsed.reason);
      return canceled
        ? toolResult(`Canceled ${parsed.run_id}.`, { runId: parsed.run_id })
        : toolError(`Sub-agent is missing or already terminal: ${parsed.run_id}`);
    },
  };
}
