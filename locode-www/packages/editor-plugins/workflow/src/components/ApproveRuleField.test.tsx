import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApproveRuleField } from './ApproveRuleField';

afterEach(cleanup);

describe('approval repeat-review controls', () => {
  it('keeps authored parameter values and rule extensions when changing only the mode', () => {
    const onChange = vi.fn();
    const original = {
      mode: 'W',
      param: ' 2 ',
      urge: { dailyLimit: '3', channel: 'custom' },
      custom: [1],
    };
    render(<ApproveRuleField value={original} onChange={onChange} />);
    expect(screen.getByRole('switch', { name: '审批规则' })).toBeChecked();
    fireEvent.change(screen.getByRole('combobox', { name: /审批方式/ }), {
      target: { value: 'L' },
    });
    expect(onChange).toHaveBeenLastCalledWith({ ...original, mode: 'L' });
  });
  it('explains strict list handling for L without offering dedup or changing authored values', () => {
    const onChange = vi.fn();
    render(
      <ApproveRuleField value={{ mode: 'L', param: 'A,B,A', dedup: true }} onChange={onChange} />,
    );
    expect(screen.queryByRole('checkbox', { name: /同人自动去重/ })).toBeNull();
    expect(screen.getByText(/发起人和已审批人员也需办理/)).toBeTruthy();
    expect(screen.getByText(/拒绝按配置处理，后续人员不再审批/)).toBeTruthy();
    expect(screen.getByText(/A→B→A/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('preserves repeated ordered user codes and explains runtime adjacent merging', () => {
    const onChange = vi.fn();
    render(<ApproveRuleField value={{ mode: 'L', param: 'A,B,A' }} onChange={onChange} />);
    const input = screen.getByRole('textbox', { name: '有序人员代码' });
    expect(input).toHaveValue('A,B,A');
    fireEvent.change(input, { target: { value: 'A,A,B,A' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ mode: 'L', param: 'A,A,B,A' }),
    );
    expect(screen.getByText(/相邻同人自动合并，隔轮重复保留/)).toBeTruthy();
  });

  it.each(['S', 'O', 'W', 'F'])(
    'defaults %s to dedup and preserves an explicit opt-out',
    (mode) => {
      const onChange = vi.fn();
      const view = render(<ApproveRuleField value={{ mode }} onChange={onChange} />);
      const checkbox = screen.getByRole('checkbox', { name: /同人自动去重/ });
      expect(checkbox).toBeChecked();
      fireEvent.click(checkbox);
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ mode, dedup: false }));
      view.rerender(<ApproveRuleField value={{ mode, dedup: false }} onChange={onChange} />);
      expect(checkbox).not.toBeChecked();
    },
  );
});
