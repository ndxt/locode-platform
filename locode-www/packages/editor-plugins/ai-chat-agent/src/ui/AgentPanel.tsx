import React, { type ChangeEvent } from 'react';
import { LoaderCircle, Sparkles, Trash2 } from 'lucide-react';
import {
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import type { AgentChatClient } from '../agent/agent-loop';
import { useAgentModels } from '../hooks/useAgentModels';
import { useAgentRunner } from '../hooks/useAgentRunner';
import { useAgentSession } from '../hooks/useAgentSession';
import { AgentComposer } from './AgentComposer';
import { AgentMessageList } from './AgentMessageList';
import { ModelSelector } from './ModelSelector';

export interface AgentPanelProps {
  pluginContext?: PluginContext;
  client?: AgentChatClient;
}

function describeStatus(statusText: string | null, isRunning: boolean): string | null {
  if (!statusText) {
    return null;
  }
  if (!isRunning) {
    return statusText;
  }
  return `Agent is working: ${statusText}`;
}

function humanizeToolName(toolName: string): string {
  return toolName.replace(/_/g, ' ');
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function AgentPanel({ pluginContext, client }: AgentPanelProps) {
  const storage = React.useMemo(() => getPluginStorageAccess(pluginContext ?? {}), [pluginContext]);
  const persistence = storage.persistence;
  const { model, setModel, groups, isLoading, error } = useAgentModels(persistence);
  const {
    messages,
    thinkingEnabled,
    setThinkingEnabled,
    addMessage,
    updateMessage,
    clearSession,
  } = useAgentSession(persistence);
  const { isRunning, statusText, run, cancel } = useAgentRunner(pluginContext, client);
  const [draft, setDraft] = React.useState('');
  const endRef = React.useRef<HTMLDivElement | null>(null);
  const activeToolMessageIdRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (typeof endRef.current?.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }
  }, [messages, statusText]);

  const modelBlocked = isLoading || Boolean(error) || groups.length === 0;
  const statusDescription = describeStatus(statusText, isRunning);

  const handleClear = React.useCallback(() => {
    if (isRunning) {
      return;
    }
    clearSession();
    setDraft('');
  }, [clearSession, isRunning]);

  const handleSend = React.useCallback(() => {
    const prompt = draft.trim();
    if (!prompt) {
      return;
    }
    if (modelBlocked) {
      addMessage({
        role: 'system',
        content: error ?? 'Model list is not ready yet.',
      });
      return;
    }

    const history = [...messages];
    addMessage({
      role: 'user',
      content: prompt,
    });
    activeToolMessageIdRef.current = null;
    const assistantMessageId = addMessage({
      role: 'assistant',
      content: '',
    });
    setDraft('');

    void run({
      history,
      prompt,
      model,
      thinkingEnabled,
      onEvent: (event) => {
        if (event.type === 'assistant_delta') {
          updateMessage(assistantMessageId, (previous) => ({
            ...previous,
            content: `${previous.content}${event.delta}`,
          }));
          return;
        }
        if (event.type === 'tool_call') {
          activeToolMessageIdRef.current = addMessage({
            role: 'system',
            content: `Running ${humanizeToolName(event.toolName)}...`,
          });
          return;
        }
        if (event.type === 'tool_result') {
          const toolMessageId = activeToolMessageIdRef.current;
          if (toolMessageId) {
            updateMessage(toolMessageId, (previous) => ({
              ...previous,
              content: `${event.ok ? 'Completed' : 'Failed'} ${humanizeToolName(event.toolName)}: ${event.summary}`,
            }));
            activeToolMessageIdRef.current = null;
          } else {
            addMessage({
              role: 'system',
              content: `${event.ok ? 'Completed' : 'Failed'} ${humanizeToolName(event.toolName)}: ${event.summary}`,
            });
          }
          return;
        }
        if (event.type === 'error') {
          updateMessage(assistantMessageId, (previous) => ({
            ...previous,
            content: previous.content || `[Error] ${event.message}`,
          }));
          return;
        }
        if (event.type === 'done' && !event.content) {
          updateMessage(assistantMessageId, (previous) => ({
            ...previous,
            content: previous.content || 'Completed.',
          }));
        }
      },
    }).catch((runError: unknown) => {
      updateMessage(assistantMessageId, (previous) => ({
        ...previous,
        content:
          previous.content ||
          (isAbortError(runError)
            ? 'Cancelled.'
            : `[Error] ${runError instanceof Error ? runError.message : 'Agent run failed'}`),
      }));
      activeToolMessageIdRef.current = null;
    });
  }, [
    addMessage,
    draft,
    error,
    messages,
    model,
    modelBlocked,
    run,
    thinkingEnabled,
    updateMessage,
  ]);

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden border-l border-border-ide bg-bg-panel">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-ide px-4">
        <div className="flex items-center gap-2 text-text-primary">
          <Sparkles size={14} className="text-cyan-400" />
          <span className="text-[11px] font-bold uppercase tracking-wider">AI Agent</span>
        </div>
        <button
          type="button"
          className="rounded p-1.5 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
          onClick={handleClear}
          disabled={isRunning}
          title="Clear conversation"
          aria-label="Clear conversation"
        >
          <span className="flex items-center gap-1">
            <Trash2 size={13} />
            <span>Clear</span>
          </span>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-b border-border-ide bg-bg-panel px-3 py-2">
        <ModelSelector
          groups={groups}
          value={model}
          onChange={setModel}
          disabled={isRunning || modelBlocked}
        />
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 select-none pt-4">
          <span className="text-[10px] uppercase tracking-wider text-text-secondary">Thinking</span>
          <div
            className={`relative inline-flex h-[18px] w-8 items-center rounded-full transition-colors ${
              thinkingEnabled ? 'bg-primary' : 'border border-border-ide bg-bg-canvas'
            }`}
          >
            <span
              className={`inline-block h-[12px] w-[12px] rounded-full transition-transform ${
                thinkingEnabled ? 'translate-x-[18px] bg-white' : 'translate-x-[2px] bg-text-secondary'
              }`}
            />
          </div>
          <input
            type="checkbox"
            className="sr-only"
            checked={thinkingEnabled}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setThinkingEnabled(event.target.checked)}
            disabled={isRunning}
          />
        </label>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border-ide bg-bg-panel px-4 py-2 text-[11px] text-text-secondary">
        <span>Shadow-doc mode only. Existing formal page/api/gateway files are untouched.</span>
        <span className={`${modelBlocked ? 'text-amber-400' : 'text-emerald-400'}`}>
          {modelBlocked ? 'Model unavailable' : 'Ready'}
        </span>
      </div>

      {isLoading ? (
        <div className="border-b border-border-ide px-4 py-2 text-[11px] text-text-secondary">
          Loading models...
        </div>
      ) : null}

      {error ? (
        <div className="border-b border-border-ide px-4 py-2 text-[11px] text-red-400">{error}</div>
      ) : null}

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="py-10 text-center text-[12px] leading-6 text-text-secondary">
            <div className="mb-2 font-medium text-text-primary">
              Describe what you want to create or revise.
            </div>
            <div>
              The agent creates and edits shadow JSON txt docs only:
              <br />
              `.page.json.txt`, `.api.json.txt`, `.model.json.txt`
            </div>
            <div className="mt-3 text-[11px] text-text-muted">
              Multi-turn follow-up edits are supported in the same conversation.
            </div>
          </div>
        ) : (
          <AgentMessageList messages={messages} />
        )}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-border-ide bg-bg-panel p-3">
        {statusDescription ? (
          <div className="mb-2 flex items-center gap-2 rounded border border-border-ide bg-bg-canvas px-3 py-2 text-[11px] text-text-secondary">
            {isRunning ? <LoaderCircle size={12} className="animate-spin text-cyan-400" /> : null}
            <span>{statusDescription}</span>
          </div>
        ) : null}
        <AgentComposer
          value={draft}
          onChange={setDraft}
          onSend={handleSend}
          onCancel={cancel}
          isRunning={isRunning}
          disabled={modelBlocked}
        />
      </div>
    </div>
  );
}
