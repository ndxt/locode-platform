import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { EditorTabs } from './EditorTabs';

describe('EditorTabs', () => {
  it('uses orange for plan tabs while preserving table-design yellow, requirement blue and icon shapes', () => {
    render(
      <EditorTabs
        tabs={[
          {
            kind: 'file',
            fileId: 'plan',
            filePath: '/plan.md',
            fileType: 'md',
            docType: 'plan',
            fileName: 'Plan',
            isDirty: false,
          },
          {
            kind: 'file',
            fileId: 'requirement',
            filePath: '/requirement.md',
            fileType: 'md',
            docType: 'requirement',
            fileName: 'Requirement',
            isDirty: false,
          },
          {
            kind: 'file',
            fileId: 'db',
            filePath: '/tables.db.json',
            fileType: 'db',
            fileName: 'Tables',
            isDirty: false,
          },
        ]}
        activeTabId="plan"
      />,
    );
    const plan = screen.getByText('Plan').closest('.group')!.querySelector('svg')!;
    const requirement = screen.getByText('Requirement').closest('.group')!.querySelector('svg')!;
    const database = screen.getByText('Tables').closest('.group')!.querySelector('svg')!;
    expect(plan.parentElement).toHaveStyle({ color: '#f97316' });
    expect(database.parentElement).toHaveStyle({ color: '#facc15' });
    expect(requirement.parentElement).toHaveStyle({ color: '#38bdf8' });
    expect(plan).toHaveClass('lucide-file-text');
    expect(requirement).toHaveClass('lucide-file-text');
    expect(database).toHaveClass('lucide-database');
  });

  it('closes tabs to the right of the context tab and disables the action on the last tab', () => {
    const onCloseRightTabs = vi.fn();
    render(
      <EditorTabs
        tabs={['left', 'middle', 'right'].map((id) => ({
          kind: 'file' as const,
          fileId: id,
          filePath: `/${id}.page.json`,
          fileType: 'page' as const,
          fileName: id,
          isDirty: false,
        }))}
        activeTabId="left"
        onCloseRightTabs={onCloseRightTabs}
      />,
    );
    fireEvent.contextMenu(screen.getByText('middle'));
    fireEvent.click(screen.getByRole('button', { name: /关闭右侧|Close to the Right/ }));
    expect(onCloseRightTabs).toHaveBeenCalledExactlyOnceWith('middle');
    fireEvent.contextMenu(screen.getByText('right'));
    expect(screen.getByRole('button', { name: /关闭右侧|Close to the Right/ })).toBeDisabled();
  });

  it('does not render a placeholder tab when both tabs and label are missing', () => {
    const { container } = render(<EditorTabs />);

    expect(container.firstChild).toBeNull();
    expect(screen.queryByText(/untitled|未命名/i)).not.toBeInTheDocument();
  });

  it('still renders the legacy single tab when an explicit label is provided', () => {
    render(<EditorTabs label="Scenario Page" />);

    expect(screen.getByText('Scenario Page')).toBeInTheDocument();
  });

  it('renders dirty tabs with the unsaved visual indicator', () => {
    const { container } = render(
      <EditorTabs
        tabs={[
          {
            fileId: 'page-1',
            filePath: '/page-1.page.json',
            fileType: 'page',
            fileName: 'Page 1',
            isDirty: true,
          },
        ]}
        activeTabId="page-1"
      />,
    );

    expect(screen.getByText('Page 1')).toHaveClass('italic');
    expect(container.querySelector('span.w-2.h-2.rounded-full.bg-text-secondary')).not.toBeNull();
  });

  it('renders saving tabs with a pending indicator instead of the dirty dot', () => {
    const { container } = render(
      <EditorTabs
        tabs={[
          {
            fileId: 'page-1',
            filePath: '/page-1.page.json',
            fileType: 'page',
            fileName: 'Page 1',
            isDirty: true,
          },
        ]}
        activeTabId="page-1"
        savingFileIds={new Set(['page-1'])}
      />,
    );

    expect(screen.getByTestId('editor-tab-saving-indicator')).toBeInTheDocument();
    expect(container.querySelector('span.w-2.h-2.rounded-full.bg-text-secondary')).toBeNull();
  });

  it('marks tabs whose local edits conflict with an MCP remote update', () => {
    render(
      <EditorTabs
        tabs={[
          {
            fileId: 'page-1',
            filePath: '/page-1.page.json',
            fileType: 'page',
            fileName: 'Page 1',
            isDirty: true,
          },
        ]}
        activeTabId="page-1"
        remoteConflictFileIds={new Set(['page-1'])}
      />,
    );

    expect(screen.getByTestId('editor-tab-remote-conflict')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'MCP 远端变更与本地未保存内容冲突' }),
    ).toBeInTheDocument();
  });

  it('renders preview tabs as italic and pins them on double click', () => {
    const onPinTab = vi.fn();
    render(
      <EditorTabs
        tabs={[
          {
            fileId: 'page-1',
            filePath: '/page-1.page.json',
            fileType: 'page',
            fileName: 'Page 1',
            isDirty: false,
            isPreview: true,
          },
        ]}
        activeTabId="page-1"
        onPinTab={onPinTab}
      />,
    );

    const label = screen.getByText('Page 1');
    expect(label).toHaveClass('italic');

    fireEvent.doubleClick(label.closest('.group')!);

    expect(onPinTab).toHaveBeenCalledWith('page-1');
  });

  it('renders preview workbench tabs as italic and pins them on double click', () => {
    const onPinTab = vi.fn();
    render(
      <EditorTabs
        tabs={[
          {
            kind: 'workbench',
            fileId: 'workbench:resource-details:api-1',
            viewId: 'resource-details',
            instanceId: 'api-1',
            fileName: 'API 1 · 详情',
            isDirty: false,
            isPreview: true,
          },
        ]}
        activeTabId="workbench:resource-details:api-1"
        onPinTab={onPinTab}
      />,
    );

    const label = screen.getByText('API 1 · 详情');
    expect(label).toHaveClass('italic');

    fireEvent.doubleClick(label.closest('.group')!);

    expect(onPinTab).toHaveBeenCalledWith('workbench:resource-details:api-1');
  });
});
