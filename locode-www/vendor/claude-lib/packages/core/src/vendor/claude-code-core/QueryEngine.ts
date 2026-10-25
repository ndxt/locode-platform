import type { AgentDefinition } from '../../protocol/agents.js';
import type {
  AgentExecutionPolicy,
  AgentStreamEvent,
  EnqueueUserInput,
  QueuedUserInput,
  RuntimeMessage,
  UserInput,
} from '../../protocol/events.js';
import type { RuntimeToolCall } from '../../protocol/tools.js';
import {
  createToolRegistryContext,
  type RuntimeContainer,
} from '../../runtime/RuntimeContainer.js';
import { RuntimeAppStateStore } from '../../runtime/RuntimeAppState.js';
import {
  batchReport,
  batchDisposition,
  selectBatchTargets,
  settleCompletedBatch,
  updateBatchTargets,
  batchSummary,
  persistBatch,
  verifyBatchTargets,
} from '../../runtime/batchProgress.js';
import { RuntimeEventBus } from '../../runtime/RuntimeEventBus.js';
import { DurableUserInputQueue } from '../../runtime/userInputQueue.js';
import { FileStateCache } from '../../runtime/fileState.js';
import { requestTurnLimitExtension } from '../../runtime/turnLimit.js';
import { randomUUID } from '../../runtime/ids.js';
import { createToolSearchTool } from '../../tools/toolSearch.js';
import { partitionDelegationToolCalls } from '../../tools/toolScheduling.js';
import { ToolLoopGuard } from '../../runtime/toolLoopGuard.js';
import {
  UnchangedToolResultGuard,
  toolObservationKey,
  type ToolResultObservation,
} from '../../runtime/unchangedToolResults.js';
import { createRuntimeSkillProvider, listRuntimeSkills } from '../../runtime/skills.js';
import { hasSkillInstructions, skillInstructionMetadata } from '../../runtime/skillInstructions.js';
import { projectResourceMessages } from '../../runtime/resourceProjection.js';
import { projectModelRecoveryMessages } from '../../runtime/modelRecoveryProjection.js';
import type { LoadedSkill, SkillEffort, SkillToolDefinition } from '../../protocol/skills.js';
import { skillToolRuntimeName } from '../../skills/skillToolManifest.js';
import type { CompactSessionOptions } from '../../runtime/types.js';
import type { RuntimeTool, ToolContextPatch, ToolExecutionResult } from '../../tools/types.js';
import { toolError } from '../../tools/types.js';
import {
  MODEL_TOOL_IDENTITY_MISSING_CODE,
  TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
  TOOL_INPUT_SCHEMA_INVALID_CODE,
  ToolInputAdmissionError,
  admitRuntimeToolCall,
  assertDirectedToolInputRecoveryCalls,
  isToolInputAdmissionError,
  isRawToolInput,
  resolveToolInputRecoveryTarget,
  toolInputRecoveryMessage,
} from '../../tools/toolInputAdmission.js';
import { runModelTurn, type RunModelTurnOptions, type TurnResult } from './modelTurn.js';
import { handlePlanSlashCommand } from './planSlashCommands.js';
import {
  createMessageId,
  directedToolRecoveryModelOptions,
  errorToMessage,
  finalResult,
  isOutputTokenLimitStopReason,
  isToolStopReason,
  outputTokenRecoveryMessage,
  runtimeError,
  toolAllowedForAgent,
} from './queryHelpers.js';
import {
  compactMessages as compactRuntimeMessages,
  cloneRuntimeMessages,
  persistTranscript as persistRuntimeTranscript,
  type CompactMeasurement,
} from './transcript.js';
import { analyzeContextUsage } from '../../runtime/contextBudget.js';
import { buildSystemPrompt } from './systemPrompt.js';
import { executeToolCall, toolResultMetadata } from './toolExecution.js';
import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_PROVIDER_INCOMPLETE_CODE,
  isStructuredModelError,
  toolCallDiagnosticHash,
} from '../../adapters/modelErrors.js';
import {
  createAgentTraceContext,
  createChildAgentTraceContext,
  emitAgentTrace,
  sanitizeTraceErrorDetails,
  toAgentTraceError,
  type AgentTraceContext,
} from '../../protocol/trace.js';
import type {
  SubagentResult,
  SubagentRunMetrics,
  SubagentTaskRequest,
} from '../../protocol/subagents.js';
import {
  createSubagentFileActivity,
  formatSubagentResultsForParent,
  recordSubagentFileActivity,
} from '../../protocol/subagents.js';
import { isTerminalSubagentState, SubagentError } from '../../runtime/SubagentCoordinator.js';
import {
  createScopedWorkspaceAdapter,
  resolveSubagentWriteScopes,
  toolAllowedForWorkspaceCapabilities,
} from '../../runtime/scopedWorkspace.js';

const MAX_OUTPUT_TOKENS_RECOVERY_LIMIT = 3;
const MAX_TOOL_INPUT_RECOVERY_LIMIT = 1;
const AGENT_TOOL_NAME = 'Agent';

type ExecutedToolCall = {
  toolCall: RuntimeToolCall;
  result: ToolExecutionResult;
};

type ActiveToolCallRunner = {
  index: number;
  toolCall: RuntimeToolCall;
  iterator: AsyncGenerator<AgentStreamEvent, ToolExecutionResult>;
  next: Promise<IteratorResult<AgentStreamEvent, ToolExecutionResult>>;
};

type DirectedToolInputRecovery = {
  groupId: string;
  toolName: string;
  attempt: number;
  primaryErrorCode: string;
};

type SendBudget = {
  maxCompletedModelRequests?: number;
  maxConsecutiveUnchangedToolResults?: number;
  unchangedTools?: UnchangedToolResultGuard;
  deadline?: number;
  completed: number;
  usage: Record<string, number>;
  error?: Error;
  dimension?: 'completed_model_requests' | 'deadline' | 'unchanged_tool_results';
};

export interface QueryEngineOptions {
  container: RuntimeContainer;
  tools: RuntimeTool[];
  messages?: RuntimeMessage[];
  agentId?: string;
  parentToolUseId?: string;
  agentPrompt?: string;
  toolFilter?: (tool: RuntimeTool) => boolean;
  writerScopes?: string[];
  executionPolicy?: Pick<
    AgentDefinition,
    | 'resourceReadLimit'
    | 'firstWriteReminderTurn'
    | 'stallWithoutWriteTurn'
    | 'noProgressReminderTurns'
    | 'noProgressStopTurns'
    | 'requirePageWorkflowMilestones'
  >;
}

export class QueryEngine {
  private readonly container: RuntimeContainer;
  private tools: RuntimeTool[];
  private readonly activatedToolNames = new Set<string>();
  private readonly batchTargets = new Set<string>();
  private readonly messages: RuntimeMessage[];
  private readonly agentId?: string;
  private readonly parentToolUseId?: string;
  private readonly agentPrompt?: string;
  private readonly toolFilter?: (tool: RuntimeTool) => boolean;
  private readonly writerScopes: string[];
  private readonly executionPolicy?: QueryEngineOptions['executionPolicy'];
  private readonly executionMetrics: SubagentRunMetrics = createSubagentRunMetrics();
  private readonly executionUsage: Record<string, number> = {};
  private readonly resourceReadKeys = new Set<string>();
  private readonly progressMilestones = new Set<string>();
  private progressVersion = 0;
  private observedProgressVersion = 0;
  private noProgressTurns = 0;
  private noProgressReminderSent = false;
  private toolInputRecovery?: DirectedToolInputRecovery;
  private toolLoopGuard = new ToolLoopGuard();
  private runStartedAt = 0;
  private activeTrace?: AgentTraceContext;
  private persistedSidechainMessages = 0;
  private transientAllowedTools?: string[];
  private sendBudget?: SendBudget;
  private readonly userInputQueue: DurableUserInputQueue;

  constructor(options: QueryEngineOptions) {
    this.container = options.container;
    this.toolFilter = options.toolFilter;
    this.executionPolicy = options.executionPolicy;
    const filteredTools = options.toolFilter
      ? options.tools.filter(options.toolFilter)
      : options.tools;
    this.agentId = options.agentId;
    this.tools = this.withToolSearch(filteredTools);
    this.messages = options.messages ?? [];
    this.parentToolUseId = options.parentToolUseId;
    this.agentPrompt = options.agentPrompt;
    this.writerScopes = options.writerScopes ?? [];
    this.userInputQueue = new DurableUserInputQueue({
      sessionId: this.container.sessionId,
      engineId: 'claude',
      storage: this.container.adapters.storage,
      prepare: async (input) => {
        if (input.attachments?.length && !this.container.attachmentStore)
          throw new Error('Attachment preparation is unavailable for this session.');
        const prepared = await this.container.attachmentStore?.prepare(
          input.text,
          input.attachments,
        );
        if (input.attachments?.length && prepared?.records.length !== input.attachments.length)
          throw new Error(
            'Attachment preparation did not complete; preserve the draft attachments.',
          );
        return {
          id: '',
          role: 'user',
          content: prepared?.text ?? input.text,
          contentBlocks: prepared?.contentBlocks,
          metadata: {
            ...input.metadata,
            ...(prepared?.records?.length ? { attachments: prepared.records } : {}),
          },
        };
      },
    });
  }

  async enqueueUserInput(input: EnqueueUserInput): Promise<QueuedUserInput> {
    if (
      this.agentId ||
      this.container.metadata?.visibility === 'internal' ||
      this.container.metadata?.parentSessionId
    )
      throw new Error('Additional user input belongs to a root session.');
    return this.userInputQueue.enqueue(input);
  }

  async listUserInputQueue(): Promise<QueuedUserInput[]> {
    if (this.agentId) throw new Error('Additional user input belongs to a root session.');
    return this.userInputQueue.list();
  }

  waitForUserInputQueue(): Promise<void> {
    return this.userInputQueue.waitForIdle();
  }

  getExecutionMetrics(): SubagentRunMetrics {
    return { ...this.executionMetrics };
  }

  getExecutionUsage(): Record<string, number> {
    return { ...this.executionUsage };
  }

  getMessages(): RuntimeMessage[] {
    return cloneRuntimeMessages(this.messages);
  }

  async compact(options: CompactSessionOptions = {}): Promise<AgentStreamEvent> {
    const event = await this.compactMessages(options);
    await this.persistTranscript();
    return event;
  }

  async *submitMessage(input: string | UserInput): AsyncGenerator<AgentStreamEvent, string> {
    const startedAt = Date.now();
    this.runStartedAt = startedAt;
    this.clearToolInputRecovery();
    this.toolLoopGuard = new ToolLoopGuard();
    this.activatedToolNames.clear();
    this.batchTargets.clear();
    for (const key of Object.keys(this.executionUsage)) delete this.executionUsage[key];
    const suppliedTrace = typeof input === 'string' ? undefined : input.trace;
    const runTrace = createAgentTraceContext({
      ...suppliedTrace,
      sessionId: this.container.sessionId,
      rootSessionId:
        suppliedTrace?.rootSessionId ?? suppliedTrace?.sessionId ?? this.container.sessionId,
      agentId: this.agentId ?? suppliedTrace?.agentId,
      spanId: suppliedTrace?.spanId ?? `span_${randomUUID()}`,
    });
    this.activeTrace = runTrace;
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: 'info',
      category: 'run',
      name: 'agent.run.started',
      context: runTrace,
      data: { model: this.container.model, agentId: this.agentId, engineId: 'claude' },
    });
    let runTerminalObserved = false;
    const makeFinalResult = (
      text: string,
      isError: boolean,
      resultStopReason?: string | null,
      resultUsage?: unknown,
      errors?: string[],
    ): AgentStreamEvent => {
      const trace = this.activeTrace ?? runTrace;
      const durationMs = Math.max(0, Date.now() - startedAt);
      if (!runTerminalObserved) {
        runTerminalObserved = true;
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: isError ? 'error' : 'info',
          category: 'run',
          name: isError ? 'agent.run.failed' : 'agent.run.completed',
          context: trace,
          durationMs,
          data: { stopReason: resultStopReason, usage: resultUsage, errors },
        });
      }
      const batch =
        !this.agentId &&
        selectBatchTargets(this.container.appState.get().batchProgress, this.batchTargets);
      const resultText =
        batch &&
        (!batch.settled ||
          resultStopReason === 'task_verified' ||
          resultStopReason === 'needs_decision')
          ? `${(isError ? errors?.join('\n') : text) || text}\n\n${batchReport(batch, /[\u3400-\u9fff]/.test(typeof input === 'string' ? input : input.text), this.container.appState.get().batchProgress)}`
          : text;
      return finalResult(
        this.container.sessionId,
        resultText,
        isError,
        resultStopReason,
        resultUsage,
        {
          errors,
          durationMs,
          trace,
        },
      );
    };

    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const policy = typeof input === 'string' ? undefined : input.executionPolicy;
      this.sendBudget = createSendBudget(policy, startedAt);
      const budget = this.sendBudget;
      if (budget || policy?.stopOnOutputTokenLimit !== undefined) {
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'info',
          category: 'run',
          name: 'agent.execution_policy.applied',
          context: runTrace,
          data: {
            maxCompletedModelRequests: budget?.maxCompletedModelRequests,
            maxRunMs: policy?.maxRunMs,
            stopOnOutputTokenLimit: policy?.stopOnOutputTokenLimit,
            maxConsecutiveUnchangedToolResults: budget?.maxConsecutiveUnchangedToolResults,
            deadline: budget?.deadline,
          },
        });
        if (budget?.deadline !== undefined) {
          deadlineTimer = setTimeout(
            () => {
              if (this.sendBudget !== budget || this.container.abortController.signal.aborted)
                return;
              this.expireSendDeadline();
            },
            Math.max(0, budget.deadline - Date.now()),
          );
        }
      }
      return yield* this.submitMessageBody(input, runTrace, makeFinalResult);
    } catch (error) {
      if (error instanceof InvalidExecutionPolicyError) {
        yield runtimeError(error.message, this.agentId, error, runTrace);
        yield makeFinalResult('', true, 'invalid_execution_policy', undefined, [error.message]);
        return error.message;
      }
      const budget = this.sendBudget;
      if (!budget?.error) throw error;
      const message = budget.error.message;
      await this.finalizeFailedRootSubagents(this.activeTrace ?? runTrace, message);
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'warn',
        category: 'run',
        name: 'agent.execution_budget.exhausted',
        context: this.activeTrace ?? runTrace,
        data: {
          dimension: budget.dimension,
          completedModelRequests: budget.completed,
          maxCompletedModelRequests: budget.maxCompletedModelRequests,
          consecutiveUnchangedToolResults: budget.unchangedTools?.count,
          maxConsecutiveUnchangedToolResults: budget.maxConsecutiveUnchangedToolResults,
          deadline: budget.deadline,
        },
      });
      yield runtimeError(message, this.agentId, budget.error, this.activeTrace);
      yield makeFinalResult('', true, 'budget_exceeded', budget.usage, [message]);
      await this.persistTranscript();
      return message;
    } finally {
      if (deadlineTimer !== undefined) clearTimeout(deadlineTimer);
      const budgetError = this.sendBudget?.error;
      this.sendBudget = undefined;
      if (!runTerminalObserved) {
        runTerminalObserved = true;
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'warn',
          category: 'run',
          name: 'agent.run.failed',
          context: this.activeTrace ?? runTrace,
          durationMs: Math.max(0, Date.now() - startedAt),
          data: {
            stopReason: budgetError
              ? 'budget_exceeded'
              : this.container.abortController.signal.aborted
                ? 'interrupted'
                : 'stream_closed',
          },
        });
        await this.persistTranscript();
      }
    }
  }

  private async *submitMessageBody(
    input: string | UserInput,
    runTrace: AgentTraceContext,
    makeFinalResult: (
      text: string,
      isError: boolean,
      resultStopReason?: string | null,
      resultUsage?: unknown,
      errors?: string[],
    ) => AgentStreamEvent,
  ): AsyncGenerator<AgentStreamEvent, string> {
    const planCommand = await handlePlanSlashCommand(input, this.container);
    if (planCommand.type === 'result') {
      yield makeFinalResult(planCommand.text, false, 'command');
      return planCommand.text;
    }
    const submittedInput = planCommand.input;
    const perSendPolicy =
      typeof submittedInput === 'string' ? undefined : submittedInput.executionPolicy;
    const preloadedSkillNames = [
      ...new Set((perSendPolicy?.preloadSkills ?? []).map((name) => name.trim()).filter(Boolean)),
    ];
    const policyAllowedTools = [
      ...new Set((perSendPolicy?.allowedTools ?? []).map((name) => name.trim()).filter(Boolean)),
    ];
    const previousSkillState = this.container.appState.get();
    const previousModel = this.container.model;
    const previousMetadata = this.container.metadata;
    const text = typeof submittedInput === 'string' ? submittedInput : submittedInput.text;
    const prepared = await this.container.attachmentStore?.prepare(
      text,
      typeof submittedInput === 'string' ? undefined : submittedInput.attachments,
    );
    const content = prepared?.text ?? text;
    this.messages.push({
      id: createMessageId('user'),
      createdAt:
        typeof submittedInput !== 'string' && Number.isFinite(submittedInput.createdAt)
          ? submittedInput.createdAt
          : Date.now(),
      role: 'user',
      content,
      contentBlocks: prepared?.contentBlocks,
      metadata:
        typeof submittedInput === 'string'
          ? undefined
          : {
              ...submittedInput.metadata,
              ...(prepared?.records?.length ? { attachments: prepared.records } : {}),
            },
    });
    await this.persistTranscript();

    let finalText = '';
    let stopReason: string | null | undefined;
    let usage: unknown;
    const aggregateUsage: Record<string, number> = {};
    let outputTokenRecoveries = 0;
    let backgroundBarrierUsed = false;
    let completedNormally = false;
    let lastBatchState = '';
    let stalledBatchStops = 0;

    try {
      if (preloadedSkillNames.length > 0) {
        const provider = createRuntimeSkillProvider(this.container.adapters);
        if (!provider) throw new Error('No SkillProvider configured for preloaded skills');
        for (const skillName of preloadedSkillNames) {
          yield { type: 'skill_start', skill: skillName, agentId: this.agentId };
          const skill = await provider.loadSkill(skillName, {
            cwd: this.container.currentDirectory,
            workspace: this.container.adapters.workspace,
            sessionId: this.container.sessionId,
          });
          if (!skill) throw new Error(`Preloaded skill not found: ${skillName}`);
          if (skill.context === 'fork') {
            throw new Error(`Preloaded skill must use inline context: ${skillName}`);
          }
          this.applyPreloadedSkill(skill);
          yield {
            type: 'skill_result',
            skill: skill.name,
            result: skill.progressMessage ?? `Skill loaded: ${skill.userFacingName ?? skill.name}`,
            agentId: this.agentId,
          };
        }
      }
      if (perSendPolicy?.allowedTools) {
        this.transientAllowedTools = policyAllowedTools;
        this.container.appState.set((prev) => ({
          ...prev,
          skillAllowedTools: policyAllowedTools,
        }));
      }
      let turnLimit = this.container.maxTurns;
      let segmentTurns = this.container.maxTurns;
      for (let turn = 0; ; turn++) {
        if (turn >= turnLimit) {
          // Delegated agents retain the parent's bounded work order.
          if (this.agentId) break;
          await this.persistTranscript();
          const extension = yield* requestTurnLimitExtension({
            channel: this.container.permissionChannel,
            completedTurns: turn,
            segmentTurns,
            runId: runTrace.runId,
            signal: this.container.abortController.signal,
          });
          if (!extension) break;
          if (extension.mode === 'unlimited') turnLimit = Infinity;
          else {
            segmentTurns = extension.additionalTurns;
            turnLimit = turn + segmentTurns;
          }
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'info',
            category: 'run',
            name: 'agent.turn_limit.extended',
            context: runTrace,
            data: { ...extension, completedTurns: turn },
          });
        }
        const turnNumber = turn + 1;
        this.executionMetrics.turns = turnNumber;
        const noProgressAction = this.evaluateNoProgress(turnNumber);
        if (noProgressAction === 'stop') {
          const message = `Page writer stopped after ${this.noProgressTurns} consecutive model turns without a new workflow milestone.`;
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'warn',
            category: 'subagent',
            name: 'subagent.no_progress',
            context: this.activeTrace ?? runTrace,
            data: {
              errorCode: 'AGENT_NO_PROGRESS',
              turn: turnNumber,
              phase: this.executionMetrics.phase,
            },
          });
          yield makeFinalResult(finalText, true, 'no_progress', aggregateUsage, [message]);
          await this.persistTranscript();
          return finalText;
        }
        if (noProgressAction === 'remind') {
          this.messages.push({
            id: createMessageId('user'),
            createdAt: Date.now(),
            role: 'user',
            content:
              'Runtime progress check: no new page milestone was reached in consecutive model turns. Continue with the next concrete milestone now: submit the PageSchema object, validate it, diff it, or report one precise blocker.',
            metadata: {
              runtime: 'no_progress_reminder',
              turn: turnNumber,
              phase: this.executionMetrics.phase,
            },
          });
          await this.persistTranscript();
        }
        if (
          this.executionPolicy?.stallWithoutWriteTurn === turnNumber &&
          this.executionMetrics.writeCalls + this.executionMetrics.editCalls === 0
        ) {
          const message = `Page writer stopped before model turn ${turnNumber}: no workspace write was attempted. Start from the supplied context and write the target file before further research.`;
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'warn',
            category: 'subagent',
            name: 'subagent.stalled_before_write',
            context: this.activeTrace ?? runTrace,
            data: { errorCode: 'AGENT_STALLED_BEFORE_WRITE', turn: turnNumber },
          });
          yield makeFinalResult(finalText, true, 'stalled_before_write', aggregateUsage, [message]);
          await this.persistTranscript();
          return finalText;
        }
        if (
          this.executionPolicy?.firstWriteReminderTurn === turnNumber &&
          this.executionMetrics.writeCalls + this.executionMetrics.editCalls === 0
        ) {
          this.messages.push({
            id: createMessageId('user'),
            createdAt: Date.now(),
            role: 'user',
            content:
              'Runtime guard: begin writing the complete delegated file now. Do not load more background material unless the write is blocked by one specific missing fact.',
            metadata: { runtime: 'first_write_required', turn: turnNumber },
          });
          await this.persistTranscript();
        }
        const turnTrace = createAgentTraceContext({
          ...runTrace,
          turnId: `turn_${turn + 1}_${randomUUID()}`,
          spanId: `span_${randomUUID()}`,
          parentSpanId: runTrace.spanId,
          modelRequestId: undefined,
          toolUseId: undefined,
        });
        this.activeTrace = turnTrace;
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'info',
          category: 'turn',
          name: 'agent.turn.started',
          context: turnTrace,
          data: { turn: turn + 1 },
        });
        if (this.container.abortController.signal.aborted) {
          if (this.sendBudget?.error) throw this.sendBudget.error;
          const reason = this.container.abortController.signal.reason;
          await this.finalizeFailedRootSubagents(
            turnTrace,
            `Parent agent interrupted${reason ? `: ${String(reason)}` : '.'}`,
          );
          yield runtimeError(
            `Interrupted${reason ? `: ${String(reason)}` : ''}`,
            this.agentId,
            undefined,
            turnTrace,
          );
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'warn',
            category: 'turn',
            name: 'agent.turn.failed',
            context: turnTrace,
            data: { stopReason: 'interrupted' },
          });
          yield makeFinalResult(finalText, true, 'interrupted', usage);
          await this.persistTranscript();
          return finalText;
        }

        if (
          (!this.agentId && (await this.userInputQueue.hasPending())) ||
          this.container.subagentCoordinator
            .list(runTrace.rootRunId)
            .some((run) => !isTerminalSubagentState(run.state))
        )
          this.toolLoopGuard.resetContinuation();
        else {
          if (!this.agentId)
            this.toolLoopGuard.observeTaskProgress(
              selectBatchTargets(this.container.appState.get().batchProgress, this.batchTargets),
            );
          const loop = this.toolLoopGuard.continuation();
          if (loop) {
            emitAgentTrace(this.container.adapters.trace, {
              source: 'core.runtime',
              level: 'warn',
              category: 'tool',
              name: `tool.loop.${loop.action}`,
              context: turnTrace,
              data: { callsWithoutProgress: loop.callsWithoutProgress },
            });
            if (loop.action === 'stalled') {
              await this.persistTranscript();
              yield makeFinalResult(loop.message, true, 'task_stalled', aggregateUsage, [
                loop.message,
              ]);
              return loop.message;
            }
            this.messages.push({
              id: createMessageId('tool_loop_diagnosis'),
              createdAt: Date.now(),
              role: 'user',
              content: loop.message,
              metadata: { runtime: 'tool_loop_diagnosis', isMeta: true },
            });
            await this.persistTranscript();
          }
        }

        const suppressPreliminaryAssistant =
          !this.agentId &&
          !backgroundBarrierUsed &&
          this.container.subagentCoordinator.list(runTrace.rootRunId).some((run) => run.background);
        const recoveryAtTurnStart = this.currentToolInputRecovery();
        let assistant: TurnResult;
        try {
          assistant = yield* this.runMeasuredModelTurn(
            directedToolRecoveryModelOptions(Boolean(recoveryAtTurnStart)),
            suppressPreliminaryAssistant,
          );
          if (!recoveryAtTurnStart && this.needsRequiredToolChoiceRetry(assistant)) {
            assistant = yield* this.runMeasuredModelTurn(
              { toolChoice: 'required' },
              suppressPreliminaryAssistant,
            );
          }
        } catch (error) {
          if (this.sendBudget?.error) throw this.sendBudget.error;
          const toolInputError = normalizeToolInputAdmissionError(error);
          if (toolInputError) {
            const diagnostic = this.recordToolInputRejection(toolInputError);
            const activeRecovery = this.currentToolInputRecovery();
            const requestedRecovery = activeRecovery
              ? undefined
              : await this.startToolInputRecovery(toolInputError);
            if (requestedRecovery) {
              emitAgentTrace(this.container.adapters.trace, {
                source: 'core.runtime',
                level: 'warn',
                category: 'tool',
                name: 'tool.input.recovery_requested',
                context: turnTrace,
                data: {
                  toolName: toolInputError.toolName,
                  errorCode: toolInputError.code,
                  primaryErrorCode: requestedRecovery.primaryErrorCode,
                  recoveryGroupId: requestedRecovery.groupId,
                  attempt: requestedRecovery.attempt,
                  ...diagnostic,
                },
                error: toAgentTraceError(toolInputError),
              });
              continue;
            }
            const terminalError = activeRecovery
              ? toolInputRecoveryExhausted(toolInputError, activeRecovery)
              : toolInputError;
            this.clearToolInputRecovery();
            emitAgentTrace(this.container.adapters.trace, {
              source: 'core.runtime',
              level: 'error',
              category: 'tool',
              name: activeRecovery ? 'tool.input.recovery_exhausted' : 'tool.input.rejected',
              context: turnTrace,
              data: {
                toolName: toolInputError.toolName,
                errorCode: terminalError.code,
                primaryErrorCode: terminalError.primaryErrorCode,
                ...(activeRecovery
                  ? {
                      recoveryGroupId: activeRecovery.groupId,
                      attempt: activeRecovery.attempt + 1,
                    }
                  : {}),
                ...diagnostic,
              },
              error: toAgentTraceError(terminalError),
            });
            await this.finalizeFailedRootSubagents(turnTrace, terminalError.message);
            yield runtimeError(terminalError.message, this.agentId, terminalError, turnTrace);
            yield makeFinalResult(finalText, true, 'tool_input_invalid', usage, [
              terminalError.message,
            ]);
            await this.persistTranscript();
            return finalText;
          }
          const partial = partialAssistantResult(error);
          if (partial) {
            finalText = partial.text;
            this.activeTrace = createAgentTraceContext({
              ...turnTrace,
              modelRequestId: partial.modelRequestId ?? turnTrace.modelRequestId,
              spanId: partial.spanId ?? turnTrace.spanId,
              parentSpanId: partial.parentSpanId ?? turnTrace.parentSpanId,
            });
            yield {
              type: 'assistant_message',
              createdAt: this.messages.find((message) => message.id === partial.messageId)
                ?.createdAt,
              messageId: partial.messageId,
              text: partial.text,
              content: [{ type: 'text', text: partial.text }],
              agentId: this.agentId,
            };
          }
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'error',
            category: 'turn',
            name: 'agent.turn.failed',
            context: turnTrace,
            data: { stopReason: partial?.status ?? 'error' },
            error: toAgentTraceError(error),
          });
          await this.finalizeFailedRootSubagents(
            this.activeTrace ?? turnTrace,
            `Parent model request failed: ${errorToMessage(error)}`,
          );
          yield runtimeError(errorToMessage(error), this.agentId, error, this.activeTrace);
          yield makeFinalResult(finalText, true, partial?.status ?? 'error', usage, [
            errorToMessage(error),
          ]);
          await this.persistTranscript();
          return finalText;
        }

        if (this.sendBudget?.error) throw this.sendBudget.error;
        stopReason = assistant.stopReason;
        mergeNumericUsage(aggregateUsage, assistant.usage);
        Object.assign(this.executionUsage, aggregateUsage);
        usage = aggregateUsage;
        const outputLimitHit = isOutputTokenLimitStopReason(assistant.stopReason);
        const assistantToolCalls = outputLimitHit ? [] : assistant.toolCalls;
        const admittedToolCalls: RuntimeToolCall[] = [];
        if (assistantToolCalls.length > 0 || (recoveryAtTurnStart && !outputLimitHit)) {
          try {
            if (recoveryAtTurnStart) {
              assertDirectedToolInputRecoveryCalls(
                assistantToolCalls,
                recoveryAtTurnStart.toolName,
              );
            }
            const tools = this.visibleTools();
            for (const toolCall of assistantToolCalls) {
              try {
                admitRuntimeToolCall(toolCall, tools);
                admittedToolCalls.push(toolCall);
              } catch (error) {
                if (
                  !isToolInputAdmissionError(error) ||
                  error.code !== TOOL_INPUT_SCHEMA_INVALID_CODE ||
                  !error.retryable ||
                  isRawToolInput(toolCall.input) ||
                  !tools.some((tool) => tool.name === toolCall.name)
                )
                  throw error;
                const diagnostic = sanitizedToolInputDiagnostic(
                  error,
                  toolCall.input,
                  tools.find((tool) => tool.name === toolCall.name)?.inputSchema,
                );
                emitAgentTrace(this.container.adapters.trace, {
                  source: 'core.runtime',
                  level: 'warn',
                  category: 'tool',
                  name: 'tool.input.rejected',
                  context: turnTrace,
                  data: { toolName: error.toolName, executed: false, ...diagnostic },
                  error: toAgentTraceError(error),
                });
              }
            }
          } catch (error) {
            if (!isToolInputAdmissionError(error)) throw error;
            const rejectedCall = assistantToolCalls.find((call) => call.name === error.toolName);
            const diagnostic = this.recordToolInputRejection(error, rejectedCall?.input);
            const activeRecovery = this.currentToolInputRecovery();
            const requestedRecovery = activeRecovery
              ? undefined
              : await this.startToolInputRecovery(error);
            if (requestedRecovery) {
              emitAgentTrace(this.container.adapters.trace, {
                source: 'core.runtime',
                level: 'warn',
                category: 'tool',
                name: 'tool.input.recovery_requested',
                context: turnTrace,
                data: {
                  toolName: error.toolName,
                  errorCode: error.code,
                  primaryErrorCode: requestedRecovery.primaryErrorCode,
                  recoveryGroupId: requestedRecovery.groupId,
                  attempt: requestedRecovery.attempt,
                  ...diagnostic,
                },
                error: toAgentTraceError(error),
              });
              continue;
            }
            const terminalError = activeRecovery
              ? toolInputRecoveryExhausted(error, activeRecovery)
              : error;
            this.clearToolInputRecovery();
            emitAgentTrace(this.container.adapters.trace, {
              source: 'core.runtime',
              level: 'error',
              category: 'tool',
              name: activeRecovery ? 'tool.input.recovery_exhausted' : 'tool.input.rejected',
              context: turnTrace,
              data: {
                toolName: error.toolName,
                errorCode: terminalError.code,
                primaryErrorCode: terminalError.primaryErrorCode,
                ...(activeRecovery
                  ? {
                      recoveryGroupId: activeRecovery.groupId,
                      attempt: activeRecovery.attempt + 1,
                    }
                  : {}),
                ...diagnostic,
              },
              error: toAgentTraceError(terminalError),
            });
            await this.finalizeFailedRootSubagents(turnTrace, terminalError.message);
            yield runtimeError(terminalError.message, this.agentId, terminalError, turnTrace);
            yield makeFinalResult(finalText, true, 'tool_input_invalid', usage, [
              terminalError.message,
            ]);
            await this.persistTranscript();
            return finalText;
          }
        }
        if (recoveryAtTurnStart && !outputLimitHit) {
          this.completeToolInputRecovery(recoveryAtTurnStart, turnTrace);
        }
        this.recordPlannedToolCalls(admittedToolCalls);
        finalText = assistant.text;
        if (outputLimitHit || assistant.text.length > 0 || assistantToolCalls.length > 0) {
          this.messages.push({
            id: assistant.messageId,
            createdAt: assistant.createdAt,
            role: 'assistant',
            content: assistant.text,
            toolCalls: assistantToolCalls,
            metadata: {
              stopReason: assistant.stopReason,
              usage: assistant.usage,
              ...(assistant.reasoning ? { reasoningContent: assistant.reasoning } : {}),
              ...(assistant.webSearches?.length ? { webSearches: assistant.webSearches } : {}),
              ...(outputLimitHit && assistant.toolCalls.length > 0
                ? { droppedToolCallsDueToOutputLimit: assistant.toolCalls.length }
                : {}),
            },
          });
          await this.persistTranscript();
          if (!suppressPreliminaryAssistant) {
            yield {
              type: 'assistant_message',
              createdAt: assistant.createdAt,
              messageId: assistant.messageId,
              text: assistant.text,
              content: assistantToolCalls.length
                ? [{ type: 'text', text: assistant.text }, ...assistantToolCalls]
                : [{ type: 'text', text: assistant.text }],
              agentId: this.agentId,
            };
          }
        }

        if (outputLimitHit) {
          if (perSendPolicy?.stopOnOutputTokenLimit === true) {
            const message = 'Model hit the output token limit. Recovery disabled for this send.';
            emitAgentTrace(this.container.adapters.trace, {
              source: 'core.runtime',
              level: 'warn',
              category: 'run',
              name: 'agent.execution_policy.output_token_limit_stop',
              context: this.activeTrace ?? turnTrace,
              data: { stopReason: assistant.stopReason, stopOnOutputTokenLimit: true },
            });
            await this.finalizeFailedRootSubagents(turnTrace, message);
            yield runtimeError(message, this.agentId);
            yield makeFinalResult(assistant.text, true, stopReason, usage, [message]);
            await this.persistTranscript();
            return assistant.text;
          }
          if (outputTokenRecoveries < MAX_OUTPUT_TOKENS_RECOVERY_LIMIT) {
            outputTokenRecoveries += 1;
            this.messages.push({
              id: createMessageId('user'),
              createdAt: Date.now(),
              role: 'user',
              content: outputTokenRecoveryMessage(
                outputTokenRecoveries,
                MAX_OUTPUT_TOKENS_RECOVERY_LIMIT,
              ),
              metadata: {
                runtime: 'max_output_tokens_recovery',
                stopReason: assistant.stopReason,
                attempt: outputTokenRecoveries,
              },
            });
            await this.persistTranscript();
            continue;
          }

          const message = `Model hit the output token limit ${MAX_OUTPUT_TOKENS_RECOVERY_LIMIT} times and did not finish the turn.`;
          await this.finalizeFailedRootSubagents(turnTrace, message);
          yield runtimeError(message, this.agentId);
          yield makeFinalResult(assistant.text, true, stopReason, usage, [message]);
          await this.persistTranscript();
          return assistant.text;
        }

        if (assistantToolCalls.length === 0 && isToolStopReason(assistant.stopReason)) {
          const message =
            'Model finished with tool_calls but did not include a parseable tool call payload, even after retrying once with tool_choice=required. Enable MODEL_DEBUG=1 to inspect provider stream chunks, or use a model/provider that supports OpenAI function calling.';
          await this.finalizeFailedRootSubagents(turnTrace, message);
          yield runtimeError(message, this.agentId);
          yield makeFinalResult(assistant.text, true, stopReason, usage, [message]);
          await this.persistTranscript();
          return assistant.text;
        }

        if (assistantToolCalls.length === 0) {
          if (
            !this.agentId &&
            !this.container.abortController.signal.aborted &&
            (await this.userInputQueue.hasPending())
          )
            continue;
          if (!this.agentId && !backgroundBarrierUsed) {
            const background = this.container.subagentCoordinator
              .list(runTrace.rootRunId)
              .filter((run) => run.background);
            if (background.length > 0) {
              backgroundBarrierUsed = true;
              if (background.some((run) => !isTerminalSubagentState(run.state))) {
                const waited = await this.container.subagentCoordinator.wait(
                  background.map((run) => run.runId),
                  this.container.subagents?.maxRunMs,
                );
                const remaining = waited.filter((run) => !isTerminalSubagentState(run.state));
                for (const run of remaining) {
                  this.container.subagentCoordinator.cancel(
                    run.runId,
                    'Parent completion barrier timed out.',
                  );
                }
                if (remaining.length > 0) {
                  await this.container.subagentCoordinator.wait(
                    remaining.map((run) => run.runId),
                    1_000,
                  );
                }
              }
              const results = this.container.subagentCoordinator
                .list(runTrace.rootRunId)
                .filter((run) => run.background && run.result)
                .map((run) => run.result!);
              if (results.length > 0) {
                const injectedResults = formatSubagentResultsForParent(results);
                emitAgentTrace(this.container.adapters.trace, {
                  source: 'core.runtime',
                  level: 'info',
                  category: 'subagent',
                  name: 'subagent.barrier.results_injected',
                  context: runTrace,
                  data: {
                    count: results.length,
                    injectedResultsBytes: new TextEncoder().encode(injectedResults).byteLength,
                  },
                });
                this.messages.push({
                  id: createMessageId('subagent_results'),
                  createdAt: Date.now(),
                  role: 'user',
                  content: injectedResults,
                  metadata: { runtime: 'subagent_barrier', isMeta: true },
                });
                await this.persistTranscript();
                continue;
              }
            }
          }
          if (!this.agentId && this.container.appState.get().permissionMode !== 'plan') {
            await this.verifyBatchProgress();
            const batch = this.container.appState.get().batchProgress;
            const current = selectBatchTargets(batch, this.batchTargets);
            if (batch && current) {
              const summary = batchSummary(current, undefined, batch);
              const disposition = batchDisposition(current);
              if (disposition === 'continue') {
                const state = JSON.stringify(
                  current.items.map((item) => ({
                    path: item.path,
                    status: item.status,
                    checks: item.checks,
                    fingerprint: item.verification?.fingerprint,
                    saved: item.verification?.saved,
                    valid: item.verification?.valid,
                    checksPassed: item.verification?.checksPassed,
                  })),
                );
                stalledBatchStops = state === lastBatchState ? stalledBatchStops + 1 : 0;
                lastBatchState = state;
                if (stalledBatchStops >= 3) {
                  const message =
                    'Batch remains incomplete after repeated stops without progress. Progress saved.';
                  await this.persistTranscript();
                  yield makeFinalResult(message, true, 'task_stalled', aggregateUsage, [message]);
                  return message;
                }
                this.messages.push({
                  id: createMessageId('batch_continue'),
                  createdAt: Date.now(),
                  role: 'user',
                  content: `Runtime completion check: the batch is NOT complete. Continue the next agreed targets with tools, working in small groups without pausing between groups. Reuse existing answers and authorization; choose the recommended approach for ordinary decisions already delegated to you. If a genuinely unresolved user decision is required, call AskUserQuestion when available and wait for its answer before dependent work; a text-only request to choose does not create an interactive question. Read uncertain saves before retrying; add acceptance checks and request TodoWrite status=verify. ${summary}`,
                  metadata: { runtime: 'batch_continuation', isMeta: true },
                });
                await this.persistTranscript();
                continue;
              }
              finalText = assistant.text;
              if (
                !this.container.abortController.signal.aborted &&
                (await this.userInputQueue.hasPending())
              )
                continue;
              settleCompletedBatch(batch, this.batchTargets);
              completedNormally = true;
              await this.persistTranscript();
              yield makeFinalResult(finalText, false, disposition, aggregateUsage);
              await this.persistTranscript();
              return finalText;
            }
          }
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'info',
            category: 'turn',
            name: 'agent.turn.completed',
            context: turnTrace,
            data: { stopReason, usage, toolCallCount: 0 },
          });
          if (
            !this.agentId &&
            !this.container.abortController.signal.aborted &&
            (await this.userInputQueue.hasPending())
          )
            continue;
          completedNormally = true;
          yield makeFinalResult(assistant.text, false, stopReason, usage);
          await this.persistTranscript();
          return assistant.text;
        }

        const pendingNewMessages: RuntimeMessage[] = [];
        let planApproval: ToolExecutionResult | undefined;
        try {
          planApproval = yield* this.executeToolCallBatches(
            assistantToolCalls,
            pendingNewMessages,
            !this.agentId &&
              typeof submittedInput !== 'string' &&
              submittedInput.metadata?.chatMode === 'design',
          );
        } catch (error) {
          await this.finalizeFailedRootSubagents(
            turnTrace,
            `Parent tool execution failed: ${errorToMessage(error)}`,
          );
          throw error;
        }
        if (pendingNewMessages.length > 0) {
          this.messages.push(...pendingNewMessages);
          await this.persistTranscript();
        }
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'info',
          category: 'turn',
          name: 'agent.turn.completed',
          context: turnTrace,
          data: { stopReason, usage, toolCallCount: assistantToolCalls.length },
        });
        if (planApproval && !this.container.abortController.signal.aborted) {
          completedNormally = true;
          finalText = assistant.text || planApproval.content;
          yield makeFinalResult(finalText, false, 'end_turn', aggregateUsage);
          return finalText;
        }
      }

      await this.finalizeFailedRootSubagents(
        this.activeTrace ?? runTrace,
        `Maximum agent turns reached (${turnLimit}).`,
      );
      yield runtimeError(`Maximum agent turns reached (${turnLimit}).`, this.agentId);
      yield makeFinalResult(finalText, true, 'max_turns', aggregateUsage, [
        'Maximum agent turns reached.',
      ]);
      await this.persistTranscript();
      return finalText;
    } catch (error) {
      await this.finalizeFailedRootSubagents(
        this.activeTrace ?? runTrace,
        `Parent agent failed: ${errorToMessage(error)}`,
      );
      throw error;
    } finally {
      if (!completedNormally) {
        await this.finalizeFailedRootSubagents(
          this.activeTrace ?? runTrace,
          'Parent agent stream ended before successful completion.',
        );
      }
      if (perSendPolicy) {
        this.transientAllowedTools = undefined;
        this.container.model = previousModel;
        this.container.metadata = previousMetadata;
        this.container.appState.set({
          ...previousSkillState,
          todos: this.container.appState.get().todos,
          batchProgress: this.container.appState.get().batchProgress,
        });
        this.refreshToolPool();
      }
    }
  }

  private async finalizeFailedRootSubagents(
    trace: AgentTraceContext,
    reason: string,
  ): Promise<void> {
    // Child engines share the root id with their parent. Their executor owns
    // normalization to failed/conflicted/canceled; a child must never cancel
    // itself (or its siblings) while reporting its own terminal result.
    if (this.agentId) return;
    const activeRuns = this.container.subagentCoordinator
      .list(trace.rootRunId)
      .filter((run) => !isTerminalSubagentState(run.state));
    if (activeRuns.length === 0) return;

    const cancellation = Object.assign(new Error(reason), { name: 'AbortError' });
    for (const run of activeRuns) {
      this.container.permissionChannel.rejectForRun(run.runId, cancellation);
    }
    this.container.subagentCoordinator.cancelAll(trace.rootRunId, reason);
    await this.container.subagentCoordinator.wait(
      activeRuns.map((run) => run.runId),
      1_000,
    );
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: 'warn',
      category: 'subagent',
      name: 'subagent.parent_failed_cleanup',
      context: trace,
      data: {
        rootRunId: trace.rootRunId,
        canceledRunIds: activeRuns.map((run) => run.runId),
        reason,
      },
    });
  }

  private async *runModelTurn(
    options: RunModelTurnOptions = {},
    suppressAssistantPresentation = false,
  ): AsyncGenerator<AgentStreamEvent, TurnResult> {
    this.assertSendBudget();
    const parentTrace =
      this.activeTrace ??
      createAgentTraceContext({
        sessionId: this.container.sessionId,
        agentId: this.agentId,
      });
    const trace = createAgentTraceContext({
      ...parentTrace,
      modelRequestId: `model_${randomUUID()}`,
      spanId: `span_${randomUUID()}`,
      parentSpanId: parentTrace.spanId,
    });
    this.activeTrace = trace;
    const queuedIds = this.agentId
      ? []
      : await this.userInputQueue.prepareRequest(
          this.messages,
          () => this.persistTranscript(),
          this.container.abortController.signal,
        );
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: 'info',
      category: 'model',
      name: 'model.turn.started',
      context: trace,
      data: { model: this.container.model, toolChoice: options.toolChoice },
    });
    let modelTerminalObserved = false;
    let turn: AsyncGenerator<AgentStreamEvent, TurnResult> | undefined;
    try {
      turn = runModelTurn({
        container: this.container,
        tools: this.visibleTools(),
        messages: this.messages,
        activeToolInputRecoveryGroupId: this.currentToolInputRecovery()?.groupId,
        agentId: this.agentId,
        parentToolUseId: this.parentToolUseId,
        agentPrompt: this.agentPrompt,
        batchTargets: this.batchTargets,
        options,
        trace,
        compactMessages: (compactOptions, measurement) =>
          this.compactMessages(compactOptions, measurement),
        persistTranscript: () => this.persistTranscript(),
        onRequestStarted: () => this.userInputQueue.confirmRequest(queuedIds, trace),
      });
      let result!: TurnResult;
      while (true) {
        const step = await turn.next();
        if (step.done) {
          result = step.value;
          break;
        }
        if (!suppressAssistantPresentation || !isAssistantPresentationEvent(step.value)) {
          yield step.value;
        }
      }
      modelTerminalObserved = true;
      if (this.sendBudget) {
        this.sendBudget.completed += 1;
        mergeNumericUsage(this.sendBudget.usage, result.usage);
      }
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'info',
        category: 'model',
        name: 'model.turn.completed',
        context: trace,
        data: { stopReason: result.stopReason, usage: result.usage },
      });
      return result;
    } catch (error) {
      modelTerminalObserved = true;
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'error',
        category: 'model',
        name: 'model.turn.failed',
        context: trace,
        error: toAgentTraceError(error),
      });
      throw error;
    } finally {
      try {
        // Manual next() forwarding does not automatically close the inner stream.
        await turn?.return(undefined as never);
      } finally {
        if (!modelTerminalObserved) {
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'warn',
            category: 'model',
            name: 'model.turn.failed',
            context: trace,
            data: {
              stopReason: this.container.abortController.signal.aborted
                ? 'interrupted'
                : 'stream_closed',
            },
          });
        }
      }
    }
  }

  private async *runMeasuredModelTurn(
    options: RunModelTurnOptions = {},
    suppressAssistantPresentation = false,
  ): AsyncGenerator<AgentStreamEvent, TurnResult> {
    this.assertSendBudget();
    const startedAt = Date.now();
    this.executionMetrics.modelRequests += 1;
    try {
      return yield* this.runModelTurn(options, suppressAssistantPresentation);
    } finally {
      this.executionMetrics.modelDurationMs += Math.max(0, Date.now() - startedAt);
    }
  }

  private assertSendBudget(): void {
    const budget = this.sendBudget;
    if (!budget) return;
    if (budget.error) throw budget.error;
    if (budget.deadline !== undefined && Date.now() >= budget.deadline) {
      this.expireSendDeadline();
      throw budget.error;
    }
    if (
      budget.maxConsecutiveUnchangedToolResults !== undefined &&
      (budget.unchangedTools?.count ?? 0) >= budget.maxConsecutiveUnchangedToolResults
    ) {
      budget.dimension = 'unchanged_tool_results';
      budget.error = new Error(
        `Execution stopped after ${budget.unchangedTools!.count} provably unchanged tool results. Task remains unfinished.`,
      );
      throw budget.error;
    }
    if (
      budget.maxCompletedModelRequests !== undefined &&
      budget.completed >= budget.maxCompletedModelRequests
    ) {
      budget.dimension = 'completed_model_requests';
      budget.error = new Error(
        `Execution budget exhausted after ${budget.completed} completed model requests.`,
      );
      throw budget.error;
    }
  }

  private expireSendDeadline(): void {
    const budget = this.sendBudget;
    if (!budget || budget.error) return;
    budget.dimension = 'deadline';
    budget.error = new Error('Execution deadline reached. Task remains unfinished.');
    this.container.abortController.abort(budget.error);
    this.container.permissionChannel.rejectAll(budget.error);
    this.container.subagentCoordinator.cancelAll(this.activeTrace?.rootRunId, budget.error.message);
  }

  private async *runSubagent(input: {
    agentType: string;
    description: string;
    prompt: string;
    model?: string;
    allowedTools?: string[];
    effort?: SkillEffort;
    maxTurns?: number;
    parentToolUseId?: string;
    runInBackground?: boolean;
    access?: 'read' | 'write';
    writeScopes?: string[];
    acceptanceCriteria?: string[];
    referencedPaths?: string[];
    contextSummary?: string;
  }): AsyncGenerator<AgentStreamEvent, string> {
    const definition = this.findAgent(input.agentType);
    if (!definition) {
      throw new SubagentError('AGENT_UNKNOWN_TYPE', `Unknown sub-agent type: ${input.agentType}`);
    }
    if (this.agentId) {
      throw new SubagentError('AGENT_MAX_DEPTH', 'Sub-agents cannot delegate to other sub-agents.');
    }
    const parentTrace =
      this.activeTrace ??
      createAgentTraceContext({
        sessionId: this.container.sessionId,
        agentId: this.agentId,
      });
    const access =
      input.access ?? definition.access ?? this.container.subagents?.defaultAccess ?? 'read';
    assertSubagentRoleAccess(definition, access);
    const roleModel =
      this.container.subagents?.roleModels?.[
        input.agentType as keyof NonNullable<typeof this.container.subagents.roleModels>
      ];
    const configuredModel =
      roleModel ??
      (definition.roleModel && definition.roleModel !== 'inherit'
        ? definition.roleModel
        : definition.model && definition.model !== 'inherit'
          ? definition.model
          : undefined);
    const requestedModel = input.model ?? configuredModel;
    const modelResolution = resolveSubagentModel(
      requestedModel,
      this.container.model,
      this.container.subagents?.availableModels,
      input.model !== undefined,
    );
    if (modelResolution.fallback) {
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'warn',
        category: 'scheduler',
        name: 'subagent.model.fallback',
        context: parentTrace,
        data: { requestedModel, fallbackModel: this.container.model, agentType: input.agentType },
      });
    }
    const requestedWriteScopes = input.writeScopes ?? definition.defaultWriteScopes ?? [];
    if (access === 'read' && requestedWriteScopes.length > 0) {
      throw new SubagentError(
        'AGENT_ROLE_ACCESS_MISMATCH',
        'Read-only sub-agents cannot declare write_scopes. Use the implement role with access="write".',
      );
    }
    const writeScopes =
      access === 'write'
        ? await resolveSubagentWriteScopes(
            this.container.adapters.workspace,
            this.container.currentDirectory,
            requestedWriteScopes,
          )
        : [];
    const request: SubagentTaskRequest = {
      traceId: parentTrace.traceId,
      rootRunId: parentTrace.rootRunId,
      parentRunId: parentTrace.runId,
      parentAgentId: this.agentId,
      sessionId: this.container.sessionId,
      rootSessionId: parentTrace.rootSessionId ?? this.container.sessionId,
      agentType: input.agentType,
      description: input.description,
      prompt: input.prompt,
      cwd: this.container.currentDirectory,
      access,
      writeScopes,
      acceptanceCriteria: input.acceptanceCriteria,
      referencedPaths: input.referencedPaths,
      contextSummary: input.contextSummary,
      model: modelResolution.model,
      maxTurns: input.maxTurns ?? definition.maxTurns,
      maxRunMs: definition.maxRunMs,
      depth: 1,
      background: input.runInBackground,
      parentToolUseId: input.parentToolUseId,
    };
    if (access === 'write' && !request.writeScopes?.length) {
      throw new SubagentError(
        'AGENT_WRITE_SCOPE_REQUIRED',
        'Write-enabled sub-agents require at least one explicit write scope.',
      );
    }
    const handle = this.container.subagentCoordinator.start(request, async (execution) => {
      const childTrace = createChildAgentTraceContext(parentTrace, {
        runId: execution.run.runId,
        agentId: execution.run.agentId,
        sessionId: execution.run.agentId,
        spanId: `span_${randomUUID()}`,
        parentSpanId: parentTrace.spanId,
      });
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'info',
        category: 'subagent',
        name: 'subagent.started',
        context: childTrace,
        data: {
          agentType: input.agentType,
          description: input.description,
          access,
          displayName: execution.run.displayName,
          background: execution.run.background,
        },
      });

      const parentMode = this.container.appState.get().permissionMode;
      const childAbortController = controllerFollowing(execution.signal);
      const scopedWorkspace = await createScopedWorkspaceAdapter(
        this.container.adapters.workspace,
        this.container.currentDirectory,
        access,
        execution.run.writeScopes,
        execution.signal,
      );
      execution.signal.addEventListener(
        'abort',
        () => {
          this.container.permissionChannel.rejectForRun(
            execution.run.runId,
            Object.assign(new Error(String(execution.signal.reason ?? 'Sub-agent canceled.')), {
              name: 'AbortError',
            }),
          );
        },
        { once: true },
      );
      const childContainer: RuntimeContainer = {
        ...this.container,
        adapters: { ...this.container.adapters, workspace: scopedWorkspace },
        sessionId: execution.run.agentId,
        model: request.model,
        thinking: definition.thinking
          ? { ...this.container.thinking, ...definition.thinking }
          : this.container.thinking,
        maxTurns: execution.context.maxTurns,
        appState: new RuntimeAppStateStore({
          permissionMode:
            parentMode === 'plan' ? 'plan' : (definition.permissionMode ?? parentMode),
          todos: [],
          skillAllowedTools: input.allowedTools,
          skillEffort: input.effort,
        }),
        eventBus: new RuntimeEventBus(),
        fileState: new FileStateCache(),
        abortController: childAbortController,
        subagents: { ...this.container.subagents, enabled: false },
        agents: [],
        metadata: {
          ...this.container.metadata,
          parentSessionId: this.container.sessionId,
          parentAgentId: this.agentId,
          agentType: input.agentType,
          subagent: true,
          agentId: execution.run.agentId,
          runId: execution.run.runId,
          rootRunId: execution.run.rootRunId,
          priority: 'subagent',
          displayName: execution.run.displayName,
          ...(input.effort !== undefined ? { effort: input.effort } : {}),
        },
      };
      const childToolFilter = (tool: RuntimeTool) =>
        toolAllowedForAgent(tool.name, definition) &&
        tool.name !== AGENT_TOOL_NAME &&
        !tool.name.startsWith('Agent') &&
        toolAllowedForAccess(tool, access) &&
        toolAllowedForWorkspaceCapabilities(tool.name, scopedWorkspace);
      const childTools = childContainer
        .createToolsForSession(createToolRegistryContext(childContainer))
        .filter(childToolFilter);
      const childEngine = new QueryEngine({
        container: childContainer,
        tools: childTools,
        agentId: execution.run.agentId,
        parentToolUseId: input.parentToolUseId,
        agentPrompt: definition.prompt,
        toolFilter: childToolFilter,
        writerScopes: execution.run.writeScopes,
        executionPolicy: definition,
      });
      let phaseBeforeToolResult: SubagentRunMetrics['phase'] | undefined;
      const reportLiveMetrics = (event?: AgentStreamEvent) => {
        const metrics = childEngine.getExecutionMetrics();
        // A tool result is yielded before QueryEngine resumes and records its
        // successful workflow milestone. Do not let that pre-result snapshot
        // overwrite the coordinator's event-derived phase in the meantime.
        if (event?.type === 'tool_result') phaseBeforeToolResult = metrics.phase;
        if (phaseBeforeToolResult && metrics.phase === phaseBeforeToolResult) {
          const stableMetrics: Partial<SubagentRunMetrics> = { ...metrics };
          delete stableMetrics.phase;
          execution.reportMetrics(stableMetrics, childEngine.getExecutionUsage());
          return;
        }
        phaseBeforeToolResult = undefined;
        execution.reportMetrics(metrics, childEngine.getExecutionUsage());
      };
      execution.reportMetrics(childEngine.getExecutionMetrics(), childEngine.getExecutionUsage());

      const contextPackBytes = new TextEncoder().encode(
        JSON.stringify(execution.context),
      ).byteLength;
      let text = '';
      let isError = false;
      let stopReason: string | null | undefined;
      let usage: unknown;
      let finalErrors: string[] = [];
      let lastRuntimeError: { message: string; code?: string } | undefined;
      let terminalExecutionError: unknown;
      let conflict: { code: string; message: string } | undefined;
      const fileActivity = createSubagentFileActivity();
      try {
        for await (const event of childEngine.submitMessage({
          text: JSON.stringify(execution.context),
          trace: childTrace,
        })) {
          if (event.type === 'result') {
            text = event.text;
            isError = event.isError;
            stopReason = event.stopReason;
            usage = event.usage;
            finalErrors = event.errors?.filter(Boolean) ?? [];
          } else if (event.type === 'runtime_error') {
            lastRuntimeError = { message: event.message, code: event.code };
          }
          recordSubagentFileActivity(fileActivity, event);
          if (event.type === 'tool_result' && isSubagentWriteFailureCode(event.errorCode)) {
            conflict = {
              code: event.errorCode!,
              message:
                typeof event.result === 'string' ? event.result : JSON.stringify(event.result),
            };
            childAbortController.abort(new SubagentError(event.errorCode!, conflict.message));
          }
          reportLiveMetrics(event);
          execution.emit({ type: 'subagent_event', agentId: execution.run.agentId, event });
        }
        if (execution.signal.aborted) {
          const reason = execution.signal.reason;
          throw reason instanceof Error
            ? reason
            : Object.assign(new Error(String(reason ?? 'Sub-agent canceled.')), {
                name: 'AbortError',
              });
        }
      } catch (error) {
        execution.reportMetrics(childEngine.getExecutionMetrics(), childEngine.getExecutionUsage());
        if (conflict) {
          text = conflict.message;
          isError = true;
          stopReason = 'conflicted';
        } else {
          const timeout = error instanceof SubagentError && error.code === 'AGENT_TIMEOUT';
          const permissionTimeoutError =
            error instanceof SubagentError && error.code === 'AGENT_PERMISSION_TIMEOUT'
              ? error
              : execution.signal.reason instanceof SubagentError &&
                  execution.signal.reason.code === 'AGENT_PERMISSION_TIMEOUT'
                ? execution.signal.reason
                : undefined;
          const permissionTimeout = permissionTimeoutError !== undefined;
          if (permissionTimeout) {
            terminalExecutionError = permissionTimeoutError;
            text = permissionTimeoutError.message;
            isError = true;
            stopReason = 'waiting_permission';
            if (!finalErrors.includes(permissionTimeoutError.message)) {
              finalErrors.push(permissionTimeoutError.message);
            }
          } else {
            const terminalName = timeout
              ? 'subagent.interrupted'
              : execution.signal.aborted
                ? 'subagent.canceled'
                : 'subagent.failed';
            emitAgentTrace(this.container.adapters.trace, {
              source: 'core.runtime',
              level: execution.signal.aborted ? 'warn' : 'error',
              category: 'subagent',
              name: terminalName,
              context: childTrace,
              data: {
                agentType: input.agentType,
                contextPackBytes,
                returnedResultBytes: 0,
                returnedSummaryChars: 0,
              },
              error: toAgentTraceError(error),
            });
            throw error;
          }
        }
      }
      const normalizedUsage = numericUsage(usage);
      const stoppedIncomplete =
        stopReason === 'incomplete' ||
        stopReason === 'max_turns' ||
        stopReason === 'stalled_before_write' ||
        stopReason === 'no_progress' ||
        stopReason === 'waiting_permission' ||
        isOutputTokenLimitStopReason(stopReason);
      let resultStatus: SubagentResult['status'] = conflict
        ? 'conflicted'
        : stoppedIncomplete
          ? 'incomplete'
          : isError
            ? 'failed'
            : 'completed';
      const diagnostic = finalErrors[0] ?? lastRuntimeError?.message;
      let errorCode = conflict?.code ?? lastRuntimeError?.code;
      if (!errorCode && stopReason === 'max_turns') errorCode = 'AGENT_MAX_TURNS';
      if (!errorCode && stopReason === 'stalled_before_write') {
        errorCode = 'AGENT_STALLED_BEFORE_WRITE';
      }
      if (!errorCode && stopReason === 'no_progress') errorCode = 'AGENT_NO_PROGRESS';
      if (!errorCode && stopReason === 'waiting_permission') {
        errorCode = 'AGENT_PERMISSION_TIMEOUT';
      }
      if (!errorCode && isOutputTokenLimitStopReason(stopReason)) {
        errorCode = 'AGENT_OUTPUT_LIMIT';
      }
      const metrics = childEngine.getExecutionMetrics();
      const missingPageMilestones =
        definition.requirePageWorkflowMilestones === true && resultStatus === 'completed'
          ? missingLocodePageMilestones(metrics)
          : [];
      const workflowDiagnostic = missingPageMilestones.length
        ? `Page workflow ended before required milestone(s): ${missingPageMilestones.join(', ')}.`
        : undefined;
      if (workflowDiagnostic) {
        resultStatus = 'incomplete';
        errorCode = 'AGENT_WORKFLOW_INCOMPLETE';
      }
      let resultSummary = conflict?.message || text.trim();
      if (resultStatus === 'incomplete') {
        const reason =
          workflowDiagnostic ??
          diagnostic ??
          `Sub-agent stopped before completion (${stopReason ?? 'unknown'}).`;
        const changed = summarizeChangedFiles(fileActivity.filesChanged);
        if (input.agentType === 'locode-page-writer') {
          const elapsedMs = Math.max(
            0,
            Date.now() - Date.parse(execution.run.startedAt ?? execution.run.createdAt),
          );
          const writes = metrics.writeCalls + metrics.editCalls;
          const progressReason =
            stopReason === 'no_progress'
              ? `连续${this.noProgressTurns}回合未完成工作流里程碑；`
              : '';
          resultSummary = `${progressReason}实际运行${formatElapsedDuration(elapsedMs)}；上下文包${metrics.contextPackResources}份；额外读取${metrics.resourceReads}份（${metrics.uniqueResourceReads}份唯一）；${writes === 0 ? '未发生文件写入' : `已尝试${writes}次文件写入`}。${reason}${changed ? ` ${changed}` : ''}`;
        } else {
          resultSummary = changed ? `${reason} ${changed}` : reason;
        }
        errorCode ??= 'AGENT_INCOMPLETE';
      } else if (!resultSummary && resultStatus === 'completed') {
        const changed = summarizeChangedFiles(fileActivity.filesChanged);
        if (changed) resultSummary = changed;
        else {
          resultStatus = 'incomplete';
          resultSummary = 'Sub-agent returned no summary and no verifiable file changes.';
          errorCode = 'AGENT_EMPTY_SUMMARY';
        }
      } else if (!resultSummary) {
        resultSummary = diagnostic ?? `Sub-agent ${resultStatus}.`;
      }
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level:
          resultStatus === 'completed' ? 'info' : resultStatus === 'incomplete' ? 'warn' : 'error',
        category: 'subagent',
        name: `subagent.${resultStatus}`,
        context: childTrace,
        data: {
          agentType: input.agentType,
          stopReason,
          contextPackBytes,
          returnedResultBytes: new TextEncoder().encode(
            JSON.stringify({
              status: resultStatus,
              summary: resultSummary,
              usage: normalizedUsage,
            }),
          ).byteLength,
          returnedSummaryChars: resultSummary.length,
          childInputTokens: normalizedUsage?.inputTokens,
          childOutputTokens: normalizedUsage?.outputTokens,
          errorCode,
          ...childEngine.getExecutionMetrics(),
        },
        ...(terminalExecutionError ? { error: toAgentTraceError(terminalExecutionError) } : {}),
      });
      metrics.phase = resultStatus === 'completed' ? 'completed' : metrics.phase;
      execution.reportMetrics(metrics, normalizedUsage);
      return {
        status: resultStatus,
        summary: resultSummary,
        filesRead: fileActivity.filesRead,
        filesChanged: fileActivity.filesChanged,
        usage: normalizedUsage,
        metrics,
        errors: finalErrors.length > 0 ? finalErrors : undefined,
        stopReason,
        errorCode,
        blockers:
          conflict || (resultStatus !== 'completed' && diagnostic)
            ? [conflict?.message ?? diagnostic!]
            : undefined,
      };
    });

    const run =
      this.container.subagentCoordinator
        .list()
        .find((candidate) => candidate.runId === handle.run.runId) ?? handle.run;
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: run.state === 'queued' || run.state === 'waiting_writer' ? 'debug' : 'info',
      category: 'scheduler',
      name: `subagent.${run.state}`,
      context: parentTrace,
      data: { runId: run.runId, agentType: run.agentType, access: run.access },
    });
    yield {
      type: 'subagent_start',
      agentId: run.agentId,
      agentType: input.agentType,
      description: input.description,
      async: input.runInBackground === true,
      parentToolUseId: input.parentToolUseId,
      runId: run.runId,
      rootRunId: run.rootRunId,
      traceId: run.traceId,
      displayName: run.displayName,
      state: run.state,
      model: run.model,
      background: run.background,
      access: run.access,
      writeScopes: run.writeScopes,
    };
    if (input.runInBackground) {
      return `Sub-agent ${run.displayName} started in background (runId: ${run.runId}).`;
    }
    for await (const event of handle.events) yield event;
    const result = await handle.completion;
    yield {
      type: 'subagent_result',
      agentId: run.agentId,
      result: result.summary,
      isError: result.status !== 'completed' && result.status !== 'incomplete',
      runId: run.runId,
      rootRunId: run.rootRunId,
      traceId: run.traceId,
      displayName: run.displayName,
      state: result.status,
      errorCode: result.errorCode,
    };
    return result.summary;
  }

  private policyTools(): RuntimeTool[] {
    const available = this.tools.filter(
      (tool) => tool.isAvailable?.({ agentId: this.agentId }) !== false,
    );
    return this.transientAllowedTools === undefined
      ? available
      : available.filter((tool) =>
          this.transientAllowedTools!.some((allowed) =>
            executionPolicyToolNameMatches(allowed, tool.name),
          ),
        );
  }

  private visibleTools(): RuntimeTool[] {
    const recoveryToolName = this.currentToolInputRecovery()?.toolName;
    const policyVisible = this.policyTools();
    if (recoveryToolName) return policyVisible.filter((tool) => tool.name === recoveryToolName);
    // Explicit task/child tool selections already bound the schema and must remain usable.
    if (this.agentId || this.transientAllowedTools !== undefined) return policyVisible;
    return policyVisible.filter(
      (tool) => !tool.deferLoading || this.activatedToolNames.has(tool.name),
    );
  }

  private withToolSearch(tools: RuntimeTool[]): RuntimeTool[] {
    const wrapped = tools.map((tool) => this.wrapResourceReadTool(tool));
    if (!wrapped.some((tool) => tool.deferLoading) || this.agentId) return wrapped;
    return [
      ...wrapped.filter((tool) => tool.name !== 'ToolSearch'),
      createToolSearchTool({
        tools: () => this.policyTools(),
        isActive: (tool) =>
          !tool.deferLoading ||
          this.activatedToolNames.has(tool.name) ||
          this.transientAllowedTools !== undefined,
        activate: (names) => names.forEach((name) => this.activatedToolNames.add(name)),
        maxActivatedTools: 8,
      }),
    ];
  }

  private applyPreloadedSkill(skill: LoadedSkill): void {
    if (!hasSkillInstructions(this.messages, skill))
      this.messages.push({
        id: createMessageId('skill'),
        createdAt: Date.now(),
        role: 'user',
        content: skill.content,
        metadata: { ...skillInstructionMetadata(skill), preloaded: true },
      });
    this.container.appState.set((prev) => ({
      ...prev,
      ...(skill.allowedTools?.length
        ? { skillAllowedTools: unique([...(prev.skillAllowedTools ?? []), ...skill.allowedTools]) }
        : {}),
      ...(skill.tools?.length
        ? {
            activeSkillTools: uniqueSkillTools([...(prev.activeSkillTools ?? []), ...skill.tools]),
          }
        : {}),
      ...(skill.effort !== undefined ? { skillEffort: skill.effort } : {}),
    }));
    if (skill.model) this.container.model = skill.model;
    this.container.metadata = {
      ...(this.container.metadata ?? {}),
      ...(skill.model ? { model: skill.model } : {}),
      ...(skill.effort !== undefined ? { effort: skill.effort } : {}),
    };
    this.refreshToolPool();
  }

  private wrapResourceReadTool(tool: RuntimeTool): RuntimeTool {
    if (!['ReadMcpResource', 'ReadSkillResource'].includes(tool.name)) return tool;
    const { executionMetrics, resourceReadKeys, executionPolicy } = this;
    return {
      ...tool,
      async *execute(input, context) {
        const key = resourceReadKey(tool.name, input);
        executionMetrics.resourceReads += 1;
        executionMetrics.phase = 'loading_context';
        if (resourceReadKeys.has(key)) {
          executionMetrics.duplicateResourceReads += 1;
        } else {
          const limit = executionPolicy?.resourceReadLimit;
          if (limit !== undefined && resourceReadKeys.size >= limit) {
            return {
              content: `Resource read budget exhausted (${limit} distinct resources). Use the supplied context and write the target file now.`,
              isError: true,
              errorCode: 'AGENT_RESOURCE_READ_LIMIT',
            };
          }
          resourceReadKeys.add(key);
          executionMetrics.uniqueResourceReads = resourceReadKeys.size;
        }
        return yield* tool.execute(input, context);
      },
    };
  }

  private recordPlannedToolCalls(toolCalls: RuntimeToolCall[]): void {
    for (const call of toolCalls) {
      const tool = this.tools.find((candidate) => candidate.name === call.name);
      const repairing =
        this.executionMetrics.validateCalls > 0 || this.executionMetrics.diffCalls > 0;
      const pageSubmit = call.name.endsWith('locode_page__submit');
      if (call.name === 'Write' || pageSubmit) this.executionMetrics.writeCalls += 1;
      if (pageSubmit) this.executionMetrics.submitAttempts += 1;
      if (call.name === 'Edit') this.executionMetrics.editCalls += 1;
      if (isLocodePageValidateTool(call.name)) this.executionMetrics.validateCalls += 1;
      if (isLocodePageDiffTool(call.name)) this.executionMetrics.diffCalls += 1;
      if (tool?.effects?.workspace === 'write') {
        if (this.executionMetrics.firstWriteAfterMs === undefined) {
          this.executionMetrics.firstWriteAfterMs = Math.max(0, Date.now() - this.runStartedAt);
        }
        this.executionMetrics.phase = repairing ? 'repairing' : 'writing';
      } else if (isLocodePageValidateTool(call.name)) {
        this.executionMetrics.phase = 'validating';
      } else if (isLocodePageDiffTool(call.name)) {
        this.executionMetrics.phase = 'diffing';
      } else if (this.executionMetrics.phase === 'loading_context') {
        this.executionMetrics.phase = 'generating';
      }
    }
  }

  private recordToolInputRejection(
    error: ToolInputAdmissionError,
    input?: unknown,
  ): Record<string, unknown> {
    if (isLocodePageSubmitTool(error.toolName)) {
      this.executionMetrics.phase = 'repairing';
      this.executionMetrics.submitAttempts += 1;
      this.executionMetrics.submitRejected += 1;
      this.executionMetrics.schemaIssueCount += error.issueCount;
    }
    const tool = this.tools.find((candidate) => candidate.name === error.toolName);
    return sanitizedToolInputDiagnostic(error, input, tool?.inputSchema);
  }

  private markProgress(milestone: string): void {
    if (this.progressMilestones.has(milestone)) return;
    this.progressMilestones.add(milestone);
    this.progressVersion += 1;
  }

  private evaluateNoProgress(turnNumber: number): 'none' | 'remind' | 'stop' {
    if (this.executionPolicy?.requirePageWorkflowMilestones) return 'none';
    const reminder = this.executionPolicy?.noProgressReminderTurns;
    const stop = this.executionPolicy?.noProgressStopTurns;
    if (!reminder && !stop) return 'none';
    if (turnNumber === 1) {
      this.observedProgressVersion = this.progressVersion;
      return 'none';
    }
    if (this.progressVersion !== this.observedProgressVersion) {
      this.observedProgressVersion = this.progressVersion;
      this.noProgressTurns = 0;
      this.noProgressReminderSent = false;
      return 'none';
    }
    this.noProgressTurns += 1;
    if (stop !== undefined && this.noProgressTurns >= stop) return 'stop';
    if (
      reminder !== undefined &&
      this.noProgressTurns >= reminder &&
      !this.noProgressReminderSent
    ) {
      this.noProgressReminderSent = true;
      return 'remind';
    }
    return 'none';
  }

  private async *executeToolCallBatches(
    toolCalls: RuntimeToolCall[],
    pendingNewMessages: RuntimeMessage[],
    endAfterPlanApproval: boolean,
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult | undefined> {
    for (const batch of partitionDelegationToolCalls(toolCalls, this.visibleTools())) {
      const guard = this.sendBudget?.unchangedTools;
      const before = guard && (await this.observeToolContext(batch, pendingNewMessages));
      let disrupted = false;
      let executed: ExecutedToolCall[];
      if (!guard) executed = yield* this.executeToolCallBatch(batch, pendingNewMessages);
      else {
        const iterator = this.executeToolCallBatch(batch, pendingNewMessages);
        let finished = false;
        try {
          while (true) {
            const next = await iterator.next();
            if (next.done) {
              executed = next.value;
              finished = true;
              break;
            }
            if (
              next.value.type === 'permission_request' ||
              next.value.type === 'permission_resolved' ||
              next.value.type.startsWith('subagent_')
            )
              disrupted = true;
            yield next.value;
          }
        } finally {
          if (!finished) await iterator.return([]);
        }
      }
      await this.recordToolResults(executed, pendingNewMessages);
      const planApproval =
        endAfterPlanApproval &&
        executed.find(
          ({ toolCall, result }) => toolCall.name === 'ExitPlanMode' && toolResultSucceeded(result),
        );
      if (planApproval) {
        const skipped = toolCalls
          .slice(toolCalls.indexOf(planApproval.toolCall) + 1)
          .map((toolCall) => ({
            toolCall,
            result: toolError('Not executed: the planning turn ended after plan approval.'),
          }));
        for (const { toolCall, result } of skipped) {
          yield {
            type: 'tool_result',
            toolUseId: toolCall.id,
            toolName: toolCall.name,
            result: result.content,
            isError: true,
            rootRunId: this.activeTrace?.rootRunId,
          };
        }
        if (skipped.length) await this.recordToolResults(skipped, pendingNewMessages);
        return planApproval.result;
      }
      if (guard) {
        if (executed.length === 1) {
          const entry = executed[0]!;
          guard.observe({
            ...entry,
            before,
            after: await this.observeToolContext(batch, pendingNewMessages),
            disrupted,
          });
        } else guard.reset();
      }
    }
  }

  private async observeToolContext(
    calls: readonly RuntimeToolCall[],
    pendingNewMessages: readonly RuntimeMessage[],
  ): Promise<ToolResultObservation | undefined> {
    if (this.agentId || calls.length !== 1) return undefined;
    const call = calls[0]!;
    if (call.name !== 'Skill' && call.name !== 'Read') return undefined;
    const tool = this.visibleTools().find((candidate) => candidate.name === call.name);
    if (
      !tool ||
      tool.taskEffect ||
      tool.effects?.workspace === 'write' ||
      tool.effects?.external === 'write'
    )
      return undefined;
    const subagents = this.container.subagentCoordinator.list();
    if (subagents.some((run) => !isTerminalSubagentState(run.state))) return undefined;
    let filePath: string | undefined;
    if (call.name === 'Read') {
      // Availability providers can swallow refresh failures; no equality proof in that case.
      if (
        this.container.adapters.skills ||
        this.container.adapters.mcp?.listSkills ||
        this.container.adapters.mcp?.loadSkill ||
        !tool.effects ||
        (tool.effects.workspace !== 'read' && tool.effects.external !== 'read')
      )
        return undefined;
      const path = (call.input as { file_path?: unknown })?.file_path;
      if (typeof path !== 'string') return undefined;
      try {
        filePath = await this.container.adapters.workspace.resolvePath(
          path,
          this.container.currentDirectory,
        );
      } catch {
        return undefined;
      }
    }
    const appState = this.container.appState.get();
    const context = toolObservationKey({
      sessionId: this.container.sessionId,
      currentDirectory: this.container.currentDirectory,
      model: this.container.model,
      metadataModel: this.container.metadata?.model,
      metadataEffort: this.container.metadata?.effort,
      appState,
      skills: this.container.skills,
      subagents: subagents.map((run) => [run.runId, run.state]),
      transientAllowedTools: this.transientAllowedTools,
      activatedToolNames: [...this.activatedToolNames],
      recovery: this.toolInputRecovery,
      userMessages: [...this.messages, ...pendingNewMessages]
        .filter((message) => message.role === 'user')
        .map((message) => ({
          id: message.id,
          content: message.content,
          contentBlocks: message.contentBlocks,
          metadata: message.metadata,
        })),
      toolSchemas: this.tools.map((item) => ({
        name: item.name,
        description: item.description,
        inputSchema: item.inputSchema,
        deferLoading: item.deferLoading,
        taskEffect: item.taskEffect,
        workspaceEffect: item.effects?.workspace,
        externalEffect: item.effects?.external,
      })),
      visibleNames: this.visibleTools().map((item) => item.name),
    });
    if (context === undefined) return undefined;
    return {
      context,
      tools: this.tools.slice(),
      toolCallbacks: this.tools.flatMap((item) => [
        item.execute,
        item.taskTargets,
        item.taskVerification,
        item.effects?.observationOnly,
        item.effects?.workspaceWriteTargets,
      ]),
      filePath,
      read: filePath
        ? ({ ...this.container.fileState.get(filePath) } as ToolResultObservation['read'])
        : undefined,
    };
  }

  private async *executeToolCallBatch(
    toolCalls: RuntimeToolCall[],
    pendingNewMessages: readonly RuntimeMessage[],
  ): AsyncGenerator<AgentStreamEvent, ExecutedToolCall[]> {
    if (toolCalls.length === 1) {
      const toolCall = toolCalls[0]!;
      const result = yield* this.executeSingleToolCall(toolCall, pendingNewMessages);
      return [{ toolCall, result }];
    }
    return yield* this.executeParallelToolCalls(toolCalls);
  }

  private executeSingleToolCall(
    toolCall: RuntimeToolCall,
    pendingNewMessages: readonly RuntimeMessage[] = [],
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
    return executeToolCall({
      toolCall,
      loopGuard: this.toolLoopGuard,
      tools: this.visibleTools(),
      verificationTools: this.policyTools(),
      container: this.container,
      agentId: this.agentId,
      runSubagent: (subagentInput) => this.runSubagent(subagentInput),
      trace: this.activeTrace,
      writerScopes: this.writerScopes,
      // Include queued instructions without interleaving user messages in a tool-call group.
      hasSkillInstructions: (skill, args) =>
        hasSkillInstructions(this.messages, skill, args, pendingNewMessages),
      finalizeResult: async (result) => {
        if (this.agentId || toolCall.name !== 'TodoWrite' || !toolResultSucceeded(result))
          return result;
        if (!updateBatchTargets(this.batchTargets, toolCall.input, result.data)) return result;
        const updates = (toolCall.input as { updates?: Array<{ path: string; status?: string }> })
          ?.updates;
        const paths = updates
          ?.filter((update) => update.status === 'verify')
          .map((update) => update.path);
        if (!this.batchTargets.size) return result;
        // Save intent first so an interrupted readback cannot silently lose the request.
        await persistBatch(
          this.container.adapters.storage,
          this.container.sessionId,
          this.container.appState.get().batchProgress,
        );
        if (paths?.length) await this.verifyBatchProgress(false, false, paths);
        const batch = this.container.appState.get().batchProgress;
        if (!batch) return result;
        const current = selectBatchTargets(batch, this.batchTargets);
        if (!current) return result;
        const summary = batchSummary(current, paths, batch);
        return {
          ...result,
          content: summary,
          data: {
            ...(result.data && typeof result.data === 'object' ? result.data : {}),
            batchProgress: JSON.parse(summary),
          },
        };
      },
    });
  }

  private async *executeParallelToolCalls(
    toolCalls: RuntimeToolCall[],
  ): AsyncGenerator<AgentStreamEvent, ExecutedToolCall[]> {
    const runners: ActiveToolCallRunner[] = toolCalls.map((toolCall, index) => {
      const iterator = this.executeSingleToolCall(toolCall);
      return {
        index,
        toolCall,
        iterator,
        next: iterator.next(),
      };
    });
    const results: Array<ToolExecutionResult | undefined> = new Array(toolCalls.length);

    try {
      while (runners.length > 0) {
        const { runner, step } = await Promise.race(
          runners.map((runner) => runner.next.then((step) => ({ runner, step }))),
        );
        if (step.done) {
          results[runner.index] = step.value;
          runners.splice(runners.indexOf(runner), 1);
          continue;
        }
        runner.next = runner.iterator.next();
        yield step.value;
      }
    } finally {
      // return() queues behind a pending next(); do not report unknown host I/O as canceled.
      const closed = await Promise.allSettled(
        runners.map((runner) => runner.iterator.return(undefined as never)),
      );
      const failed = closed.find((result) => result.status === 'rejected');
      // eslint-disable-next-line no-unsafe-finally -- A failed host-I/O close must remain visible.
      if (failed?.status === 'rejected') throw failed.reason;
    }

    return toolCalls.map((toolCall, index) => ({
      toolCall,
      result: results[index]!,
    }));
  }

  private async recordToolResults(
    executed: ExecutedToolCall[],
    pendingNewMessages: RuntimeMessage[],
  ): Promise<void> {
    for (const { toolCall, result } of executed) {
      if (
        result.errorCode === TOOL_INPUT_SCHEMA_INVALID_CODE &&
        isToolInputAdmissionError(result.data)
      )
        this.recordToolInputRejection(result.data, toolCall.input);
      this.messages.push({
        id: createMessageId('tool'),
        createdAt: Date.now(),
        role: 'tool',
        content: result.content,
        toolCallId: toolCall.id,
        name: toolCall.name,
        metadata: toolResultMetadata(result),
      });
      this.applyContextPatch(result.contextPatch);
      if (result.contextPatch?.activeSkillTools?.length) {
        this.refreshToolPool();
      }
      if (result.contextPatch?.refreshSkills) {
        try {
          await this.refreshSkills();
        } catch (error) {
          emitAgentTrace(this.container.adapters.trace, {
            source: 'core.runtime',
            level: 'warn',
            category: 'context',
            name: 'skill.refresh.degraded',
            context:
              this.activeTrace ??
              createAgentTraceContext({
                sessionId: this.container.sessionId,
                agentId: this.agentId,
              }),
            error: toAgentTraceError(error),
            data: { trigger: 'tool_context_patch' },
          });
        }
      }
      if (result.newMessages?.length) {
        pendingNewMessages.push(
          ...cloneRuntimeMessages(result.newMessages).map((message) => ({
            ...message,
            createdAt: message.createdAt ?? Date.now(),
          })),
        );
      }
      this.recordSuccessfulToolResult(toolCall.name, result);
      if (!this.agentId) {
        const tool = this.tools.find((candidate) => candidate.name === toolCall.name);
        if (tool?.taskEffect && toolResultSucceeded(result)) {
          const paths = tool.taskTargets?.(toolCall.input, result);
          // Never freeze unrelated targets when the prepare call cannot identify its scope.
          if (paths?.length || (!tool.taskTargets && tool.taskEffect === 'save')) {
            // Persist intent before readback; ordinary reads have no ledger mutation to save.
            await persistBatch(
              this.container.adapters.storage,
              this.container.sessionId,
              this.container.appState.get().batchProgress,
            );
            await this.verifyBatchProgress(false, tool.taskEffect === 'prepare', paths, true);
          }
        }
      }
    }
    await this.persistTranscript();
  }

  private recordSuccessfulToolResult(toolName: string, result: ToolExecutionResult): void {
    if (!toolResultSucceeded(result)) {
      if (isLocodePageSubmitTool(toolName)) this.executionMetrics.phase = 'repairing';
      return;
    }
    const data = result.data && typeof result.data === 'object' ? result.data : undefined;
    if (toolName.endsWith('locode_page__context')) {
      this.executionMetrics.contextLoads += 1;
      const count = data && 'contextResourceCount' in data ? data.contextResourceCount : undefined;
      if (typeof count === 'number') this.executionMetrics.contextPackResources = count;
      this.executionMetrics.phase = 'generating';
      this.markProgress('context-loaded');
    } else if (isLocodePageSubmitTool(toolName)) {
      this.executionMetrics.submitSucceeded += 1;
      this.executionMetrics.phase = 'submitted';
      this.markProgress(`page-submitted:${this.executionMetrics.submitSucceeded}`);
    } else if (isLocodePageValidateTool(toolName)) {
      this.executionMetrics.validateSucceeded += 1;
      this.executionMetrics.phase = 'validating';
      this.markProgress(`validate-succeeded:${this.executionMetrics.validateSucceeded}`);
    } else if (isLocodePageDiffTool(toolName)) {
      this.executionMetrics.diffSucceeded += 1;
      this.executionMetrics.phase = 'diffing';
      this.markProgress(`diff-succeeded:${this.executionMetrics.diffSucceeded}`);
    }
  }

  private needsRequiredToolChoiceRetry(assistant: TurnResult): boolean {
    return assistant.toolCalls.length === 0 && isToolStopReason(assistant.stopReason);
  }

  private async startToolInputRecovery(
    error: ToolInputAdmissionError,
  ): Promise<DirectedToolInputRecovery | undefined> {
    if (this.currentToolInputRecovery()) return undefined;
    const target = resolveToolInputRecoveryTarget(error, this.policyTools());
    if (!target) return undefined;
    this.activatedToolNames.add(target.name);
    const recovery: DirectedToolInputRecovery = {
      groupId: `tool_recovery_${randomUUID()}`,
      toolName: target.name,
      attempt: 1,
      primaryErrorCode: error.primaryErrorCode ?? error.code,
    };
    this.toolInputRecovery = recovery;
    this.messages.push({
      id: createMessageId('user'),
      createdAt: Date.now(),
      role: 'user',
      content: toolInputRecoveryMessage(error, recovery.attempt, MAX_TOOL_INPUT_RECOVERY_LIMIT),
      metadata: {
        runtime: 'tool_input_recovery',
        errorCode: error.code,
        primaryErrorCode: recovery.primaryErrorCode,
        recoveryGroupId: recovery.groupId,
        toolName: error.toolName,
        attempt: recovery.attempt,
        issues: error.issues.slice(0, 4),
        issueCount: error.issueCount,
        issuesTruncated: error.issuesTruncated,
      },
    });
    await this.persistTranscript();
    return recovery;
  }

  private completeToolInputRecovery(
    recovery: DirectedToolInputRecovery,
    trace: AgentTraceContext,
  ): void {
    if (this.currentToolInputRecovery()?.groupId !== recovery.groupId) return;
    this.clearToolInputRecovery();
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: 'info',
      category: 'tool',
      name: 'tool.input.recovery_completed',
      context: trace,
      data: {
        toolName: recovery.toolName,
        primaryErrorCode: recovery.primaryErrorCode,
        recoveryGroupId: recovery.groupId,
        attempt: recovery.attempt,
      },
    });
  }

  private currentToolInputRecovery(): DirectedToolInputRecovery | undefined {
    return this.toolInputRecovery;
  }

  private clearToolInputRecovery(): void {
    this.toolInputRecovery = undefined;
  }

  private findAgent(name: string): AgentDefinition | undefined {
    return this.container.agents.find((agent) => agent.name === name);
  }

  private async verifyBatchProgress(
    finalSweep = true,
    captureExpected = false,
    requestedPaths?: string[],
    pathsFromWorkspaceRoot = false,
  ): Promise<void> {
    const batch = this.container.appState.get().batchProgress;
    if (!batch || this.agentId || (!this.batchTargets.size && !requestedPaths?.length)) return;
    await verifyBatchTargets(
      batch,
      this.policyTools(),
      {
        workspace: this.container.adapters.workspace,
        currentDirectory: this.container.currentDirectory,
        abortSignal: this.container.abortController.signal,
        sessionId: this.container.sessionId,
      },
      {
        finalSweep,
        captureExpected,
        requestedPaths,
        pathsFromWorkspaceRoot,
        ...(requestedPaths?.length
          ? { preserveUnselected: true }
          : { activePaths: this.batchTargets }),
      },
    );
    await persistBatch(this.container.adapters.storage, this.container.sessionId, batch);
  }

  private async persistTranscript(): Promise<void> {
    if (!this.agentId) {
      await persistBatch(
        this.container.adapters.storage,
        this.container.sessionId,
        this.container.appState.get().batchProgress,
      );
    }
    const checkpointTrace = this.activeTrace
      ? createAgentTraceContext({
          ...this.activeTrace,
          spanId: `span_${randomUUID()}`,
          parentSpanId: this.activeTrace.spanId,
        })
      : undefined;
    if (checkpointTrace) {
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'debug',
        category: 'checkpoint',
        name: 'session.checkpoint.started',
        context: checkpointTrace,
        data: { messageCount: this.messages.length, sidechain: Boolean(this.agentId) },
      });
    }
    try {
      if (this.agentId && this.container.adapters.storage) {
        const delta = this.messages.slice(this.persistedSidechainMessages);
        if (delta.length > 0) {
          await this.container.adapters.storage.appendSidechainTranscript(
            this.agentId,
            cloneRuntimeMessages(delta),
            typeof this.container.metadata?.parentAgentId === 'string'
              ? this.container.metadata.parentAgentId
              : null,
            typeof this.container.metadata?.parentSessionId === 'string'
              ? this.container.metadata.parentSessionId
              : this.container.sessionId,
          );
          this.persistedSidechainMessages = this.messages.length;
        }
      } else {
        await persistRuntimeTranscript({
          container: this.container,
          messages: this.messages,
        });
      }
      if (checkpointTrace) {
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'debug',
          category: 'checkpoint',
          name: 'session.checkpoint.persisted',
          context: checkpointTrace,
          data: { messageCount: this.messages.length, sidechain: Boolean(this.agentId) },
        });
      }
    } catch (error) {
      if (checkpointTrace) {
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'error',
          category: 'checkpoint',
          name: 'session.checkpoint.failed',
          context: checkpointTrace,
          data: { messageCount: this.messages.length, sidechain: Boolean(this.agentId) },
          error: toAgentTraceError(error),
        });
      }
      throw error;
    }
  }

  private async compactMessages(
    options: CompactSessionOptions,
    measurement?: CompactMeasurement,
  ): Promise<AgentStreamEvent> {
    if (!measurement) {
      const tools = this.visibleTools();
      const system = buildSystemPrompt({
        cwd: this.container.currentDirectory,
        tools,
        agents: this.container.agents,
        skills: this.container.skills,
        agentPrompt: this.agentPrompt,
        memory: await this.container.memoryLoader?.loadSystemPromptBlock(),
        appState: this.container.appState.get(),
        batchTargets: this.batchTargets,
        planMode: this.container.planMode,
        subagents: this.container.subagents,
      });
      measurement = {
        measureInputTokens: async (messages) =>
          (
            await analyzeContextUsage({
              adapter: this.container.adapters.model,
              context: this.container.context,
              request: {
                sessionId: this.container.sessionId,
                model: this.container.model,
                system,
                messages: projectResourceMessages(
                  projectModelRecoveryMessages(messages, this.currentToolInputRecovery()?.groupId),
                ),
                tools: tools.map(({ name, description, inputSchema }) => ({
                  name,
                  description,
                  inputSchema,
                })),
                agentId: this.agentId,
              },
            })
          ).inputTokensEstimate,
      };
    }
    return compactRuntimeMessages({
      container: this.container,
      messages: this.messages,
      options,
      activeToolInputRecoveryGroupId: this.currentToolInputRecovery()?.groupId,
      protectedMessageIds: this.agentId
        ? undefined
        : await this.userInputQueue.protectedMessageIds(),
      trace: this.activeTrace,
      measurement,
    });
  }

  private applyContextPatch(patch: ToolContextPatch | undefined): void {
    if (!patch) return;
    if (patch.model) {
      this.container.model = patch.model;
      this.container.metadata = {
        ...(this.container.metadata ?? {}),
        model: patch.model,
      };
    }
    if (patch.effort !== undefined) {
      this.container.appState.set((prev) => ({
        ...prev,
        skillEffort: patch.effort,
      }));
      this.container.metadata = {
        ...(this.container.metadata ?? {}),
        effort: patch.effort,
      };
    }
    if (patch.allowedTools?.length) {
      this.container.appState.set((prev) => ({
        ...prev,
        skillAllowedTools: unique([...(prev.skillAllowedTools ?? []), ...patch.allowedTools!]),
      }));
    }
    if (patch.activeSkillTools?.length) {
      this.container.appState.set((prev) => ({
        ...prev,
        activeSkillTools: uniqueSkillTools([
          ...(prev.activeSkillTools ?? []),
          ...patch.activeSkillTools!,
        ]),
      }));
    }
  }

  private refreshToolPool(): void {
    const tools = this.container.createToolsForSession(createToolRegistryContext(this.container));
    const filtered = this.toolFilter ? tools.filter(this.toolFilter) : tools;
    this.tools = this.withToolSearch(filtered);
  }

  async refreshSkills(): Promise<void> {
    this.container.skills = await listRuntimeSkills({
      skills: this.container.adapters.skills,
      mcp: this.container.adapters.mcp,
      cwd: this.container.currentDirectory,
      workspace: this.container.adapters.workspace,
    });
  }
}

function partialAssistantResult(error: unknown):
  | {
      messageId: string;
      text: string;
      status: 'incomplete' | 'error' | 'aborted';
      modelRequestId?: string;
      spanId?: string;
      parentSpanId?: string;
    }
  | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const details = (error as { details?: unknown }).details;
  if (!details || typeof details !== 'object') return undefined;
  const partial = (details as { partialAssistant?: unknown }).partialAssistant;
  if (!partial || typeof partial !== 'object') return undefined;
  const value = partial as Record<string, unknown>;
  if (typeof value.messageId !== 'string' || typeof value.text !== 'string') return undefined;
  const status =
    value.status === 'incomplete' || value.status === 'aborted' || value.status === 'error'
      ? value.status
      : isStructuredModelError(error) &&
          (error.code === MODEL_STREAM_INCOMPLETE_CODE ||
            error.code === MODEL_PROVIDER_INCOMPLETE_CODE)
        ? 'incomplete'
        : 'error';
  return {
    messageId: value.messageId,
    text: value.text,
    status,
    ...(typeof value.modelRequestId === 'string' ? { modelRequestId: value.modelRequestId } : {}),
    ...(typeof value.spanId === 'string' ? { spanId: value.spanId } : {}),
    ...(typeof value.parentSpanId === 'string' ? { parentSpanId: value.parentSpanId } : {}),
  };
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function uniqueSkillTools(items: SkillToolDefinition[]): SkillToolDefinition[] {
  const seen = new Set<string>();
  const out: SkillToolDefinition[] = [];
  for (const item of items) {
    const name = skillToolRuntimeName(item.skillName, item.name);
    if (seen.has(name)) continue;
    seen.add(name);
    out.push(item);
  }
  return out;
}

function executionPolicyToolNameMatches(pattern: string, toolName: string): boolean {
  const normalize = (value: string) =>
    value
      .trim()
      .split(/[(:\s]/, 1)[0]
      ?.toLowerCase() ?? '';
  const normalizedPattern = normalize(pattern);
  const normalizedName = normalize(toolName);
  return (
    normalizedPattern === '*' ||
    normalizedPattern === normalizedName ||
    normalizedPattern === `${normalizedName}:*`
  );
}

function toolAllowedForAccess(tool: RuntimeTool, access: 'read' | 'write'): boolean {
  if (!tool.effects) return false;
  if (access === 'write') return true;
  return tool.effects.workspace !== 'write' && tool.effects.external !== 'write';
}

function assertSubagentRoleAccess(definition: AgentDefinition, access: 'read' | 'write'): void {
  if (!definition.access || definition.access === access) return;
  const guidance =
    access === 'write'
      ? 'Use the implement role with access="write" and explicit write_scopes.'
      : 'The implement role must use access="write" and explicit write_scopes.';
  throw new SubagentError(
    'AGENT_ROLE_ACCESS_MISMATCH',
    `Sub-agent type "${definition.name}" requires access="${definition.access}". ${guidance}`,
  );
}

function summarizeChangedFiles(files: string[]): string {
  if (files.length === 0) return '';
  const visible = files.slice(0, 3).join(', ');
  const remaining = files.length - Math.min(files.length, 3);
  return `Changed ${files.length} file(s): ${visible}${remaining > 0 ? ` (+${remaining} more)` : ''}.`;
}

function formatElapsedDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}分${seconds}秒` : `${seconds}秒`;
}

function toolInputRecoveryExhausted(
  error: ToolInputAdmissionError,
  recovery: DirectedToolInputRecovery,
): ToolInputAdmissionError {
  const message = isLocodePageSubmitTool(recovery.toolName)
    ? `Submit parameters still do not match the tool contract after ${MAX_TOOL_INPUT_RECOVERY_LIMIT} directed retry: ${error.issues.join('; ')}. No tool was executed.`
    : `Tool input recovery for "${recovery.toolName}" failed after ${MAX_TOOL_INPUT_RECOVERY_LIMIT} directed retry: ${error.issues.join('; ')}. No tool was executed.`;
  return new ToolInputAdmissionError({
    code: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
    toolName: recovery.toolName,
    issues: error.issues,
    issueCount: error.issueCount,
    retryable: false,
    primaryErrorCode: recovery.primaryErrorCode,
    recoveryGroupId: recovery.groupId,
    message,
  });
}

function isLocodePageSubmitTool(name: string): boolean {
  return name.endsWith('locode_page__submit');
}

function isLocodePageValidateTool(name: string): boolean {
  return name.endsWith('artifact__validate') || name.endsWith('locode_page__validate');
}

function isLocodePageDiffTool(name: string): boolean {
  return name.endsWith('artifact__diff') || name.endsWith('locode_page__diff');
}

function sanitizedToolInputDiagnostic(
  error: ToolInputAdmissionError,
  input: unknown,
  schema: unknown,
): Record<string, unknown> {
  const serialized = safeDiagnosticJson(input);
  const inputUnavailable = input === undefined || serialized === undefined;
  const inputRecord =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : undefined;
  return {
    schemaIssues: error.issues.slice(0, 4),
    issueCount: error.issueCount,
    issuesTruncated: error.issuesTruncated,
    inputKeys: inputRecord ? Object.keys(inputRecord).sort().slice(0, 12) : [],
    pageValueType: valueType(inputRecord?.page),
    inputUnavailable,
    ...(!inputUnavailable && serialized !== undefined
      ? {
          inputChars: serialized.length,
          inputBytes: new TextEncoder().encode(serialized).length,
          inputHash: toolCallDiagnosticHash(serialized),
        }
      : {}),
    schemaVersion: toolCallDiagnosticHash(safeDiagnosticJson(schema) ?? '[schema-unavailable]'),
  };
}

function safeDiagnosticJson(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

function valueType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function toolResultSucceeded(result: ToolExecutionResult): boolean {
  if (result.isError) return false;
  if (result.data && typeof result.data === 'object' && 'ok' in result.data) {
    return (result.data as { ok?: unknown }).ok !== false;
  }
  return true;
}

function normalizeToolInputAdmissionError(error: unknown): ToolInputAdmissionError | undefined {
  if (isToolInputAdmissionError(error)) return error;
  if (
    !isStructuredModelError(error) ||
    ![MODEL_MALFORMED_TOOL_CALL_CODE, MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE].includes(error.code)
  ) {
    return undefined;
  }
  const toolName = typeof error.details?.toolName === 'string' ? error.details.toolName.trim() : '';
  if (
    !toolName ||
    ['unknown', 'unknown tool', '<unknown>', '<missing>'].includes(toolName.toLowerCase())
  ) {
    return new ToolInputAdmissionError({
      code: MODEL_TOOL_IDENTITY_MISSING_CODE,
      toolName: '<missing>',
      issues: ['model output did not include a stable tool identity'],
      retryable: false,
      primaryErrorCode: MODEL_TOOL_IDENTITY_MISSING_CODE,
      message: '模型工具调用缺少可验证的工具名称；未执行任何工具，也未尝试猜测或恢复。',
    });
  }
  const primaryErrorCode =
    typeof error.details?.primaryErrorCode === 'string'
      ? error.details.primaryErrorCode
      : error.code;
  const assemblyConflict = error.code === MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE;
  return new ToolInputAdmissionError({
    code: assemblyConflict
      ? MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE
      : MODEL_MALFORMED_TOOL_CALL_CODE,
    toolName,
    issues: [
      assemblyConflict
        ? 'streamed tool-call fragments had conflicting identity or argument snapshots'
        : 'the streamed tool arguments were not valid JSON',
    ],
    retryable: error.retryable,
    primaryErrorCode,
    diagnosticDetails: sanitizeTraceErrorDetails(error.details),
    message: assemblyConflict
      ? `Model tool-call stream assembly conflict for "${toolName}". No tool was executed.`
      : `Model produced malformed JSON arguments for "${toolName}". No tool was executed.`,
  });
}

function controllerFollowing(signal: AbortSignal): AbortController {
  const controller = new AbortController();
  if (signal.aborted) controller.abort(signal.reason);
  else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  return controller;
}

function numericUsage(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const source = value as Record<string, unknown>;
  const result: Record<string, number> = {};
  for (const [key, candidate] of Object.entries(source)) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) result[key] = candidate;
  }
  const inputTokens = firstNumericUsageValue(
    source.inputTokens,
    source.input_tokens,
    source.prompt_tokens,
  );
  const outputTokens = firstNumericUsageValue(
    source.outputTokens,
    source.output_tokens,
    source.completion_tokens,
  );
  const inputCacheTokens = firstNumericUsageValue(
    source.inputCacheTokens,
    source.input_cache_tokens,
    source.cache_read_input_tokens,
  );
  if (inputTokens !== undefined) result.inputTokens = inputTokens;
  if (inputCacheTokens !== undefined) result.inputCacheTokens = inputCacheTokens;
  if (outputTokens !== undefined) result.outputTokens = outputTokens;
  if (result.totalTokens === undefined) {
    const totalTokens =
      firstNumericUsageValue(source.total_tokens) ??
      (inputTokens !== undefined || outputTokens !== undefined
        ? (inputTokens ?? 0) + (outputTokens ?? 0)
        : undefined);
    if (totalTokens !== undefined) result.totalTokens = totalTokens;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function mergeNumericUsage(target: Record<string, number>, value: unknown): void {
  const normalized = numericUsage(value);
  if (!normalized) return;
  for (const [key, candidate] of Object.entries(normalized)) {
    target[key] = (target[key] ?? 0) + candidate;
  }
}

function createSubagentRunMetrics(): SubagentRunMetrics {
  return {
    turns: 0,
    modelRequests: 0,
    modelDurationMs: 0,
    resourceReads: 0,
    uniqueResourceReads: 0,
    duplicateResourceReads: 0,
    contextPackResources: 0,
    contextLoads: 0,
    writeCalls: 0,
    editCalls: 0,
    submitAttempts: 0,
    submitRejected: 0,
    submitSucceeded: 0,
    schemaIssueCount: 0,
    validateCalls: 0,
    validateSucceeded: 0,
    diffCalls: 0,
    diffSucceeded: 0,
    phase: 'loading_context',
  };
}

function missingLocodePageMilestones(metrics: SubagentRunMetrics): string[] {
  const missing: string[] = [];
  if (metrics.submitSucceeded === 0) missing.push('page submit');
  if (metrics.validateSucceeded === 0) missing.push('validate');
  if (metrics.diffSucceeded === 0) missing.push('diff');
  return missing;
}

function resourceReadKey(toolName: string, input: unknown): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return `${toolName}:unknown`;
  }
  const source = input as Record<string, unknown>;
  const uri = typeof source.uri === 'string' ? source.uri.trim() : 'unknown';
  const server = typeof source.server === 'string' ? source.server.trim() : '';
  return `${toolName}:${server}:${uri}`;
}

function firstNumericUsageValue(...values: unknown[]): number | undefined {
  return values.find(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
}

function isSubagentWriteFailureCode(code: string | undefined): boolean {
  return (
    code === 'AGENT_WRITE_CONFLICT' ||
    code === 'AGENT_WRITE_SCOPE_VIOLATION' ||
    code === 'AGENT_WORKSPACE_CAS_UNAVAILABLE'
  );
}

function isAssistantPresentationEvent(event: AgentStreamEvent): boolean {
  return (
    event.type === 'assistant_text_delta' ||
    event.type === 'assistant_message' ||
    event.type === 'thinking_delta'
  );
}

function resolveSubagentModel(
  requested: string | undefined,
  inherited: string | undefined,
  available: string[] | undefined,
  modelSuppliedByTool: boolean,
): { model?: string; fallback: boolean } {
  if (!requested || requested === 'inherit' || requested === inherited) {
    return { model: inherited, fallback: false };
  }
  if (available?.includes(requested)) return { model: requested, fallback: false };
  if (!modelSuppliedByTool && !available) return { model: requested, fallback: false };
  return { model: inherited, fallback: true };
}

class InvalidExecutionPolicyError extends Error {}

function createSendBudget(
  policy: AgentExecutionPolicy | undefined,
  startedAt: number,
): SendBudget | undefined {
  const maxCompletedModelRequests = policy?.maxCompletedModelRequests;
  const maxRunMs = policy?.maxRunMs;
  const maxConsecutiveUnchangedToolResults = policy?.maxConsecutiveUnchangedToolResults;
  if (
    policy?.stopOnOutputTokenLimit !== undefined &&
    typeof policy.stopOnOutputTokenLimit !== 'boolean'
  ) {
    throw new InvalidExecutionPolicyError('stopOnOutputTokenLimit must be a boolean.');
  }
  if (
    maxCompletedModelRequests === undefined &&
    maxRunMs === undefined &&
    maxConsecutiveUnchangedToolResults === undefined
  )
    return undefined;
  for (const [name, value] of [
    ['maxCompletedModelRequests', maxCompletedModelRequests],
    ['maxRunMs', maxRunMs],
    ['maxConsecutiveUnchangedToolResults', maxConsecutiveUnchangedToolResults],
  ] as const) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value <= 0)) {
      throw new InvalidExecutionPolicyError(`${name} must be a positive safe integer.`);
    }
  }
  if (maxRunMs !== undefined && maxRunMs > 2_147_483_647) {
    throw new InvalidExecutionPolicyError('maxRunMs exceeds the supported timer duration.');
  }
  return {
    maxCompletedModelRequests,
    maxConsecutiveUnchangedToolResults,
    unchangedTools:
      maxConsecutiveUnchangedToolResults === undefined ? undefined : new UnchangedToolResultGuard(),
    deadline: maxRunMs === undefined ? undefined : startedAt + maxRunMs,
    completed: 0,
    usage: {},
  };
}
