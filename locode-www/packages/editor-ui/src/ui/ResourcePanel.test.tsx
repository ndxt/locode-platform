import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ResourcePanel } from './ResourcePanel';

describe('ResourcePanel context menu', () => {
  it.each(['grid', 'list'])('opens actions on right click in %s view', async (view) => {
    const execute = vi.fn(async (command: string) =>
      command === 'locode.projectFiles.loadLibrary'
        ? { folderId: 'root' }
        : [{ fileId: 'doc-1', fileName: '申请表.docx', fileSize: 1024 }],
    );
    const { container } = render(<ResourcePanel resourceCommandExecutor={execute} />);
    await screen.findByText('申请表.docx');
    if (view === 'list') fireEvent.click(screen.getByRole('button', { name: '列表视图' }));
    expect(screen.queryByLabelText(/更多操作/)).toBeNull();
    fireEvent.contextMenu(screen.getByText('申请表.docx'), { clientX: 1000, clientY: 700 });
    const menu = await screen.findByRole('menu');
    expect(container.contains(menu)).toBe(false);
    expect(screen.getByRole('menuitem', { name: '下载' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: '修改' }));
    expect(await screen.findByRole('dialog', { name: '修改文件' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });
});
