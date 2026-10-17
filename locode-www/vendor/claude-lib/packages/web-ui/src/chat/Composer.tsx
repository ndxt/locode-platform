import {
  Activity,
  AtSign,
  Bot,
  Boxes,
  FileCode2,
  GitCompare,
  HelpCircle,
  Layers,
  Maximize2,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Server,
  Send,
  Slash,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@shenbi/i18n';
import type { AtMentionMatch, AtSuggestion } from './atSuggestions.js';
import { findAtMention } from './atSuggestions.js';
import { filesFromClipboard } from './clipboardAttachments.js';
import type { CommandMatch, CommandSuggestion } from './commands/commandTypes.js';
import { findCommandMatch } from './commands/commandSearch.js';
import { commandDescription, commandDisabledReason } from './i18n.js';
import type { ChatModeOption } from '../protocol.js';
import type { ChatSnapshot } from './chatPanelTypes.js';

export function Composer({
  engineLabel,
  prompt,
  chatMode,
  attachments,
  atQuery,
  atSuggestions,
  commandQuery,
  commandSuggestions,
  commandArgumentHint,
  commandCompletion,
  commandPaletteTitle,
  statusItems: _statusItems,
  running,
  canSend,
  canQueueUserInput,
  userInputQueue,
  onChatModeChange,
  onPromptChange,
  onAtQueryChange,
  onSelectAtSuggestion,
  onCommandQueryChange,
  onSelectCommandSuggestion,
  onCompleteCommand,
  onAttachFiles,
  onClearAttachment,
  onSend,
  onStop,
}: {
  engineLabel: string;
  prompt: string;
  chatMode: ChatModeOption;
  attachments: RuntimeAttachment[];
  atQuery?: string;
  atSuggestions: AtSuggestion[];
  commandQuery?: string;
  commandSuggestions: CommandSuggestion[];
  commandArgumentHint?: string;
  commandCompletion?: string;
  commandPaletteTitle?: string;
  statusItems: string[];
  running: boolean;
  canSend: boolean;
  canQueueUserInput?: boolean;
  userInputQueue?: ChatSnapshot['userInputQueue'];
  onChatModeChange(mode: ChatModeOption): void;
  onPromptChange(value: string): void;
  onAtQueryChange(match: AtMentionMatch | undefined): void;
  onSelectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch): void;
  onCommandQueryChange(match: CommandMatch | undefined): void;
  onSelectCommandSuggestion(suggestion: CommandSuggestion, match: CommandMatch): void;
  onCompleteCommand(): void;
  onAttachFiles(files: FileList | File[] | null, source?: 'uploaded' | 'pasted'): void;
  onClearAttachment(index: number): void;
  onSend(): void;
  onStop(): void;
}) {
  const { t } = useTranslation('agentChat');
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const latestAtMatchRef = useRef<AtMentionMatch | undefined>(undefined);
  const latestCommandMatchRef = useRef<CommandMatch | undefined>(undefined);
  const dismissedAtTriggerRef = useRef<{ start: number; query: string } | undefined>(undefined);
  const dismissedCommandTriggerRef = useRef<{ start: number; query: string } | undefined>(
    undefined,
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const retryingSupplement = !running && userInputQueue?.unconfirmedDraft === true;
  const commandMenuOpen = commandQuery !== undefined;
  const atMenuOpen = atQuery !== undefined && !commandMenuOpen;
  const visibleCommandSuggestions = commandSuggestions.slice(0, 7);
  const menuSuggestions = commandMenuOpen ? visibleCommandSuggestions : atSuggestions;
  const composerHint =
    commandArgumentHint ?? (running && canQueueUserInput ? undefined : t('composer.shortcut'));

  useEffect(() => {
    setActiveIndex(0);
  }, [atQuery, commandQuery]);

  useEffect(() => {
    clearDismissedTriggerIfRemoved(prompt);
  }, [prompt]);

  function syncMenus(value = prompt) {
    const cursor = textareaRef.current?.selectionStart ?? value.length;
    clearDismissedTriggerIfRemoved(value);
    const commandMatch = findCommandMatch(value, cursor);
    latestCommandMatchRef.current = commandMatch;
    if (commandMatch) {
      latestAtMatchRef.current = undefined;
      onAtQueryChange(undefined);
      onCommandQueryChange(isDismissedCommandMatch(commandMatch) ? undefined : commandMatch);
      return;
    }
    onCommandQueryChange(undefined);
    const atMatch = findAtMention(value, cursor);
    latestAtMatchRef.current = atMatch;
    onAtQueryChange(atMatch && !isDismissedAtMatch(atMatch) ? atMatch : undefined);
  }

  function clearDismissedTriggerIfRemoved(value: string) {
    const dismissedCommand = dismissedCommandTriggerRef.current;
    if (dismissedCommand && value[dismissedCommand.start] !== '/') {
      dismissedCommandTriggerRef.current = undefined;
    }
    const dismissedAt = dismissedAtTriggerRef.current;
    if (dismissedAt && value[dismissedAt.start] !== '@') {
      dismissedAtTriggerRef.current = undefined;
    }
  }

  function isDismissedCommandMatch(match: CommandMatch) {
    const dismissed = dismissedCommandTriggerRef.current;
    return Boolean(
      dismissed && dismissed.start === match.start && match.query.startsWith(dismissed.query),
    );
  }

  function isDismissedAtMatch(match: AtMentionMatch) {
    const dismissed = dismissedAtTriggerRef.current;
    return Boolean(
      dismissed && dismissed.start === match.start && match.query.startsWith(dismissed.query),
    );
  }

  function selectAtSuggestion(suggestion: AtSuggestion) {
    const match = latestAtMatchRef.current;
    if (!match) return;
    onSelectAtSuggestion(suggestion, match);
    latestAtMatchRef.current = undefined;
    dismissedAtTriggerRef.current = undefined;
    onAtQueryChange(undefined);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function selectCommandSuggestion(suggestion: CommandSuggestion) {
    const match = latestCommandMatchRef.current;
    if (!match || suggestion.disabled) return;
    onSelectCommandSuggestion(suggestion, match);
    latestCommandMatchRef.current = undefined;
    dismissedCommandTriggerRef.current = undefined;
    onCommandQueryChange(undefined);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  return (
    <div className={attachments.length > 0 ? 'composer has-attachments' : 'composer'}>
      {attachments.length > 0 && (
        <div className="attachment-strip">
          {attachments.map((attachment, index) => (
            <span
              className="attachment-chip"
              key={`${attachment.name ?? attachment.type}_${index}`}
            >
              {attachment.name ?? attachment.type}
              <button
                onClick={() => onClearAttachment(index)}
                title={t('composer.removeAttachment')}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="composer-box">
        <textarea
          ref={textareaRef}
          value={prompt}
          onChange={(event) => {
            onPromptChange(event.target.value);
            syncMenus(event.target.value);
          }}
          onClick={() => syncMenus()}
          onKeyUp={() => syncMenus()}
          onKeyDown={(event) => {
            if (atMenuOpen || commandMenuOpen) {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((index) =>
                  Math.min(index + 1, Math.max(0, menuSuggestions.length - 1)),
                );
                return;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((index) => Math.max(0, index - 1));
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                if (atMenuOpen && latestAtMatchRef.current) {
                  dismissedAtTriggerRef.current = {
                    start: latestAtMatchRef.current.start,
                    query: latestAtMatchRef.current.query,
                  };
                }
                if (commandMenuOpen && latestCommandMatchRef.current) {
                  dismissedCommandTriggerRef.current = {
                    start: latestCommandMatchRef.current.start,
                    query: latestCommandMatchRef.current.query,
                  };
                }
                latestAtMatchRef.current = undefined;
                latestCommandMatchRef.current = undefined;
                onAtQueryChange(undefined);
                onCommandQueryChange(undefined);
                return;
              }
              if (event.key === 'Enter' && atMenuOpen && atSuggestions[activeIndex]) {
                event.preventDefault();
                selectAtSuggestion(atSuggestions[activeIndex]);
                return;
              }
              if (
                event.key === 'Enter' &&
                commandMenuOpen &&
                visibleCommandSuggestions[activeIndex]
              ) {
                event.preventDefault();
                selectCommandSuggestion(visibleCommandSuggestions[activeIndex]);
                return;
              }
              if (event.key === 'Tab' && commandMenuOpen) {
                event.preventDefault();
                const suggestion = visibleCommandSuggestions[activeIndex];
                if (suggestion) selectCommandSuggestion(suggestion);
                else onCompleteCommand();
                return;
              }
            }
            if (event.key === 'Tab' && commandCompletion) {
              event.preventDefault();
              onCompleteCommand();
              return;
            }
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }}
          onPaste={(event) => {
            const files = filesFromClipboard(event.clipboardData);
            if (files.length === 0) return;
            event.preventDefault();
            onAttachFiles(files, 'pasted');
          }}
          placeholder={
            running
              ? t(
                  canQueueUserInput
                    ? 'composer.followUpPlaceholder'
                    : 'composer.runningPlaceholder',
                  { agent: engineLabel },
                )
              : t('composer.placeholder', { agent: engineLabel })
          }
        />
        <div className="composer-actions">
          <div className="composer-tools">
            <select
              className="composer-mode-select"
              value={chatMode}
              disabled={running}
              aria-label={t('composer.modeLabel')}
              title={t('composer.modeLabel')}
              onChange={(event) => onChatModeChange(event.target.value as ChatModeOption)}
            >
              <option value="assistant">{t('composer.mode.assistant')}</option>
              <option value="design">{t('composer.mode.design')}</option>
            </select>
            <input
              ref={attachInputRef}
              hidden
              type="file"
              multiple
              onChange={(event) => onAttachFiles(event.target.files, 'uploaded')}
            />
            <button
              className="icon-button"
              onClick={() => attachInputRef.current?.click()}
              title={t('composer.attachFiles')}
            >
              <Plus size={16} />
            </button>
            <button
              className="icon-button"
              onClick={() => textareaRef.current?.focus()}
              title={t('composer.atFiles')}
            >
              <AtSign size={16} />
            </button>
            <button
              className="icon-button"
              onClick={() => textareaRef.current?.focus()}
              title={t('composer.slashCommandsTitle')}
            >
              <Slash size={16} />
            </button>
          </div>
          {composerHint && (
            <span className="composer-hint" title={composerHint}>
              {composerHint}
            </span>
          )}
          <div className="composer-run-actions">
            {(running && canQueueUserInput) || retryingSupplement ? (
              <button
                className="secondary-button composer-followup-button"
                disabled={
                  !canSend || userInputQueue?.submitting || prompt.trimStart().startsWith('/')
                }
                onClick={onSend}
                title={t(retryingSupplement ? 'composer.retryQueueHint' : 'composer.queueHint')}
                aria-label={t(
                  userInputQueue?.submitting
                    ? 'composer.queueingInput'
                    : retryingSupplement
                      ? 'composer.retryQueueInput'
                      : 'composer.queueInput',
                )}
              >
                <Send size={15} aria-hidden="true" />
              </button>
            ) : null}
            {!retryingSupplement && (
              <button
                className={
                  running ? 'primary-button send-button stop-button' : 'primary-button send-button'
                }
                disabled={running ? false : !canSend}
                onClick={running ? onStop : onSend}
                aria-label={running ? t('composer.stop') : t('composer.send')}
                title={
                  running ? t('composer.stop') : `${t('composer.send')} · ${t('composer.shortcut')}`
                }
              >
                {running ? <Square size={15} /> : <Play size={17} />}
              </button>
            )}
          </div>
        </div>
      </div>
      {retryingSupplement && (
        <div className="composer-user-input-status" role="status">
          {t('composer.retryQueueHint')}
        </div>
      )}
      {userInputQueue?.error ? (
        <div className="composer-user-input-status error" role="alert">
          {userInputQueue.error}
        </div>
      ) : userInputQueue && userInputQueue.pendingCount > 0 ? (
        <div className="composer-user-input-status" role="status">
          {t('composer.pendingInputs', { count: userInputQueue.pendingCount })}
        </div>
      ) : null}
      {commandCompletion && !commandMenuOpen && (
        <div className="command-ghost">
          {t('composer.tabToComplete', { completion: commandCompletion })}
        </div>
      )}
      {atMenuOpen && (
        <div className="at-menu">
          {atSuggestions.length === 0 ? (
            <div className="at-menu-empty">{t('composer.noAtMatches')}</div>
          ) : (
            atSuggestions.map((suggestion, index) => (
              <button
                className={index === activeIndex ? 'at-menu-item active' : 'at-menu-item'}
                key={suggestion.id}
                onMouseDown={(event) => {
                  event.preventDefault();
                  selectAtSuggestion(suggestion);
                }}
              >
                <span className="at-label">{suggestion.label}</span>
              </button>
            ))
          )}
        </div>
      )}
      {commandMenuOpen && (
        <div className="command-menu">
          <div className="command-menu-header">
            <strong>{commandPaletteTitle ?? t('composer.slashCommands')}</strong>
            <span>{t('composer.typeToFilter')}</span>
            <kbd>Esc</kbd>
          </div>
          {visibleCommandSuggestions.length === 0 ? (
            <div className="at-menu-empty">{t('composer.noCommandMatches')}</div>
          ) : (
            visibleCommandSuggestions.map((suggestion, index) => (
              <button
                className={[
                  index === activeIndex ? 'command-menu-item active' : 'command-menu-item',
                  suggestion.disabled ? 'disabled' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                key={suggestion.id}
                onMouseDown={(event) => {
                  event.preventDefault();
                  selectCommandSuggestion(suggestion);
                }}
              >
                <span className="command-icon">
                  <CommandIcon suggestion={suggestion} />
                </span>
                <span className="command-name">{suggestion.command}</span>
                <span className="command-detail">
                  {suggestion.disabled
                    ? commandDisabledReason(suggestion.disabledReason, t)
                    : commandDescription(suggestion.definition, t)}
                </span>
                {index === activeIndex && <span className="command-enter">↵</span>}
              </button>
            ))
          )}
          <div className="command-menu-footer">
            <span>{t('composer.keyboardUse')}</span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            <span>{t('composer.keyboardNavigate')}</span>
            <kbd>↵</kbd>
            <span>{t('composer.keyboardSelect')}</span>
            <kbd>Esc</kbd>
            <span>{t('composer.keyboardClose')}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function CommandIcon({ suggestion }: { suggestion: CommandSuggestion }) {
  const Icon = commandIcon(suggestion);
  return <Icon size={22} />;
}

function commandIcon(suggestion: CommandSuggestion): LucideIcon {
  switch (suggestion.definition.name) {
    case 'clear':
      return Trash2;
    case 'help':
      return HelpCircle;
    case 'status':
      return Activity;
    case 'compact':
      return Maximize2;
    case 'context':
      return Layers;
    case 'model':
      return Bot;
    case 'files':
      return FileCode2;
    case 'diff':
      return GitCompare;
    case 'mcp':
      return Server;
    case 'agents':
      return Bot;
    case 'skills':
      return Boxes;
    case 'sessions':
      return MessageSquare;
    default:
      if (suggestion.definition.category === 'workspace') return FileCode2;
      if (suggestion.definition.category === 'context') return Layers;
      if (suggestion.definition.category === 'runtime') return RotateCcw;
      return Slash;
  }
}
