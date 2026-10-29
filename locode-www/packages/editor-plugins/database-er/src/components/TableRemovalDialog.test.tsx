import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TableRemovalDialog } from './TableRemovalDialog';
import { StrictMode } from 'react';

afterEach(cleanup);
function fixture(overrides: Partial<React.ComponentProps<typeof TableRemovalDialog>> = {}) {
  const props = {
    tableName: 'TEST_TABLE',
    preview: vi.fn(async () => ({ fingerprint: 'confirmed-version' })),
    remove: vi.fn(async () => {}),
    removeFromDesign: vi.fn(async () => {}),
    onClose: vi.fn(),
    ...overrides,
  };
  render(
    <StrictMode>
      <TableRemovalDialog {...props} />
    </StrictMode>,
  );
  return props;
}

describe('table removal confirmation', () => {
  it('loads only one preview and cancel never submits deletion', async () => {
    const f = fixture();
    await waitFor(() => expect(screen.getByRole('button', { name: '彻底删除' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '取 消' }));
    expect(f.onClose).toHaveBeenCalledOnce();
    expect(f.preview).toHaveBeenCalledOnce();
    expect(f.remove).not.toHaveBeenCalled();
  });

  it('sends exactly the reviewed fingerprint and closes only after completion', async () => {
    let complete!: () => void;
    const remove = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    const f = fixture({ remove });
    const button = screen.getByRole('button', { name: '彻底删除' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(button);
    expect(remove).toHaveBeenCalledExactlyOnceWith('confirmed-version');
    expect(f.onClose).not.toHaveBeenCalled();
    complete();
    await waitFor(() => expect(f.onClose).toHaveBeenCalledOnce());
  });

  it('blocks shared records with other references and offers a local removal', async () => {
    const f = fixture({
      preview: vi.fn(async () => ({ fingerprint: 'fp', blockedReason: '另一个设计文件正在引用' })),
    });
    await screen.findByText('另一个设计文件正在引用');
    expect(screen.getByRole('button', { name: '彻底删除' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '仅移出当前设计' }));
    await waitFor(() => expect(f.removeFromDesign).toHaveBeenCalledOnce());
    expect(f.remove).not.toHaveBeenCalled();
  });

  it('does not automatically retry failed reads or replay uncertain deletion', async () => {
    const preview = vi
      .fn()
      .mockRejectedValueOnce(new Error('读取失败'))
      .mockResolvedValue({ fingerprint: 'fresh' });
    const remove = vi.fn().mockRejectedValue(new Error('结果未知'));
    const f = fixture({ preview, remove });
    await screen.findByText('读取失败');
    expect(preview).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: '重 试' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '彻底删除' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '彻底删除' }));
    await screen.findByText('结果未知');
    expect(remove).toHaveBeenCalledExactlyOnceWith('fresh');
    expect(preview).toHaveBeenCalledTimes(2);
    expect(f.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '彻底删除' })).toBeDisabled();
  });
});
