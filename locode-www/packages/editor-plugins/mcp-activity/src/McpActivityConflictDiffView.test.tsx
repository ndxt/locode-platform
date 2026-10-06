/* @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpActivityConflictDiffView } from './McpActivityConflictDiffView';

const renderDiff = vi.hoisted(() => vi.fn(() => null));
vi.mock('@shenbi/monaco-tools', () => ({ MonacoDiffContent: renderDiff }));

afterEach(() => {
  cleanup();
  renderDiff.mockClear();
});

describe('MCP activity conflict comparison', () => {
  it('keeps local and remote contents, language, and labels in their original order', () => {
    render(
      <McpActivityConflictDiffView
        params={{
          local: '{"value":"local"}',
          remote: '{"value":"remote"}',
          language: 'typescript',
          localLabel: '本地草稿',
          remoteLabel: '服务器草稿',
        }}
      />,
    );

    expect(screen.getByText('本地草稿')).toBeTruthy();
    expect(screen.getByText('服务器草稿')).toBeTruthy();
    expect(renderDiff).toHaveBeenCalledWith(
      {
        original: '{"value":"local"}',
        modified: '{"value":"remote"}',
        language: 'typescript',
      },
      undefined,
    );
  });

  it('renders an empty JSON comparison when params are absent or invalid', () => {
    const { rerender } = render(<McpActivityConflictDiffView />);
    expect(screen.getByText('本地未保存')).toBeTruthy();
    expect(screen.getByText('MCP 远端版本')).toBeTruthy();
    expect(renderDiff).toHaveBeenLastCalledWith(
      { original: '', modified: '', language: 'json' },
      undefined,
    );

    rerender(
      <McpActivityConflictDiffView
        params={{ local: {}, remote: null, language: 1, localLabel: false, remoteLabel: [] }}
      />,
    );
    expect(screen.getByText('本地未保存')).toBeTruthy();
    expect(screen.getByText('MCP 远端版本')).toBeTruthy();
    expect(renderDiff).toHaveBeenLastCalledWith(
      { original: '', modified: '', language: 'json' },
      undefined,
    );
  });
});
