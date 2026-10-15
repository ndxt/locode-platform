// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import {
  QueuedInputSubmission,
  mergeQueuedUserInputs,
} from '../packages/locode-bridge/src/queuedInputSubmission.js';
import { reduceTimelineEvent } from '../packages/web-ui/src/chat/timelineReducer.js';
import { transcriptToTimelineItems } from '../packages/web-ui/src/chat/transcriptTimeline.js';
import { Composer } from '../packages/web-ui/src/chat/Composer.js';
import type { QueuedUserInput } from '../packages/core/src/protocol/events.js';

let root: Root | undefined;
let container: HTMLDivElement;
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  await changeLanguage('en-US');
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(async () => {
  await act(() => root?.unmount());
  root = undefined;
  container.remove();
});

function receipt(id = 'input-1', engineId: 'claude' | 'pi' = 'claude'): QueuedUserInput {
  return {
    id,
    sessionId: 'original-session',
    engineId,
    status: 'queued',
    queuedAt: 10,
    message: {
      id: `queued_user_${id}`,
      role: 'user',
      content: 'Preserve this instruction',
      createdAt: 10,
      metadata: { runtime: 'queued_user_input', queuedUserInputId: id },
    },
  };
}

describe('durable supplementary message UI', () => {
  it.each(['claude', 'pi'] as const)(
    'reuses the original ID on an unconfirmed %s save and never calls send',
    async (engineId) => {
      const request = { ...receipt(), engineId };
      const enqueueUserInput = vi
        .fn()
        .mockRejectedValueOnce(new Error('Storage reply lost'))
        .mockResolvedValueOnce(request);
      const send = vi.fn();
      const session = { id: 'original-session', enqueueUserInput, send };
      const controller = new QueuedInputSubmission(() => 'input-1');
      const attachments = [{ type: 'file' as const, uri: 'docs/plan.md' }];
      const input = {
        session,
        engineId,
        revision: 1,
        text: 'Preserve this instruction',
        attachments,
      };
      await expect(controller.submit(input)).rejects.toThrow('Storage reply lost');
      expect(await controller.submit(input)).toEqual(request);
      expect(enqueueUserInput.mock.calls.map(([value]) => value.clientMessageId)).toEqual([
        'input-1',
        'input-1',
      ]);
      expect(enqueueUserInput.mock.calls[0]![0].attachments).toEqual(attachments);
      expect(input.text).toBe('Preserve this instruction');
      expect(input.attachments).toEqual(attachments);
      expect(send).not.toHaveBeenCalled();
      expect(enqueueUserInput.mock.calls[0]![0]).not.toHaveProperty('executionPolicy');
      expect(controller.hasUnconfirmedInput(input)).toBe(false);
    },
  );
  it('rejects a foreign acknowledgement instead of clearing the original draft', async () => {
    const session = {
      id: 'original-session',
      enqueueUserInput: vi.fn(async () => ({ ...receipt(), sessionId: 'foreign' })),
    };
    await expect(
      new QueuedInputSubmission(() => 'input-1').submit({
        session,
        engineId: 'claude',
        revision: 1,
        text: 'Keep me',
        attachments: [],
      }),
    ).rejects.toThrow(/original session/);
  });
  it('deduplicates queued/applied/history messages and cannot downgrade an applied receipt', () => {
    const queued = receipt();
    const applied = {
      ...queued,
      status: 'applied' as const,
      appliedRunId: 'same-root',
      appliedModelRequestId: 'next-request',
      appliedAt: 20,
    };
    let items = reduceTimelineEvent([], { type: 'user_input_status', ...queued });
    expect(items).toHaveLength(1);
    items = reduceTimelineEvent(items, { type: 'user_input_status', ...applied });
    items = reduceTimelineEvent(items, { type: 'user_input_status', ...queued });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      inputKind: 'followup',
      queuedStatus: 'applied',
      appliedRunId: 'same-root',
    });
    const restored = transcriptToTimelineItems([applied.message]);
    expect(reduceTimelineEvent(restored, { type: 'user_input_status', ...applied })).toHaveLength(
      1,
    );
    expect(mergeQueuedUserInputs([applied], [queued])[0]!.status).toBe('applied');
  });
  it('keeps an independent Stop button, queues with Ctrl+Enter, and shows retained pending state after stopping', async () => {
    const onSend = vi.fn(),
      onStop = vi.fn();
    const props = {
      engineLabel: 'ShenBi Max',
      prompt: 'Supplement',
      chatMode: 'assistant' as const,
      attachments: [],
      atSuggestions: [],
      commandSuggestions: [],
      statusItems: [],
      running: true,
      canSend: true,
      canQueueUserInput: true,
      userInputQueue: { pendingCount: 1, submitting: false },
      onChatModeChange: vi.fn(),
      onPromptChange: vi.fn(),
      onAtQueryChange: vi.fn(),
      onSelectAtSuggestion: vi.fn(),
      onCommandQueryChange: vi.fn(),
      onSelectCommandSuggestion: vi.fn(),
      onCompleteCommand: vi.fn(),
      onAttachFiles: vi.fn(),
      onClearAttachment: vi.fn(),
      onSend,
      onStop,
    };
    root = createRoot(container);
    await act(() => root!.render(React.createElement(Composer, props)));
    expect(container.querySelector('.composer-hint')).toBeNull();
    expect(container.querySelector('.composer-followup-button')?.getAttribute('title')).toContain(
      'at the next model request',
    );
    await act(() =>
      container.querySelector('textarea')!.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onSend).toHaveBeenCalledOnce();
    expect(onStop).not.toHaveBeenCalled();
    await act(() => (container.querySelector('.stop-button') as HTMLButtonElement).click());
    expect(onStop).toHaveBeenCalledOnce();
    await act(() => root!.render(React.createElement(Composer, { ...props, running: false })));
    expect(container.textContent).toContain('continue manually');
    expect(container.querySelector('.composer-followup-button')).toBeNull();
    expect(container.querySelector('textarea')!.value).toBe('Supplement');
    await act(() =>
      root!.render(
        React.createElement(Composer, {
          ...props,
          running: false,
          userInputQueue: { ...props.userInputQueue, unconfirmedDraft: true },
        }),
      ),
    );
    expect(container.textContent).toContain('Retry saving supplement');
    expect(container.textContent).toContain('does not start a run');
    expect(container.querySelector('.send-button')).toBeNull();
    await act(() =>
      (container.querySelector('.composer-followup-button') as HTMLButtonElement).click(),
    );
    expect(onSend).toHaveBeenCalledTimes(2);
  });
});
