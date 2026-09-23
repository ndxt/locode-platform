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
afterEach(cleanup);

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

describe('AgentChatView presentation and attachment controls', () => {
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

  it('honors the host right-bottom launcher reservation without moving other corners', () => {
    const view = render(<Harness displayMode="floating" position="right-bottom" defaultOpen />);
    expect(screen.getByRole('button', { name: '打开 AI 助手' }).style.bottom).toContain(
      '--locode-floating-right-bottom-offset',
    );
    expect((panel() as HTMLElement).style.bottom).toContain(
      '--locode-floating-right-bottom-offset',
    );
    view.rerender(<Harness displayMode="floating" position="left-bottom" defaultOpen />);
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
