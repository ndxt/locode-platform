import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FreeInput, FreeTextArea } from './free-text';

// The host tree re-renders these inputs on every keystroke (the panel is
// pushed through store.setInspector / store.setPanel); a controlled value
// would then be written back into the DOM mid-composition and abort Chinese
// IME. jsdom cannot run a real IME, so the behavioural equivalent is asserted:
// an external value change must never touch the DOM while the box is focused,
// and must reach it once the user has left the field.
describe('free-text inputs for host-rendered panels', () => {
  it('reports every keystroke and never rewrites a focused box', () => {
    const onChange = vi.fn();
    const { rerender } = render(<FreeInput aria-label="名称" value="中" onChange={onChange} />);
    const box = screen.getByLabelText('名称') as HTMLInputElement;
    box.focus();
    fireEvent.change(box, { target: { value: '中zhong' } });
    expect(onChange).toHaveBeenCalledWith('中zhong');
    // The host adopts the value and re-renders while the user keeps composing.
    rerender(<FreeInput aria-label="名称" value="中zhong" onChange={onChange} />);
    expect(box.value).toBe('中zhong');
    // A stale external value arriving mid-focus must not clobber the DOM.
    rerender(<FreeInput aria-label="名称" value="旧值" onChange={onChange} />);
    expect(box.value).toBe('中zhong');
  });

  it('syncs external value changes into an unfocused box', () => {
    const onChange = vi.fn();
    const { rerender } = render(<FreeInput aria-label="名称" value="初始" onChange={onChange} />);
    const box = screen.getByLabelText('名称') as HTMLInputElement;
    expect(box.value).toBe('初始');
    // Sibling deletion / JSON-view edits / batch repairs change the value
    // while the user is elsewhere; the box must catch up.
    rerender(<FreeInput aria-label="名称" value="外部新值" onChange={onChange} />);
    expect(box.value).toBe('外部新值');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps the textarea equally safe and synced', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FreeTextArea aria-label="说明" value="说明一" onChange={onChange} />,
    );
    const box = screen.getByLabelText('说明') as HTMLTextAreaElement;
    box.focus();
    fireEvent.change(box, { target: { value: '说明一zhong' } });
    rerender(<FreeTextArea aria-label="说明" value="说明一zhong" onChange={onChange} />);
    expect(box.value).toBe('说明一zhong');
    box.blur();
    rerender(<FreeTextArea aria-label="说明" value="说明二" onChange={onChange} />);
    expect(box.value).toBe('说明二');
  });
});
