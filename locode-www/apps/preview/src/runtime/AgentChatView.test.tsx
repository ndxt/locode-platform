import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AgentChatView,
  acceptsAgentFile,
  normalizeAgentNumber,
  type AgentChatOptions,
  type AgentChatAttachment,
} from '@shenbi/locode-runtime-components';

beforeAll(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Harness({
  onFiles = vi.fn(),
  onSubmit = vi.fn(),
  ...props
}: AgentChatOptions & { onFiles?: (files: File[]) => void; onSubmit?: (message: string) => void }) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AgentChatAttachment[]>([]);
  return (
    <AgentChatView
      displayMode="inline"
      showConversationList={false}
      {...props}
      messages={[{ key: 'welcome', role: 'ai', content: '您好' }]}
      input={input}
      onInputChange={setInput}
      onSubmit={onSubmit}
      attachments={attachments}
      onAttachFiles={(files) => {
        onFiles(files);
        setAttachments((items) => [
          ...items,
          ...files.map((file) => ({ id: file.name, name: file.name, status: 'done' as const })),
        ]);
      }}
      onRemoveAttachment={(id) => setAttachments((items) => items.filter((item) => item.id !== id))}
    />
  );
}
const file = (name = 'notes.txt') => new File(['hello'], name, { type: 'text/plain' });
const panel = () => document.querySelector('[data-agent-bubble-panel]')!;
const choose = (files: File[]) =>
  fireEvent.change(screen.getByLabelText('选择聊天附件'), { target: { files } });

const header = () => document.querySelector<HTMLElement>('[data-agent-bubble-header]')!;
function pointer(
  target: Element | Window,
  type: string,
  clientX: number,
  clientY: number,
  pointerType = 'mouse',
  button = 0,
) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    pointerType: { value: pointerType },
  });
  fireEvent(target, event);
}

// jsdom has no layout: expose the configured anchor plus the rendered CSS translation.
function measureFloatingPanel() {
  return measureFloatingElement(panel() as HTMLElement, header(), new DOMRect(600, 100, 400, 500));
}
function measureFloatingElement(element: HTMLElement, handle: HTMLElement, anchor: DOMRect) {
  vi.spyOn(element, 'getBoundingClientRect').mockImplementation(() => {
    const [x = 0, y = 0] = element.style.transform.match(/-?[\d.]+/g)?.map(Number) ?? [];
    return new DOMRect(anchor.x + x, anchor.y + y, anchor.width, anchor.height);
  });
  const capture = vi.fn();
  const release = vi.fn();
  handle.setPointerCapture = capture;
  handle.hasPointerCapture = () => true;
  handle.releasePointerCapture = release;
  return { element, capture, release };
}

function measureLauncher() {
  const launcher = screen.getByRole('button', { name: '打开 AI 助手' });
  return measureFloatingElement(launcher, launcher, new DOMRect(900, 650, 56, 56));
}

describe('AgentChatView floating launcher movement', () => {
  it('allows small click movements but suppresses toggling after dragging the button or its icon', () => {
    render(<Harness displayMode="floating" />);
    const { element: launcher, capture } = measureLauncher();
    pointer(launcher, 'pointerdown', 930, 678);
    pointer(window, 'pointermove', 932, 679);
    pointer(window, 'pointerup', 932, 679);
    fireEvent.click(launcher, { detail: 1 });
    expect(panel()).toBeInTheDocument();
    expect(launcher.style.transform).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '关闭 AI 助手' }));

    pointer(launcher.querySelector('svg')!, 'pointerdown', 930, 678);
    pointer(window, 'pointermove', 750, 528);
    expect(launcher.style.cursor).toBe('grabbing');
    pointer(window, 'pointerup', 750, 528);
    fireEvent.click(launcher, { detail: 1 });
    expect(panel()).toBeNull();
    expect(launcher.style.transform).toBe('translate(-180px, -150px)');
    expect(launcher.style.cursor).toBe('grab');
    expect(capture).toHaveBeenCalledTimes(2);

    pointer(launcher, 'pointerdown', 750, 528);
    pointer(window, 'pointerup', 750, 528);
    fireEvent.click(launcher, { detail: 1 });
    expect(panel()).toBeInTheDocument();
    pointer(launcher, 'pointerdown', 750, 528);
    pointer(window, 'pointermove', 650, 478);
    pointer(window, 'pointerup', 650, 478);
    fireEvent.click(launcher, { detail: 1 });
    expect(panel()).toBeInTheDocument();
    expect((panel() as HTMLElement).style.transform).toBe('');
    expect(launcher.style.transform).toBe('translate(-280px, -200px)');
  });

  it('clamps the launcher, remembers its position through toggles and resets at a new corner', () => {
    const view = render(<Harness displayMode="floating" />);
    const { element: launcher } = measureLauncher();
    pointer(launcher, 'pointerdown', 930, 678);
    pointer(window, 'pointermove', -1000, -1000);
    expect(launcher.getBoundingClientRect().x).toBe(8);
    expect(launcher.getBoundingClientRect().y).toBe(8);
    pointer(window, 'pointermove', 3000, 3000);
    expect(launcher.getBoundingClientRect().right).toBe(window.innerWidth - 8);
    expect(launcher.getBoundingClientRect().bottom).toBe(window.innerHeight - 8);
    pointer(window, 'pointercancel', 3000, 3000);
    const moved = launcher.style.transform;
    // Keyboard activation remains available after cancellation without a pointer click.
    fireEvent.click(launcher, { detail: 0 });
    expect(panel()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '关闭 AI 助手' }));
    expect(launcher.style.transform).toBe(moved);
    pointer(window, 'pointermove', 600, 400);
    expect(launcher.style.transform).toBe(moved);
    view.rerender(<Harness displayMode="floating" position="left-top" />);
    expect(launcher.style.transform).toBe('');
  });

  it('cleans up launcher capture when unmounted and starts a fresh position on remount', () => {
    const view = render(<Harness displayMode="floating" />);
    const { element: launcher, release } = measureLauncher();
    pointer(launcher, 'pointerdown', 930, 678);
    pointer(window, 'pointermove', 750, 528);
    const moved = launcher.style.transform;
    view.unmount();
    expect(release).toHaveBeenCalledOnce();
    pointer(window, 'pointermove', 600, 400);
    expect(launcher.style.transform).toBe(moved);
    render(<Harness displayMode="floating" />);
    expect(screen.getByRole('button', { name: '打开 AI 助手' }).style.transform).toBe('');
  });

  it.each([{ preview: true }, { pointerType: 'touch' }, { button: 2 }])(
    'preserves design preview, touch and secondary button behavior (%j)',
    (scenario) => {
      const { pointerType = 'mouse', button = 0, ...props } = scenario;
      render(<Harness displayMode="floating" {...props} />);
      const { element: launcher, capture } = measureLauncher();
      pointer(launcher, 'pointerdown', 930, 678, pointerType, button);
      pointer(window, 'pointermove', 750, 528, pointerType, button);
      pointer(window, 'pointerup', 750, 528, pointerType, button);
      expect(capture).not.toHaveBeenCalled();
      expect(launcher.style.transform).toBe('');
    },
  );
});

describe('AgentChatView floating window movement', () => {
  it('starts at the rendered position and supports consecutive captured mouse drags', () => {
    render(<Harness displayMode="floating" defaultOpen title="拖动标题" />);
    const { element, capture, release } = measureFloatingPanel();
    pointer(screen.getByText('拖动标题'), 'pointerdown', 700, 120);
    expect(element.style.transform).toBe('');
    expect(header().style.cursor).toBe('grabbing');
    expect(capture).toHaveBeenCalledWith(1);
    pointer(window, 'pointermove', 620, 160);
    expect(element.getBoundingClientRect().x).toBe(520);
    expect(element.getBoundingClientRect().y).toBe(140);
    pointer(window, 'pointerup', 620, 160);
    expect(release).toHaveBeenCalledWith(1);
    expect(header().style.cursor).toBe('move');

    pointer(header(), 'pointerdown', 550, 160);
    pointer(window, 'pointermove', 450, 190);
    pointer(window, 'pointerup', 450, 190);
    expect(element.getBoundingClientRect().x).toBe(420);
    expect(element.getBoundingClientRect().y).toBe(170);
  });

  it('keeps all four edges inside the viewport and stops on pointer cancellation', () => {
    render(<Harness displayMode="floating" defaultOpen />);
    const { element, release } = measureFloatingPanel();
    pointer(header(), 'pointerdown', 700, 120);
    pointer(window, 'pointermove', -1000, -1000);
    expect(element.getBoundingClientRect().x).toBe(8);
    expect(element.getBoundingClientRect().y).toBe(8);
    pointer(window, 'pointermove', 3000, 3000);
    expect(element.getBoundingClientRect().right).toBe(window.innerWidth - 8);
    expect(element.getBoundingClientRect().bottom).toBe(window.innerHeight - 8);
    pointer(window, 'pointercancel', 3000, 3000);
    const finalPosition = element.style.transform;
    pointer(window, 'pointermove', 600, 100);
    expect(element.style.transform).toBe(finalPosition);
    expect(release).toHaveBeenCalledOnce();
  });

  it('remembers the position on reopen but resets on a new corner or remount', () => {
    const view = render(<Harness displayMode="floating" defaultOpen />);
    const { element, release } = measureFloatingPanel();
    pointer(header(), 'pointerdown', 700, 120);
    pointer(window, 'pointermove', 600, 180);
    const movedPosition = element.style.transform;
    fireEvent.click(screen.getByRole('button', { name: '关闭 AI 助手' }));
    expect(release).toHaveBeenCalledOnce();
    pointer(window, 'pointermove', 500, 160);
    fireEvent.click(screen.getByRole('button', { name: '打开 AI 助手' }));
    expect((panel() as HTMLElement).style.transform).toBe(movedPosition);
    view.rerender(<Harness displayMode="floating" defaultOpen position="left-top" />);
    expect((panel() as HTMLElement).style.transform).toBe('');
    view.unmount();
    render(<Harness displayMode="floating" defaultOpen />);
    expect((panel() as HTMLElement).style.transform).toBe('');
  });

  it('allows the blank header to move without turning controls or content into handles', () => {
    render(<Harness displayMode="floating" defaultOpen showHeader={false} showConversationList />);
    const { element, capture } = measureFloatingPanel();
    for (const target of [
      screen.getByRole('button', { name: '展开会话侧栏' }).querySelector('svg')!,
      screen.getByRole('button', { name: '关闭 AI 助手' }),
      screen.getByRole('textbox'),
      screen.getByText('您好'),
    ]) {
      pointer(target, 'pointerdown', 700, 120);
      pointer(window, 'pointermove', 600, 180);
      pointer(window, 'pointerup', 600, 180);
    }
    expect(capture).not.toHaveBeenCalled();
    expect(element.style.transform).toBe('');
    pointer(header(), 'pointerdown', 700, 120);
    pointer(window, 'pointermove', 600, 180);
    pointer(window, 'pointerup', 600, 180);
    expect(element.style.transform).toBe('translate(-100px, 60px)');
  });

  it.each([
    { displayMode: 'inline' as const },
    { displayMode: 'floating' as const, preview: true },
    { displayMode: 'floating' as const, pointerType: 'touch' },
    { displayMode: 'floating' as const, button: 2 },
  ])('leaves inline, design preview, touch and secondary buttons unchanged (%j)', (scenario) => {
    const { pointerType = 'mouse', button = 0, ...props } = scenario;
    render(<Harness {...props} defaultOpen />);
    const { element, capture } = measureFloatingPanel();
    pointer(header(), 'pointerdown', 700, 120, pointerType, button);
    pointer(window, 'pointermove', 600, 180, pointerType, button);
    pointer(window, 'pointerup', 600, 180, pointerType, button);
    expect(capture).not.toHaveBeenCalled();
    expect(element.style.transform).toBe('');
  });

  it('releases capture and listeners if unmounted during a drag', () => {
    const view = render(<Harness displayMode="floating" defaultOpen />);
    const { element, release } = measureFloatingPanel();
    pointer(header(), 'pointerdown', 700, 120);
    pointer(window, 'pointermove', 600, 180);
    const finalPosition = element.style.transform;
    view.unmount();
    expect(release).toHaveBeenCalledOnce();
    pointer(window, 'pointermove', 500, 200);
    expect(element.style.transform).toBe(finalPosition);
  });
});

describe('AgentChatView presentation and attachment controls', () => {
  function renderConversationActions(prepare: (id: string) => Promise<() => Promise<void>>) {
    const select = vi.fn();
    render(
      <AgentChatView
        displayMode="inline"
        width={900}
        activeConversationId="a"
        conversationItems={[
          { key: 'a', label: '事项 A' },
          { key: 'b', label: '事项 B', description: '对话' },
        ]}
        onConversationSelect={select}
        onPrepareConversationDelete={prepare}
        messages={[]}
        input=""
        attachments={[]}
        onInputChange={vi.fn()}
        onSubmit={vi.fn()}
        onAttachFiles={vi.fn()}
        onRemoveAttachment={vi.fn()}
      />,
    );
    const sidebar = within(screen.getByRole('complementary', { name: '会话侧栏' }));
    const buttons = sidebar
      .getAllByRole('listitem')
      .map((row) => within(row).getByRole('button', { name: '删除会话' }));
    return { buttons, select };
  }

  it('confirms deletion for the chosen row without selecting that conversation', async () => {
    const remove = vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined);
    const prepare = vi.fn(async (id: string) => () => remove(id));
    const { buttons, select } = renderConversationActions(prepare);
    expect(buttons).toHaveLength(2);
    const button = buttons[1]!;
    fireEvent.mouseEnter(button);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('删除会话');
    expect(prepare).not.toHaveBeenCalled();
    fireEvent.click(buttons[0]!);
    await waitFor(() => expect(screen.getByText('确认清理此会话？')).toBeVisible());
    expect(screen.getByText('聊天记录和参数卡片无法恢复；已发生的业务不会撤销。')).toBeVisible();
    expect(prepare).toHaveBeenCalledWith('a');
    fireEvent.click(await screen.findByRole('button', { name: /^保\s*留$/ }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(prepare.mock.calls).toEqual([['a'], ['b']]));
    await waitFor(() => expect(screen.getByRole('button', { name: '确认删除' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(remove.mock.calls).toEqual([['b']]));
    expect(select).not.toHaveBeenCalled();
  });

  it('disables confirmation after a rejected preparation or deletion until reopened', async () => {
    const remove = vi.fn().mockRejectedValue(new Error('会话已经变化'));
    const prepare = vi
      .fn()
      .mockRejectedValueOnce(new Error('暂时无法读取'))
      .mockResolvedValue(remove);
    const { buttons, select } = renderConversationActions(prepare);
    fireEvent.click(buttons[1]!);
    expect(await screen.findByRole('alert')).toHaveTextContent('暂时无法读取');
    expect(await screen.findByRole('button', { name: '确认删除' })).toBeDisabled();
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: /^保\s*留$/ }));
    fireEvent.click(buttons[1]!);
    await waitFor(() => expect(screen.getByRole('button', { name: '确认删除' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('会话已经变化'));
    expect(await screen.findByRole('button', { name: '确认删除' })).toBeDisabled();
    expect(remove).toHaveBeenCalledOnce();
    expect(select).not.toHaveBeenCalled();
  });

  it('keeps a narrow work drawer open on a failed selection and closes after an accepted switch', async () => {
    const select = vi.fn();
    const props = {
      displayMode: 'inline' as const,
      width: 390,
      messages: [],
      input: '',
      attachments: [],
      onInputChange: vi.fn(),
      onSubmit: vi.fn(),
      onAttachFiles: vi.fn(),
      onRemoveAttachment: vi.fn(),
      conversationItems: [
        { key: 'a', label: '事项 A' },
        { key: 'b', label: '事项 B' },
      ],
      onConversationSelect: select,
    };
    const view = render(<AgentChatView {...props} activeConversationId="a" />);
    fireEvent.click(screen.getByRole('button', { name: '展开会话侧栏' }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByText('事项 B'));
    expect(select).toHaveBeenCalledWith('b');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    view.rerender(
      <AgentChatView
        {...props}
        activeConversationId="a"
        conversationNotice={<span>读取失败</span>}
      />,
    );
    expect(within(screen.getByRole('dialog')).getByText('读取失败')).toBeInTheDocument();
    expect(screen.getAllByText('读取失败')).toHaveLength(1);
    view.rerender(<AgentChatView {...props} activeConversationId="b" />);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('honors the reservation for each bottom corner without moving the other corner', () => {
    const view = render(<Harness displayMode="floating" position="right-bottom" defaultOpen />);
    expect(screen.getByRole('button', { name: '打开 AI 助手' }).style.bottom).toContain(
      '--locode-floating-right-bottom-offset',
    );
    expect((panel() as HTMLElement).style.bottom).toContain(
      '--locode-floating-right-bottom-offset',
    );
    view.rerender(<Harness displayMode="floating" position="left-bottom" defaultOpen />);
    expect(screen.getByRole('button', { name: '打开 AI 助手' }).style.bottom).toContain(
      '--locode-floating-left-bottom-offset',
    );
    expect((panel() as HTMLElement).style.bottom).toContain('--locode-floating-left-bottom-offset');
    expect(screen.getByRole('button', { name: '打开 AI 助手' }).style.bottom).not.toContain(
      '--locode-floating-right-bottom-offset',
    );
  });

  it('uses a compact entry, adds files, and removes the last attachment strip', async () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: '上传文件' })).toBeInTheDocument();
    expect(screen.queryByText('支持文档、PDF 和文本文件')).not.toBeInTheDocument();
    choose([file()]);
    expect(await screen.findByLabelText('notes.txt')).toBeInTheDocument();
    const remove = document.querySelector('.ant-file-card-list-remove') as HTMLElement;
    expect(remove).toBeTruthy();
    fireEvent.click(remove);
    await waitFor(() => expect(screen.queryByLabelText('notes.txt')).not.toBeInTheDocument());
    expect(document.querySelector('.ant-file-card-list')).toBeNull();
  });

  it('validates type and total count on file selection and drop', async () => {
    const onFiles = vi.fn();
    render(<Harness accept=".txt" maxFiles={1} onFiles={onFiles} />);
    choose([file('bad.exe'), file()]);
    expect(await screen.findByLabelText('notes.txt')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('不支持此文件类型');
    fireEvent.drop(panel(), { dataTransfer: { files: [file('second.txt')] } });
    expect(screen.getByRole('alert')).toHaveTextContent('最多添加 1 个附件');
    expect(onFiles).toHaveBeenCalledTimes(1);
  });

  it('shows a temporary drop hint and respects upload and drag switches', async () => {
    const onFiles = vi.fn();
    const { rerender } = render(<Harness onFiles={onFiles} />);
    fireEvent.dragOver(panel(), { dataTransfer: { types: ['Files'] } });
    expect(screen.getByRole('status')).toHaveTextContent('拖放文件');
    fireEvent.drop(panel(), { dataTransfer: { files: [file()] } });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await screen.findByLabelText('notes.txt');
    rerender(<Harness onFiles={onFiles} allowDragUpload={false} />);
    fireEvent.dragOver(panel(), { dataTransfer: { types: ['Files'] } });
    fireEvent.drop(panel(), { dataTransfer: { files: [file('other.txt')] } });
    expect(onFiles).toHaveBeenCalledTimes(1);
    rerender(<Harness onFiles={onFiles} allowUpload={false} />);
    expect(screen.queryByLabelText('选择聊天附件')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '上传文件' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('notes.txt')).not.toBeInTheDocument();
  });

  it('handles file paste independently of the file chooser', async () => {
    const onFiles = vi.fn();
    const { rerender } = render(<Harness onFiles={onFiles} allowPasteUpload={false} />);
    const paste = () =>
      fireEvent.paste(screen.getByRole('textbox'), {
        clipboardData: {
          files: [file()],
          items: [{ kind: 'file', type: 'text/plain', getAsFile: () => file() }],
          getData: () => '',
        },
      });
    paste();
    expect(onFiles).not.toHaveBeenCalled();
    rerender(<Harness onFiles={onFiles} allowPasteUpload />);
    paste();
    await waitFor(() => expect(onFiles).toHaveBeenCalledTimes(1));
  });

  it('supports the permanent dropzone, disabled input, and alternate submit shortcut', async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <Harness attachmentDisplay="dropzone" submitType="shiftEnter" onSubmit={onSubmit} />,
    );
    expect(screen.getByText('支持文档、PDF 和文本文件')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('输入问题，Shift + Enter 发送，Enter 换行');
    fireEvent.change(input, { target: { value: 'test' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', shiftKey: true });
    expect(onSubmit).toHaveBeenCalledWith('test');
    rerender(<Harness disabled onSubmit={onSubmit} />);
    expect(screen.getByRole('textbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: '上传文件' })).toBeDisabled();
  });

  it('collapses the desktop sidebar and keeps controls available without a title', async () => {
    const { rerender } = render(
      <Harness width={900} showConversationList showHeader={false} title="隐藏的标题" />,
    );
    expect(screen.getByRole('complementary', { name: '会话侧栏' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '收起会话侧栏' }));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByText('隐藏的标题')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '展开会话侧栏' }));
    rerender(<Harness width={900} showConversationList conversationListCollapsible={false} />);
    expect(screen.queryByRole('button', { name: '收起会话侧栏' })).not.toBeInTheDocument();
  });

  it('opens a drawer instead of a sidebar in a narrow floating window', async () => {
    render(<Harness displayMode="floating" defaultOpen showHeader={false} showConversationList />);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '展开会话侧栏' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '关闭 AI 助手' }));
    expect(document.querySelector('[data-agent-bubble-panel]')).toBeNull();
  });

  it('reports upload rejection without losing the composer', async () => {
    render(
      <AgentChatView
        displayMode="inline"
        messages={[]}
        input=""
        attachments={[]}
        onInputChange={vi.fn()}
        onSubmit={vi.fn()}
        onRemoveAttachment={vi.fn()}
        onAttachFiles={async () => {
          throw new Error('请先配置 Agent Profile');
        }}
      />,
    );
    await act(async () => choose([file()]));
    expect(screen.getByRole('alert')).toHaveTextContent('请先配置 Agent Profile');
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('normalizes invalid sizes and accepts MIME or extension rules', () => {
    expect(normalizeAgentNumber(NaN, 420, 280, 3840)).toBe(420);
    expect(normalizeAgentNumber(-1, 420, 280, 3840)).toBe(280);
    expect(acceptsAgentFile(file('NOTES.TXT'), '.txt')).toBe(true);
    expect(acceptsAgentFile(file(), 'text/*')).toBe(true);
    expect(acceptsAgentFile(file(), 'application/pdf')).toBe(false);
  });
});
