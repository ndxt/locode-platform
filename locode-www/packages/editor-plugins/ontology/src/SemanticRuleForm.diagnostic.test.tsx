import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SemanticRuleForm } from './SemanticRuleForm';
import { DiagnosticFocusProvider, inspectorDiagnosticFocus } from './DiagnosticFocus';

describe('semantic rule diagnostic navigation', () => {
  it('opens the parameter section, marks only the matching field and reopens it on another locate', () => {
    const model = {
      actions: [
        { id: 'submit', parameters: [{ id: 'amount', type: 'invalid', description: '输入' }] },
      ],
    };
    const onChange = vi.fn();
    const view = (sequence: number) => (
      <DiagnosticFocusProvider
        value={inspectorDiagnosticFocus(
          {
            target: 'actions:0',
            path: '$.actions[0].parameters[0].type',
            code: 'ONT-SCH-101',
            message: '参数类型不在允许的类型中',
            sequence,
          },
          'actions:0',
          model,
        )}
      >
        <SemanticRuleForm
          model={model}
          collection="actions"
          index={0}
          readOnly={false}
          onChange={onChange}
        />
      </DiagnosticFocusProvider>
    );
    const { container, rerender } = render(view(1));
    const parameterHeader = screen.getByRole('button', { name: /参数 · 1/ });
    expect(parameterHeader.getAttribute('aria-expanded')).toBe('true');
    const marked = container.querySelectorAll('.ontology-diagnostic-target');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.getAttribute('data-ontology-field')).toBe('parameters[0].type');
    expect(screen.getByRole('alert').textContent).toContain('参数类型不在允许的类型中');

    const description = container.querySelector(
      '[data-ontology-field="parameters[0].description"] input',
    ) as HTMLInputElement;
    fireEvent.change(description, { target: { value: '未提交的输入' } });
    fireEvent.click(parameterHeader);
    expect(parameterHeader.getAttribute('aria-expanded')).toBe('false');
    rerender(view(1));
    expect(parameterHeader.getAttribute('aria-expanded')).toBe('false');
    rerender(view(2));
    expect(parameterHeader.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-ontology-field="parameters[0].description"] input')).toBe(
      description,
    );
    expect(description.value).toBe('未提交的输入');
  });
});
