import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';
import { formatSubagentRunsForTool } from '../../protocol/subagents.js';

export function createAgentTool(): RuntimeTool {
  return {
    name: 'Agent',
    effects: { workspace: 'none' },
    description:
      'Starts a bounded sub-agent with an isolated context. Use read access for analysis roles and writer with write access plus explicit write_scopes for implementation. Set run_in_background to continue while it works.',
    inputSchema: {
      type: 'object',
      properties: {
        subagent_type: {
          type: 'string',
          description:
            'Agent type to run. general-purpose/explore/review/test/plan are read-only; use writer for workspace changes.',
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
        maxTurns: { type: 'number' },
        run_in_background: { type: 'boolean' },
        access: {
          type: 'string',
          enum: ['read', 'write'],
          description: 'Required explicit access. Only writer should use write.',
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
        if (step.value.type === 'subagent_result' && typeof step.value.result === 'string') {
          result = step.value.result;
          isError = Boolean(step.value.isError);
          errorCode = step.value.errorCode;
        }
      }
      if (isError) return toolError(result || 'Subagent failed.', { result }, errorCode);
      return toolResult(result || 'Subagent completed.', { result });
    },
  };
}

export function createAgentListTool(): RuntimeTool {
  return {
    name: 'AgentList',
    effects: { workspace: 'none' },
    description: 'Lists child agents for the current session, including queued and completed runs.',
    inputSchema: {
      type: 'object',
      properties: { root_run_id: { type: 'string' } },
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      const rootRunId = (input as { root_run_id?: string } | undefined)?.root_run_id;
      const runs = context.subagents?.list(rootRunId ?? context.rootRunId) ?? [];
      const formatted = formatSubagentRunsForTool(runs);
      return toolResult(formatted.content, { runs: formatted.runs });
    },
  };
}

export function createAgentWaitTool(): RuntimeTool {
  return {
    name: 'AgentWait',
    effects: { workspace: 'none' },
    description:
      'Waits for selected child agents (or all child agents) to finish. Returns immediately with attentionRequired when a child is waiting for user permission; surface that request instead of polling AgentWait again.',
    inputSchema: {
      type: 'object',
      properties: {
        run_ids: { type: 'array', items: { type: 'string' } },
        timeout_ms: { type: 'number' },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      if (!context.subagents) return toolError('Sub-agent control is unavailable.');
      const parsed = input as { run_ids?: string[]; timeout_ms?: number };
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
      const runIds = parsed.run_ids?.length ? parsed.run_ids : scopedRuns.map((run) => run.runId);
      const runs = await context.subagents.wait(runIds, parsed.timeout_ms, {
        returnOnAttention: true,
      });
      const permissionRuns = runs.filter((run) => run.attentionRequired?.type === 'permission');
      const formatted = formatSubagentRunsForTool(runs);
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
          `ATTENTION_REQUIRED: ${permissionRuns.length} sub-agent(s) are waiting for user permission. Surface the pending permission request now; do not call AgentWait again until the user resolves it.\n${formatted.content}`,
          { runs: formatted.runs, attentionRequired },
        );
      }
      return toolResult(formatted.content, { runs: formatted.runs });
    },
  };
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
