// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer } from '../packages/web-ui/src/chat/Composer.js';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  await act(() => root?.unmount());
  root = undefined;
  container?.remove();
  container = undefined;
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
});

async function mountComposer() {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const onAttachFiles = vi.fn();
  const onPromptChange = vi.fn();
  const onSend = vi.fn();
  const existingAttachment = { type: 'file' as const, name: 'keep.png', uri: 'keep.png' };

  function Harness() {
    const [attachments, setAttachments] = useState([existingAttachment]);
    return React.createElement(Composer, {
      engineLabel: 'ShenBi Max',
      prompt: 'Preserve this unfinished instruction',
      chatMode: 'assistant',
      attachments,
      atSuggestions: [],
      commandSuggestions: [],
      statusItems: [],
      running: false,
      canSend: true,
      onChatModeChange: vi.fn(),
      onPromptChange,
      onAtQueryChange: vi.fn(),
      onSelectAtSuggestion: vi.fn(),
      onCommandQueryChange: vi.fn(),
      onSelectCommandSuggestion: vi.fn(),
      onCompleteCommand: vi.fn(),
      onAttachFiles: (files, source) => {
        onAttachFiles(files, source);
        setAttachments((current) => [
          ...current,
          ...Array.from(files ?? []).map((file) => ({
            type: 'file' as const,
            name: file.name,
            uri: file.name,
          })),
        ]);
      },
      onClearAttachment: vi.fn(),
      onSend,
      onStop: vi.fn(),
    });
  }

  await act(() => root!.render(React.createElement(Harness)));
  return { textarea: container.querySelector('textarea')!, onAttachFiles, onPromptChange, onSend };
}

async function paste(textarea: HTMLTextAreaElement, files: File[], items: File[]) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      files,
      items: items.map((file) => ({ kind: 'file', getAsFile: () => file })),
    },
  });
  await act(() => {
    textarea.dispatchEvent(event);
  });
  return event;
}

describe('Composer clipboard image attachment events', () => {
  it('adds one chip per pasted image, preserves the draft and permits another paste', async () => {
    const view = await mountComposer();
    const fromFiles = new File(['png'], 'image.png', { type: 'image/png', lastModified: 1 });
    const fromItems = new File(['png'], 'image.png', { type: 'image/png', lastModified: 2 });
    const event = await paste(view.textarea, [fromFiles], [fromItems]);

    expect(event.defaultPrevented).toBe(true);
    expect(view.onAttachFiles).toHaveBeenCalledOnce();
    expect(view.onAttachFiles.mock.calls[0]![0]).toHaveLength(1);
    expect(view.onAttachFiles.mock.calls[0]![1]).toBe('pasted');
    expect(container!.querySelectorAll('.attachment-chip')).toHaveLength(2);
    expect(container!.querySelector('.attachment-chip')!.textContent).toBe('keep.png');
    expect(view.textarea.value).toBe('Preserve this unfinished instruction');
    expect(view.onPromptChange).not.toHaveBeenCalled();
    expect(view.onSend).not.toHaveBeenCalled();

    await paste(view.textarea, [fromFiles], [fromItems]);
    expect(view.onAttachFiles).toHaveBeenCalledTimes(2);
    expect(view.onAttachFiles.mock.calls[1]![0]).toHaveLength(1);
    expect(container!.querySelectorAll('.attachment-chip')).toHaveLength(3);
  });

  it('keeps both images in one paste even when their metadata matches', async () => {
    const view = await mountComposer();
    const first = new File(['first'], 'image.png', { type: 'image/png', lastModified: 2 });
    const second = new File(['other'], 'image.png', { type: 'image/png', lastModified: 2 });
    await paste(view.textarea, [first, second], [first, second]);
    expect(view.onAttachFiles).toHaveBeenCalledOnce();
    expect(view.onAttachFiles.mock.calls[0]![0]).toHaveLength(2);
    expect(container!.querySelectorAll('.attachment-chip')).toHaveLength(3);
    expect(view.textarea.value).toBe('Preserve this unfinished instruction');
  });

  it('leaves ordinary text paste to the textarea default', async () => {
    const view = await mountComposer();
    const event = await paste(view.textarea, [], []);
    expect(event.defaultPrevented).toBe(false);
    expect(view.onAttachFiles).not.toHaveBeenCalled();
    expect(container!.querySelectorAll('.attachment-chip')).toHaveLength(1);
  });
});
