import type {
  AgentStreamEvent,
  EnqueueUserInput,
  QueuedUserInput,
  RuntimeMessage,
  UserInput,
} from '../protocol/events.js';
import type { PermissionDecision } from '../protocol/permissions.js';
import type { RuntimeTool } from '../tools/types.js';
import { QueryEngine } from '../vendor/claude-code-core/QueryEngine.js';
import type { RuntimeContainer } from './RuntimeContainer.js';
import { enterPlanModeState, exitPlanModeState } from './planMode.js';
import type { CompactSessionOptions } from './types.js';
import type { AgentCapabilities, AgentSessionMode, ClaudeCodeAgentSession } from './types.js';
import { flushAgentTrace } from '../protocol/trace.js';
import type { SubagentRun, SubagentRunListener } from '../protocol/subagents.js';

export class ClaudeCodeSession implements ClaudeCodeAgentSession {
  readonly id: string;
  readonly engineId = 'claude' as const;
  readonly capabilities: AgentCapabilities;
  private readonly container: RuntimeContainer;
  private readonly tools: RuntimeTool[];
  private readonly engine: QueryEngine;
  private readonly includePartialMessages: boolean;
  private disposed = false;
  private sending = false;
  private activeSend?: {
    iterator: AsyncGenerator<AgentStreamEvent, void>;
    completion: Promise<void>;
  };
  private disposePromise?: Promise<void>;

  constructor(input: {
    container: RuntimeContainer;
    tools: RuntimeTool[];
    includePartialMessages: boolean;
    initialMessages?: RuntimeMessage[];
  }) {
    this.id = input.container.sessionId;
    this.capabilities = {
      mcp: Boolean(input.container.adapters.mcp),
      skills: input.container.skills.length > 0,
      forkSkills: true,
      subagents: input.container.subagents?.enabled !== false,
      planMode: input.container.planMode.enabled,
      designMode: input.container.planMode.enabled,
      thinking: true,
      attachments: Boolean(input.container.attachmentStore),
      permissions: true,
      compaction: true,
      lsp: Boolean(input.container.adapters.lsp),
      webFetch: Boolean(input.container.webFetchClient),
    };
    this.container = input.container;
    this.tools = input.tools;
    this.includePartialMessages = input.includePartialMessages;
    this.engine = new QueryEngine({
      container: input.container,
      tools: input.tools,
      messages: input.initialMessages,
    });
  }

  async setMode(mode: AgentSessionMode): Promise<void> {
    this.assertActive();
    if (this.sending) {
      throw new Error('Cannot change mode while send() stream is active.');
    }
    if (mode === 'design') {
      this.container.appState.set(enterPlanModeState);
      return;
    }
    const planExists = (
      await this.container.adapters.workspace
        .stat(this.container.planMode.planFilePath)
        .catch(() => ({ exists: false }))
    ).exists;
    this.container.appState.set((previous) =>
      exitPlanModeState(previous, {
        planFilePath: this.container.planMode.planFilePath,
        planExists,
      }),
    );
  }

  enterPlanMode(): void {
    this.assertActive();
    if (this.sending) {
      throw new Error('Cannot enter plan mode while send() stream is active.');
    }
    this.container.appState.set(enterPlanModeState);
  }

  async updatePlanFilePath(planFilePath: string): Promise<string> {
    this.assertActive();
    if (this.sending) {
      throw new Error('Cannot update plan file path while send() stream is active.');
    }
    const resolvedPath = await this.container.adapters.workspace.resolvePath(
      planFilePath,
      this.container.currentDirectory,
    );
    this.container.planMode.planFilePath = resolvedPath;
    this.container.planMode.plansDirectory = dirnamePath(resolvedPath);
    return resolvedPath;
  }

  send(input: string | UserInput): AsyncIterable<AgentStreamEvent> {
    const iterator = this.sendStream(input, () => iterator);
    const close = () => {
      if (this.activeSend?.iterator === iterator) this.interrupt('Session stream closed.');
    };
    return {
      [Symbol.asyncIterator](): AsyncIterableIterator<AgentStreamEvent> {
        return {
          next: () => iterator.next(),
          return: () => {
            close();
            return iterator.return();
          },
          throw: (error) => {
            close();
            return iterator.throw(error);
          },
          [Symbol.asyncIterator]() {
            return this;
          },
        };
      },
    };
  }

  async enqueueUserInput(input: EnqueueUserInput): Promise<QueuedUserInput> {
    this.assertActive();
    return this.engine.enqueueUserInput(input);
  }

  async listUserInputQueue(): Promise<QueuedUserInput[]> {
    this.assertActive();
    return this.engine.listUserInputQueue();
  }

  private async *sendStream(
    input: string | UserInput,
    iterator: () => AsyncGenerator<AgentStreamEvent, void>,
  ): AsyncGenerator<AgentStreamEvent, void> {
    this.assertActive();
    if (this.sending) {
      throw new Error('Session already has an active send() stream.');
    }
    this.sending = true;
    let resolveCompletion!: () => void;
    const activeSend = {
      iterator: iterator(),
      completion: new Promise<void>((resolve) => {
        resolveCompletion = resolve;
      }),
    };
    this.activeSend = activeSend;
    this.container.abortController = new AbortController();
    try {
      yield {
        type: 'session_init',
        sessionId: this.id,
        engineId: this.engineId,
        model: this.container.model,
        tools: this.tools.map((tool) => tool.name),
        agents:
          this.container.subagents?.enabled === true
            ? this.container.agents.map((agent) => ({
                name: agent.name,
                description: agent.description,
                source: agent.source,
                tools: agent.tools,
                access: agent.access,
                model: agent.roleModel ?? agent.model,
              }))
            : [],
        skills: this.container.skills
          .filter((skill) => !skill.hidden)
          .map((skill) => ({
            name: skill.name,
            description: skill.description,
            source: skill.source,
            userInvocable: skill.userInvocable,
          })),
        permissionMode: this.container.appState.get().permissionMode,
      };

      for await (const event of this.engine.submitMessage(input)) {
        if (
          this.includePartialMessages ||
          event.type === 'assistant_message' ||
          event.type === 'user_input_status' ||
          event.type === 'result'
        ) {
          yield event;
        }
      }
    } finally {
      try {
        await flushAgentTrace(this.container.adapters.trace);
      } finally {
        this.sending = false;
        if (this.activeSend === activeSend) this.activeSend = undefined;
        resolveCompletion();
      }
    }
  }

  async compact(options: CompactSessionOptions = {}): Promise<AgentStreamEvent> {
    this.assertActive();
    if (this.sending) throw new Error('Cannot compact while send() stream is active.');
    return this.engine.compact({ reason: 'manual', ...options });
  }

  interrupt(reason?: string): void {
    if (!this.container.abortController.signal.aborted) {
      this.container.abortController.abort(reason ?? 'interrupted');
    }
    this.container.permissionChannel.rejectAll(new Error(reason ?? 'Session interrupted.'));
    this.container.subagentCoordinator.cancelAll(undefined, reason ?? 'Session interrupted.');
  }

  async getMessages(): Promise<RuntimeMessage[]> {
    this.assertActive();
    return this.engine.getMessages();
  }

  async refreshSkills(): Promise<void> {
    this.assertActive();
    await this.engine.refreshSkills();
  }

  async resolvePermission(requestId: string, decision: PermissionDecision): Promise<void> {
    this.assertActive();
    await this.container.permissionChannel.resolve(requestId, decision);
  }

  listSubagents(rootRunId?: string): SubagentRun[] {
    this.assertActive();
    return this.container.subagentCoordinator.list(rootRunId);
  }

  cancelSubagent(runId: string, reason?: string): boolean {
    this.assertActive();
    return this.container.subagentCoordinator.cancel(runId, reason);
  }

  cancelAllSubagents(rootRunId?: string, reason?: string): number {
    this.assertActive();
    return this.container.subagentCoordinator.cancelAll(rootRunId, reason);
  }

  subscribeSubagents(listener: SubagentRunListener): () => void {
    this.assertActive();
    return this.container.subagentCoordinator.subscribe(listener);
  }

  async readSubagentTranscript(agentId: string): Promise<RuntimeMessage[]> {
    this.assertActive();
    return (await this.container.adapters.storage?.readSidechainTranscript(agentId)) ?? [];
  }

  dispose(): Promise<void> {
    if (this.disposePromise) return this.disposePromise;
    this.disposed = true;
    this.disposePromise = Promise.resolve().then(async () => {
      this.container.subagentCoordinator.cancelAll(undefined, 'Session disposed.');
      this.interrupt('Session disposed.');
      const activeSend = this.activeSend;
      if (activeSend) {
        try {
          await activeSend.iterator.return();
        } finally {
          await activeSend.completion;
        }
      }
      await this.engine.waitForUserInputQueue();
    });
    return this.disposePromise;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error(`Session is disposed: ${this.id}`);
  }
}

function dirnamePath(value: string): string {
  const normalized = value.replaceAll('\\', '/').replace(/\/+$/, '');
  const index = normalized.lastIndexOf('/');
  if (index <= 0) return '/';
  return normalized.slice(0, index);
}
