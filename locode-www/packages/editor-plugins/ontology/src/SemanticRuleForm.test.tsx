import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SemanticRuleForm } from './SemanticRuleForm';

describe('semantic rule write protection', () => {
  it('edits an existing precondition while retaining messages and effects', () => {
    const onChange = vi.fn();
    const action = {
      id: 'submit',
      preconditions: [{ expression: 'a', message: '业务条件', 'x-keep': 1 }],
      effects: [{ kind: 'state', to: 'submitted' }],
    };
    render(
      <SemanticRuleForm
        model={{ actions: [action] }}
        collection="actions"
        index={0}
        readOnly={false}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByText('前置条件 · 1'));
    fireEvent.change(screen.getByLabelText('前置条件 1'), { target: { value: 'b' } });
    expect(onChange).toHaveBeenCalledWith({
      actions: [{ ...action, preconditions: [{ ...action.preconditions[0], expression: 'b' }] }],
    });
  });
  it('blocks read-only changes even when an event is dispatched programmatically', () => {
    const onChange = vi.fn();
    render(
      <SemanticRuleForm
        model={{ policies: [{ id: 'p', condition: 'a' }] }}
        collection="policies"
        index={0}
        readOnly
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText('权限条件表达式'), { target: { value: 'true' } });
    expect(onChange).not.toHaveBeenCalled();
  });
  it('retains malformed rows instead of editing a shifted index', () => {
    const onChange = vi.fn();
    render(
      <SemanticRuleForm
        model={{ actions: [null, { id: 'a' }] }}
        collection="actions"
        index={0}
        readOnly={false}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('保留原文');
    expect(screen.queryByLabelText('动作名称')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});
