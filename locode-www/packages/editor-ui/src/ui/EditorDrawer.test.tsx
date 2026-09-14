import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EditorDrawer } from './EditorDrawer';
it('shares resize, tabs and close while leaving domain state to the caller', () => {
  const onHeightChange = vi.fn();
  const onClose = vi.fn();
  const onTabChange = vi.fn();
  render(
    <EditorDrawer
      title="订单"
      initialHeight={350}
      onHeightChange={onHeightChange}
      onClose={onClose}
      tabs={[
        { id: 'fields', label: '字段' },
        { id: 'data', label: '数据' },
      ]}
      activeTab="fields"
      onTabChange={onTabChange}
    >
      <input defaultValue="尚未保存的字段" />
    </EditorDrawer>,
  );
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowUp' });
  expect(onHeightChange).toHaveBeenLastCalledWith(374);
  expect(screen.getByDisplayValue('尚未保存的字段')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: '数据' }));
  expect(onTabChange).toHaveBeenCalledWith('data');
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(onClose).toHaveBeenCalledOnce();
});
