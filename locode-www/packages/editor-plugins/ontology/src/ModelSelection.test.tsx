import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ModelGraph } from './ModelGraph';

describe('object canvas selection', () => {
  it('keeps Shift selection and protects referenced objects on delete', () => {
    const onChange = vi.fn();
    const { container } = render(
      <ModelGraph
        value={{
          objects: [
            { id: 'first', displayName: '第一个', properties: [] },
            { id: 'second', displayName: '第二个', properties: [] },
          ],
          actions: [{ target: 'first' }],
        }}
        readOnly={false}
        onChange={onChange}
        onEdit={() => {}}
      />,
    );
    const first = container.querySelector('[data-id="objects:0"]')!;
    const second = container.querySelector('[data-id="objects:1"]')!;
    fireEvent.pointerDown(first);
    fireEvent.click(first);
    fireEvent.pointerDown(second);
    fireEvent.click(second, { shiftKey: true });
    expect(first.classList.contains('selected')).toBe(true);
    expect(second.classList.contains('selected')).toBe(true);
    fireEvent.pointerDown(second);
    fireEvent.click(second, { shiftKey: true });
    expect(first.classList.contains('selected')).toBe(true);
    expect(second.classList.contains('selected')).toBe(false);
    fireEvent.pointerDown(second);
    fireEvent.click(second, { shiftKey: true });
    fireEvent.click(screen.getByText('删除选中定义'));
    expect(screen.getByRole('alert').textContent).toContain('引用');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText('业务对象逻辑画布'), { key: 'Escape' });
    expect(first.classList.contains('selected')).toBe(false);
    expect(second.classList.contains('selected')).toBe(false);
  });
});
