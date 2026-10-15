// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer } from '../packages/web-ui/src/chat/Composer.js';
import { parseWebCommand } from '../packages/web-ui/src/chat/commands/commandSearch.js';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  await act(() => root?.unmount());
  root = undefined;
  container?.remove();
  container = undefined;
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
});

async function mountComposer(prompt: string, running: boolean, canSend: boolean) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const onSend = vi.fn();
  const onStop = vi.fn();
  const onPromptChange = vi.fn();

  function Harness() {
    const [draft, setDraft] = useState(prompt);
    return React.createElement(Composer, {
      engineLabel: 'ShenBi Max',
      prompt: draft,
      chatMode: 'assistant',
      attachments: [],
      atSuggestions: [],
      commandSuggestions: [],
      statusItems: [],
      running,
      canSend,
      onChatModeChange: vi.fn(),
      onPromptChange: (value) => {
        onPromptChange(value);
        setDraft(value);
      },
      onAtQueryChange: vi.fn(),
      onSelectAtSuggestion: vi.fn(),
      onCommandQueryChange: vi.fn(),
      onSelectCommandSuggestion: vi.fn(),
      onCompleteCommand: vi.fn(),
      onAttachFiles: vi.fn(),
      onClearAttachment: vi.fn(),
      onSend: () => {
        onSend(draft);
        setDraft('');
      },
      onStop,
    });
  }

  await act(() => root!.render(React.createElement(Harness)));
  return { textarea: container.querySelector('textarea')!, onSend, onStop, onPromptChange };
}

async function submitShortcut(textarea: HTMLTextAreaElement, modifier: 'ctrlKey' | 'metaKey') {
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    [modifier]: true,
    bubbles: true,
    cancelable: true,
  });
  await act(() => {
    textarea.dispatchEvent(event);
  });
  return event;
}

describe.each(['ctrlKey', 'metaKey'] as const)('Composer %s+Enter', (modifier) => {
  it('keeps a busy ordinary draft without sending and leaves Stop available', async () => {
    const view = await mountComposer('Keep this unfinished instruction', true, false);
    const event = await submitShortcut(view.textarea, modifier);

    expect(view.onSend).not.toHaveBeenCalled();
    expect(view.onPromptChange).not.toHaveBeenCalled();
    expect(view.textarea.value).toBe('Keep this unfinished instruction');
    expect(event.defaultPrevented).toBe(true);
    expect(view.onStop).not.toHaveBeenCalled();
    const stop = container!.querySelector<HTMLButtonElement>('.stop-button')!;
    expect(stop.disabled).toBe(false);
    await act(() => stop.click());
    expect(view.onStop).toHaveBeenCalledOnce();
  });

  it('still submits an allowed /context command while running', async () => {
    const command = parseWebCommand('/context');
    expect(command.type).toBe('known');
    if (command.type === 'known') expect(command.definition.runPolicy).toBe('anytime');
    const view = await mountComposer('/context', true, true);
    const event = await submitShortcut(view.textarea, modifier);

    expect(view.onSend).toHaveBeenCalledOnce();
    expect(view.onSend).toHaveBeenCalledWith('/context');
    expect(view.textarea.value).toBe('');
    expect(event.defaultPrevented).toBe(true);
    expect(view.onStop).not.toHaveBeenCalled();
  });

  it('submits an ordinary idle draft', async () => {
    const view = await mountComposer('Start this work', false, true);
    const event = await submitShortcut(view.textarea, modifier);

    expect(view.onSend).toHaveBeenCalledOnce();
    expect(view.onSend).toHaveBeenCalledWith('Start this work');
    expect(view.textarea.value).toBe('');
    expect(event.defaultPrevented).toBe(true);
    expect(view.onStop).not.toHaveBeenCalled();
  });
});
