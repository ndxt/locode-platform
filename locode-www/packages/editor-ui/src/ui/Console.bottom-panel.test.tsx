import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Console } from './Console';
import { useExecutionStore } from '../store/executionStore';

describe('Console plugin tabs', () => {
  it('renders contextual content beside builtins and uses host selection and safe modal layering', () => {
    useExecutionStore.setState({ isRunning: false, lastResult: null });
    const select = vi.fn();
    const maximize = vi.fn();
    const close = vi.fn();
    const props = {
      selectedTab: 'fields',
      onSelectTab: select,
      maximized: true,
      onMaximizedChange: maximize,
      onClose: close,
      activeFile: { fileId: 'a', docType: 'ontology' },
      panelContext: { file: { id: 'a', type: 'ontology' } },
      tabs: [
        { id: 'fields', label: '设计', badgeCount: () => 3, render: () => <div>对象字段内容</div> },
      ],
    };
    const { rerender } = render(<Console {...props} />);
    expect(screen.getByText('对象字段内容')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '设计 3' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('host-bottom-panel')).toHaveStyle({ zIndex: '100' });
    fireEvent.click(screen.getByRole('button', { name: '还原控制台' }));
    expect(maximize).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('tab', { name: /^问题/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '文件资源' }));
    expect(select).toHaveBeenCalledWith('resources');
    fireEvent.click(screen.getByRole('button', { name: '关闭底部面板' }));
    expect(close).toHaveBeenCalledOnce();
    rerender(<Console {...props} maximized={false} />);
    expect(screen.getByTestId('host-bottom-panel').style.zIndex).toBe('');
  });

  it.each([
    ['page', ['问题', '调试', '文件资源', '版本管理']],
    ['mobile', ['问题', '调试', '文件资源', '版本管理']],
    ['react-page', ['问题', '调试', '文件资源', '版本管理']],
    ['api', ['问题', '日志与状态', '调试', '文件资源', '版本管理']],
    ['flow', ['问题', '文件资源', '版本管理']],
    ['ontology', ['设计', '校验与发布', '文件资源', '版本管理']],
    ['tableDesign', ['问题', '设计', '文件资源', '版本管理']],
    ['requirement', ['文件资源', '版本管理']],
    ['document', ['文件资源', '版本管理']],
  ])('shows the requested console tabs in order for %s files', (docType, labels) => {
    useExecutionStore.setState({ isRunning: false, lastResult: null });
    render(
      <Console
        activeFile={{ fileId: 'a', docType: docType as string }}
        tabs={[
          { id: 'file-version', label: '版本管理', order: 100, render: () => null },
          {
            id: 'database-design',
            label: '设计',
            order: 10,
            docTypes: ['tableDesign'],
            render: () => null,
          },
          {
            id: 'ontology-review',
            label: '校验与发布',
            order: 20,
            docTypes: ['ontology'],
            render: () => null,
          },
          {
            id: 'ontology-fields',
            label: '设计',
            order: 10,
            docTypes: ['ontology'],
            render: () => null,
          },
        ]}
      />,
    );
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent?.replace(/\d+$/, ''))).toEqual(
      labels,
    );
  });

  it('does not activate hidden debug tabs on execution or focus requests after a file switch', () => {
    useExecutionStore.setState({ isRunning: false, lastResult: null });
    const select = vi.fn();
    const { rerender } = render(
      <Console activeFile={{ fileId: 'a', docType: 'api' }} selectedTab="output" />,
    );
    rerender(
      <Console
        activeFile={{ fileId: 'b', docType: 'requirement' }}
        selectedTab="output"
        onSelectTab={select}
        debugFocusTick={1}
        problemFocusTick={1}
      />,
    );
    act(() => useExecutionStore.setState({ isRunning: true }));
    expect(screen.getByRole('tab', { name: '文件资源' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: '调试' })).not.toBeInTheDocument();
    expect(select).not.toHaveBeenCalled();
    act(() => useExecutionStore.setState({ isRunning: false }));
  });

  it('falls back from an obsolete ontology Problems selection and ignores problem focus', () => {
    const select = vi.fn();
    render(
      <Console
        activeFile={{ fileId: 'a', docType: 'ontology' }}
        selectedTab="problems"
        problemFocusTick={1}
        onSelectTab={select}
        tabs={[
          {
            id: 'ontology-fields',
            label: '设计',
            docTypes: ['ontology'],
            render: () => <div>对象字段内容</div>,
          },
        ]}
      />,
    );
    expect(screen.getByRole('tab', { name: '设计' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: /^问题/ })).not.toBeInTheDocument();
    expect(select).not.toHaveBeenCalled();
  });

  it.each(['file-version', 'ontology-fields', 'debug', 'problems'])(
    'does not activate the hidden %s tab outside a file editor',
    (selectedTab) => {
      useExecutionStore.setState({ isRunning: false, lastResult: null });
      const versionRender = vi.fn(() => <div>文件版本内容</div>);
      const fieldsRender = vi.fn(() => <div>对象字段内容</div>);
      const select = vi.fn();
      render(
        <Console
          selectedTab={selectedTab}
          onSelectTab={select}
          debugFocusTick={1}
          problemFocusTick={1}
          tabs={[
            { id: 'file-version', label: '版本管理', render: versionRender },
            { id: 'ontology-fields', label: '设计', render: fieldsRender },
          ]}
        />,
      );
      act(() => useExecutionStore.setState({ isRunning: true }));
      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['文件资源']);
      expect(screen.getByRole('tab', { name: '文件资源' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(versionRender).not.toHaveBeenCalled();
      expect(fieldsRender).not.toHaveBeenCalled();
      expect(select).not.toHaveBeenCalled();
      act(() => useExecutionStore.setState({ isRunning: false }));
    },
  );

  it('does not replay a previous focus request or execution when restoring another file tab', () => {
    useExecutionStore.setState({ isRunning: false, lastResult: null });
    const firstSelect = vi.fn();
    const nextSelect = vi.fn();
    const { rerender } = render(
      <Console
        activeFile={{ fileId: 'a', docType: 'page' }}
        onSelectTab={firstSelect}
        problemFocusTick={1}
        debugFocusTick={1}
      />,
    );
    act(() => useExecutionStore.setState({ isRunning: true }));
    rerender(
      <Console
        activeFile={{ fileId: 'b', docType: 'page' }}
        onSelectTab={nextSelect}
        selectedTab="resources"
        problemFocusTick={1}
        debugFocusTick={1}
      />,
    );
    expect(screen.getByRole('tab', { name: '文件资源' })).toHaveAttribute('aria-selected', 'true');
    expect(nextSelect).not.toHaveBeenCalled();
    act(() => useExecutionStore.setState({ isRunning: false }));
  });
});
