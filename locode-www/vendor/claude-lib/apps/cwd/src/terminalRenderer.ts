import process from 'node:process';
import type { createInterface } from 'node:readline/promises';
import { ASK_USER_QUESTION_TOOL_NAME } from '@local/claude-code-agent-runtime';
import type { AgentStreamEvent, ClaudeCodeAgentSession } from '@local/claude-code-agent-runtime';
import {
  askPermissionDecision,
  askUserQuestionDecision,
  type PermissionPromptState,
} from './permissionPrompt.js';
import type { JsonlLogger } from './jsonlLogger.js';
import {
  formatDuration,
  formatPreview,
  formatResultError,
  summarizeActivityDetail,
  summarizeToolResult,
  trimForConsole,
} from './terminalFormat.js';

const activeSubagents = new Set<string>();

export async function renderEvent(
  event: AgentStreamEvent,
  session: ClaudeCodeAgentSession,
  rl: ReturnType<typeof createInterface>,
  indent: string,
  activity: TerminalActivityIndicator,
  thinking: TerminalThinkingBuffer,
  output: TerminalOutputState,
  permissionState: PermissionPromptState,
  logger?: JsonlLogger,
): Promise<boolean> {
  logger?.write('event', { indent, event });
  if (!isThinkingEvent(event)) {
    activity.clear();
    thinking.flush();
  }
  switch (event.type) {
    case 'session_init':
      activity.clear();
      console.log(
        `${indent}[session] tools=${event.tools.join(', ')} agents=${event.agents
          .map((agent) => agent.name)
          .join(', ')}`,
      );
      activity.start('Waiting for model');
      return false;
    case 'context_usage':
      activity.update(
        'Context',
        `~${event.inputTokensEstimate} tokens, ${event.messageCount} messages, ${event.status}`,
      );
      return false;
    case 'user_input_status':
      output.ensureNewline();
      console.log(`${indent}[user_input] ${event.status}: ${event.id}`);
      activity.update(event.status === 'queued' ? 'Input queued' : 'Input applied', event.id);
      return false;
    case 'scheduler_status': {
      const detail = [
        event.state,
        event.limitingDimension ? `limit=${event.limitingDimension}` : undefined,
        event.attempt !== undefined ? `attempt=${event.attempt}` : undefined,
        event.retryAt ? `retryAt=${event.retryAt}` : undefined,
        event.queueWaitMs !== undefined ? `queued=${formatDuration(event.queueWaitMs)}` : undefined,
        event.errorCode ? `error=${event.errorCode}` : undefined,
      ]
        .filter(Boolean)
        .join(', ');
      output.ensureNewline();
      console.log(`${indent}[scheduler] ${event.phase}: ${detail}`);
      if (event.phase === 'released' || event.phase === 'failed') activity.stop();
      else activity.update(`Scheduler ${event.phase}`, detail);
      return false;
    }
    case 'thinking_delta':
      if (event.text) {
        thinking.append(event.text, indent);
      }
      activity.update('Thinking', thinking.size > 0 ? `${thinking.size} chars` : undefined);
      return false;
    case 'assistant_text_delta':
      activity.stop();
      output.write(event.text);
      return true;
    case 'assistant_message':
      return false;
    case 'tool_use_start':
      activity.clear();
      if (event.toolName === 'WebSearch') {
        const summary = summarizeWebSearchInput(event.input);
        console.log(`\n${indent}[web_search] ${summary}`);
        activity.start('Searching the web', summary);
        return false;
      }
      console.log(`\n${indent}[tool] ${event.toolName} ${JSON.stringify(event.input)}`);
      activity.start(`Running ${event.toolName}`, summarizeActivityDetail(event.input));
      return false;
    case 'file_read':
      activity.clear();
      console.log(
        `${indent}[file_read] ${event.filePath}:${event.startLine} lines=${event.numLines}/${event.totalLines}`,
      );
      activity.update('Reading file', `${event.numLines}/${event.totalLines} lines`);
      return false;
    case 'file_edit_preview':
      activity.clear();
      console.log(`${indent}[edit_preview] ${event.filePath}`);
      console.log(formatPreview(event.structuredPatch, indent));
      activity.update('Preparing edit', event.filePath);
      return false;
    case 'file_edit_applied':
      activity.clear();
      console.log(`${indent}[edit_applied] ${event.filePath}`);
      activity.update('Edit applied', event.filePath);
      return false;
    case 'file_write_applied':
      activity.clear();
      console.log(`${indent}[write_applied] ${event.mode} ${event.filePath}`);
      activity.update('Write applied', event.filePath);
      return false;
    case 'file_write_stream':
      activity.update(
        event.complete ? 'Write stream complete' : 'Writing file',
        `${event.filePath} (${event.content.length} chars)`,
      );
      return false;
    case 'file_delete_applied':
      activity.clear();
      console.log(
        `${indent}[delete_applied] ${event.isDirectory ? 'directory' : 'file'} ${event.filePath}`,
      );
      activity.update('Delete applied', event.filePath);
      return false;
    case 'file_move_applied':
      activity.clear();
      console.log(`${indent}[move_applied] ${event.sourcePath} -> ${event.destinationPath}`);
      activity.update('Move applied', event.destinationPath);
      return false;
    case 'directory_create_applied':
      activity.clear();
      console.log(`${indent}[directory_create_applied] ${event.path}`);
      activity.update('Directory created', event.path);
      return false;
    case 'permission_request':
      activity.stop();
      console.log(`\n${indent}[permission] ${event.message}`);
      if (event.preview) console.log(formatPreview(event.preview, indent));
      if (event.toolName === ASK_USER_QUESTION_TOOL_NAME) {
        const decision = await askUserQuestionDecision(rl, event.input);
        logger?.write('permission_user_question', {
          requestId: event.requestId,
          toolName: event.toolName,
          decision,
        });
        await session.resolvePermission(event.requestId, decision);
      } else if (permissionState.allowAll) {
        console.log(`${indent}[permission] auto-allow`);
        logger?.write('permission_auto_allow', {
          requestId: event.requestId,
          toolName: event.toolName,
          input: event.input,
        });
        await session.resolvePermission(event.requestId, { behavior: 'allow' });
      } else {
        await session.resolvePermission(
          event.requestId,
          await askPermissionDecision(rl, permissionState),
        );
      }
      return false;
    case 'permission_resolved':
      activity.clear();
      console.log(`${indent}[permission] ${event.decision.behavior}`);
      activity.start('Continuing after permission');
      return false;
    case 'tool_result':
      activity.clear();
      if (event.toolName === 'WebSearch') {
        console.log(`${indent}[web_search_result] ${summarizeWebSearchResult(event.result)}`);
        activity.start('Waiting for model');
        return false;
      }
      if (event.isError) console.log(`${indent}[tool_error] ${String(event.result)}`);
      else console.log(`${indent}[tool_result] ${summarizeToolResult(event.result)}`);
      activity.start('Waiting for model');
      return false;
    case 'skill_start':
      activity.clear();
      console.log(`${indent}[skill] ${event.skill}`);
      activity.start(`Running skill ${event.skill}`);
      return false;
    case 'skill_result':
      activity.clear();
      if (event.isError) console.log(`${indent}[skill_error] ${String(event.result)}`);
      else console.log(`${indent}[skill_result] ${summarizeToolResult(event.result)}`);
      activity.start('Waiting for model');
      return false;
    case 'subagent_start':
      activeSubagents.add(event.agentId);
      activity.clear();
      console.log(
        `${indent}[subagent] ${event.agentType}: ${event.description}${formatParallelSubagentCount()}`,
      );
      activity.start(
        `Subagent ${event.agentType}`,
        `${event.description}${formatParallelSubagentCount()}`,
      );
      return false;
    case 'subagent_event':
      activity.update('Subagent running');
      return await renderEvent(
        event.event,
        session,
        rl,
        `${indent}  `,
        activity,
        thinking,
        output,
        permissionState,
        logger,
      );
    case 'subagent_result':
      activeSubagents.delete(event.agentId);
      activity.clear();
      console.log(
        `${indent}[subagent_result] ${event.isError ? 'error ' : ''}${String(event.result)}${formatParallelSubagentCount()}`,
      );
      activity.start('Waiting for model');
      return false;
    case 'compact_boundary':
      activity.clear();
      console.log(`${indent}[compact] ${trimForConsole(JSON.stringify(event.metadata))}`);
      activity.start('Waiting for model');
      return false;
    case 'runtime_error':
      activity.stop();
      output.ensureNewline();
      console.error(`${indent}[error] ${event.message}`);
      return false;
    case 'result':
      activity.stop();
      output.ensureNewline();
      if (event.isError) console.error(`${indent}[result:error] ${formatResultError(event)}`);
      else {
        const elapsed =
          typeof event.durationMs === 'number'
            ? ` elapsed=${formatDuration(event.durationMs)}`
            : '';
        console.log(`${indent}[done] stopReason=${event.stopReason ?? 'unknown'}${elapsed}`);
      }
      return false;
    case 'tool_progress':
      activity.clear();
      if (event.toolName === 'WebSearch') {
        const summary = summarizeWebSearchProgress(event.progress);
        console.log(`${indent}[web_search] ${summary}`);
        activity.start('Searching the web', summary);
        return false;
      }
      console.log(`${indent}[${event.type}] ${JSON.stringify(event)}`);
      activity.start('Working');
      return false;
    case 'tool_preview':
    case 'task_update':
      activity.clear();
      console.log(`${indent}[${event.type}] ${JSON.stringify(event)}`);
      activity.start('Working');
      return false;
    default:
      return assertNever(event);
  }
}

export class TerminalOutputState {
  private hasAssistantText = false;
  private textEndedWithNewline = true;

  write(text: string): void {
    if (!text) return;
    process.stdout.write(text);
    this.hasAssistantText = true;
    this.textEndedWithNewline = /(?:\r\n|\r|\n)$/.test(text);
  }

  ensureNewline(): void {
    if (!this.hasAssistantText || this.textEndedWithNewline) return;
    process.stdout.write('\n');
    this.textEndedWithNewline = true;
  }
}

export class TerminalActivityIndicator {
  private readonly frames = ['-', '\\', '|', '/'];
  private readonly isInteractive = Boolean(process.stderr.isTTY);
  private active:
    | {
        label: string;
        detail?: string;
        startedAt: number;
        lastEventAt: number;
        frameIndex: number;
      }
    | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lineVisible = false;

  start(label: string, detail?: string): void {
    const now = Date.now();
    this.active = {
      label,
      detail: detail ? trimForConsole(detail) : undefined,
      startedAt: this.active?.startedAt ?? now,
      lastEventAt: now,
      frameIndex: this.active?.frameIndex ?? 0,
    };
    if (!this.isInteractive) return;
    this.timer ??= setInterval(() => this.render(), 120);
    this.render();
  }

  update(label: string, detail?: string): void {
    if (!this.active) {
      this.start(label, detail);
      return;
    }
    this.active.label = label;
    this.active.detail = detail ? trimForConsole(detail) : undefined;
    this.active.lastEventAt = Date.now();
    this.render();
  }

  clear(): void {
    if (!this.isInteractive || !this.lineVisible) return;
    process.stderr.write('\r\x1b[K');
    this.lineVisible = false;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.active = undefined;
    this.clear();
  }

  private render(): void {
    if (!this.isInteractive || !this.active) return;
    const now = Date.now();
    const frame = this.frames[this.active.frameIndex % this.frames.length];
    this.active.frameIndex += 1;

    const elapsed = formatDuration(now - this.active.startedAt);
    const eventAge = now - this.active.lastEventAt;
    const stalled = eventAge > 5000 ? ` | no events ${formatDuration(eventAge)}` : '';
    const detail = this.active.detail ? ` | ${this.active.detail}` : '';
    const line = `${frame} ${this.active.label} ${elapsed}${detail}${stalled}`;
    const columns = process.stderr.columns ?? 100;
    process.stderr.write(`\r${line.slice(0, Math.max(columns - 1, 20))}\x1b[K`);
    this.lineVisible = true;
  }
}

export class TerminalThinkingBuffer {
  private buffer = '';
  private indent = '';

  get size(): number {
    return this.buffer.length;
  }

  append(text: string, indent: string): void {
    if (this.buffer && this.indent !== indent) this.flush();
    this.indent = indent;
    this.buffer += text;
  }

  flush(): void {
    if (!this.buffer.trim()) {
      this.buffer = '';
      return;
    }
    const formatted = formatThinkingForTerminal(this.buffer);
    const body = formatted
      .split('\n')
      .map((line) => `${this.indent}${line}`)
      .join('\n');
    process.stderr.write(`${this.indent}[thinking]\n${body}\n`);
    this.buffer = '';
  }
}

function formatThinkingForTerminal(value: string): string {
  const lines = value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/<\/?think>/gi, '')
    .trim()
    .split('\n')
    .map((line) => line.trim());

  const out: string[] = [];
  for (const line of lines) {
    if (!line) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      continue;
    }

    const previous = out[out.length - 1];
    if (previous && shouldJoinThinkingLine(previous, line)) {
      out[out.length - 1] = joinThinkingLines(previous, line);
      continue;
    }

    out.push(line);
  }

  while (out[0] === '') out.shift();
  while (out[out.length - 1] === '') out.pop();
  return out.join('\n');
}

function shouldJoinThinkingLine(previous: string, next: string): boolean {
  if (isThinkingBlockLine(previous) || isThinkingBlockLine(next)) return false;
  if (/[。！？.!?]$/.test(previous)) return false;
  if (/[:：]$/.test(previous)) return false;
  return true;
}

function isThinkingBlockLine(line: string): boolean {
  return (
    /^#{1,6}\s/.test(line) ||
    /^[-*+]\s/.test(line) ||
    /^\d+[.)]\s/.test(line) ||
    /^`{3,}/.test(line) ||
    /^\|/.test(line) ||
    /^[-:| ]{3,}$/.test(line)
  );
}

function joinThinkingLines(previous: string, next: string): string {
  if (/^[,.;:!?，。；：！？、）)\]}]/.test(next)) return `${previous}${next}`;
  if (/[(（[{]$/.test(previous)) return `${previous}${next}`;
  return `${previous} ${next}`;
}

function formatParallelSubagentCount(): string {
  return activeSubagents.size > 1 ? ` (parallel active: ${activeSubagents.size})` : '';
}

function assertNever(value: never): never {
  throw new Error(`Unhandled event: ${JSON.stringify(value)}`);
}

function summarizeWebSearchInput(value: unknown): string {
  const record = objectValue(value);
  return stringField(record, 'query') ?? 'web search';
}

function summarizeWebSearchProgress(value: unknown): string {
  const record = objectValue(value);
  const query = stringField(record, 'query');
  const resultCount = numberField(record, 'resultCount');
  const type = stringField(record, 'type');
  if (type === 'search_results_received' && resultCount !== undefined) {
    return query ? `found ${resultCount} results for "${query}"` : `found ${resultCount} results`;
  }
  return query ? `searching: ${query}` : 'searching the web';
}

function summarizeWebSearchResult(value: unknown): string {
  const record = objectValue(value);
  const query = stringField(record, 'query');
  const resultCount = numberField(record, 'resultCount');
  if (resultCount !== undefined) {
    return query ? `found ${resultCount} results for "${query}"` : `found ${resultCount} results`;
  }
  return 'completed';
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringField(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === 'string' && value ? value : undefined;
}

function numberField(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function isThinkingEvent(event: AgentStreamEvent): boolean {
  return (
    event.type === 'thinking_delta' ||
    (event.type === 'subagent_event' && isThinkingEvent(event.event))
  );
}
