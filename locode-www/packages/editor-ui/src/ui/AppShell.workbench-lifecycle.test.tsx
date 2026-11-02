import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from 'antd';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import type { TabState } from '@shenbi/editor-core';
import { AppShell } from './AppShell';

afterEach(cleanup);

function workbenchTab(viewId: string, instanceId = viewId): TabState {
  return {
    kind: 'workbench',
    fileId: `workbench:${viewId}:${instanceId}`,
    fileName: instanceId,
    viewId,
    instanceId,
    isDirty: false,
  };
}

function fixture() {
  const mount = vi.fn();
  const unmount = vi.fn();
  const resolveRead = new Map<string, (value: string) => void>();
  function View({ id }: { id: string }) {
    const [value, setValue] = React.useState('');
    const [open, setOpen] = React.useState(false);
    const [modal, holder] = Modal.useModal();
    React.useEffect(() => {
      mount(id);
      const read = new Promise<string>((resolve) => resolveRead.set(id, resolve));
      void read.then(setValue);
      return () => unmount(id);
    }, [id]);
    return (
      <>
        {holder}
        <input
          aria-label={`${id} draft`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button onClick={() => setOpen(true)}>{id} preview</button>
        <button
          onClick={() => modal.confirm({ title: `${id} confirmation`, content: 'confirm content' })}
        >
          {id} confirm
        </button>
        <Modal open={open} title={`${id} preview`} onCancel={() => setOpen(false)} footer={null}>
          {id} preview content
        </Modal>
      </>
    );
  }
  const plugin = defineEditorPlugin({
    id: 'workbench-lifecycle-fixture',
    name: 'Workbench lifecycle fixture',
    contributes: {
      workbenchViews: ['retained', 'ordinary'].map((id) => ({
        id,
        label: id,
        keepAlive: id === 'retained',
        render: (_context, tab) => <View id={tab.instanceId!} />,
      })),
      canvasRenderers: [
        {
          id: 'file-fixture',
          docTypes: ['api'],
          render: () => <input aria-label="file content" />,
        },
      ],
    },
  });
  const tabs: TabState[] = [
    workbenchTab('retained', 'import'),
    workbenchTab('retained', 'export'),
    workbenchTab('ordinary'),
    {
      kind: 'file',
      fileId: 'file',
      fileName: 'File',
      filePath: '/file.api.json',
      docType: 'api',
      isDirty: false,
    },
  ];
  const props = {
    workspaceId: 'workbench-lifecycle',
    plugins: [plugin],
    tabs,
    persistenceAdapter: {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    },
  };
  return { props, tabs, mount, unmount, resolveRead };
}

describe('AppShell retained workbench tabs', () => {
  it('keeps an open workbench draft and in-flight read when switching to a file', async () => {
    const { props, tabs, mount, unmount, resolveRead } = fixture();
    const { rerender } = render(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'import draft' }), {
      target: { value: 'chosen database and range' },
    });
    expect(mount.mock.calls).toEqual([['import']]);
    rerender(<AppShell {...props} activeTabId="file" />);
    expect(screen.getByRole('textbox', { name: 'file content' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'import draft' })).toBeNull();
    expect(screen.getByLabelText('import draft')).toHaveValue('chosen database and range');
    expect(unmount).not.toHaveBeenCalled();

    await act(async () => resolveRead.get('import')!('verified table result'));
    rerender(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    expect(screen.getByRole('textbox', { name: 'import draft' })).toHaveValue(
      'verified table result',
    );
    expect(mount.mock.calls).toEqual([['import']]);
    expect(unmount).not.toHaveBeenCalled();
  });

  it('keeps separate states for opened views and releases closed or replaced temporary tabs', () => {
    const { props, tabs, mount, unmount } = fixture();
    const { rerender } = render(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'import draft' }), {
      target: { value: 'import state' },
    });
    rerender(<AppShell {...props} activeTabId={tabs[1]!.fileId} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'export draft' }), {
      target: { value: 'export state' },
    });
    rerender(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    expect(screen.getByRole('textbox', { name: 'import draft' })).toHaveValue('import state');
    expect(screen.getByLabelText('export draft')).toHaveValue('export state');

    rerender(<AppShell {...props} tabs={tabs.slice(1)} activeTabId={tabs[1]!.fileId} />);
    expect(screen.queryByLabelText('import draft')).toBeNull();
    expect(unmount.mock.calls).toContainEqual(['import']);
    rerender(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    expect(screen.getByRole('textbox', { name: 'import draft' })).toHaveValue('');
    expect(mount.mock.calls.filter(([id]) => id === 'import')).toHaveLength(2);
  });

  it('cleans up on project changes and contribution removal and leaves ordinary views unchanged', () => {
    const { props, tabs, mount, unmount } = fixture();
    const { rerender } = render(<AppShell {...props} activeTabId={tabs[2]!.fileId} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'ordinary draft' }), {
      target: { value: 'ordinary state' },
    });
    rerender(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    expect(screen.queryByLabelText('ordinary draft')).toBeNull();
    expect(unmount.mock.calls).toContainEqual(['ordinary']);
    fireEvent.change(screen.getByRole('textbox', { name: 'import draft' }), {
      target: { value: 'old project' },
    });
    rerender(<AppShell {...props} workspaceId="another-project" activeTabId={tabs[0]!.fileId} />);
    expect(screen.getByRole('textbox', { name: 'import draft' })).toHaveValue('');
    expect(unmount.mock.calls).toContainEqual(['import']);
    rerender(<AppShell {...props} workspaceId="another-project" activeTabId="file" plugins={[]} />);
    expect(screen.queryByLabelText('import draft')).toBeNull();
    expect(unmount.mock.calls.filter(([id]) => id === 'import')).toHaveLength(2);
    expect(mount.mock.calls.filter(([id]) => id === 'export')).toHaveLength(0);
  });

  it('hides retained controlled and confirmation dialogs with their tab', async () => {
    const { props, tabs } = fixture();
    const { rerender } = render(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    fireEvent.click(screen.getByRole('button', { name: 'import preview' }));
    fireEvent.click(screen.getByRole('button', { name: 'import confirm' }));
    await screen.findByText('confirm content');
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));
    for (const dialog of screen.getAllByRole('dialog')) {
      expect(dialog.closest('[data-workbench-tab]')).toHaveAttribute(
        'data-workbench-tab',
        tabs[0]!.fileId,
      );
    }
    rerender(<AppShell {...props} activeTabId="file" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('confirm content')).not.toBeVisible();
    expect(screen.getByText('import preview content')).not.toBeVisible();
    rerender(<AppShell {...props} activeTabId={tabs[0]!.fileId} />);
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    rerender(<AppShell {...props} tabs={tabs.slice(1)} activeTabId="file" />);
    expect(screen.queryByText('confirm content')).toBeNull();
    expect(screen.queryByText('import preview content')).toBeNull();
  });
});
