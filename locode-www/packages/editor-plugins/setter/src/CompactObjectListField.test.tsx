import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ContractPropSetterColumn } from '@shenbi/schema';
import { CompactObjectListField } from './CompactObjectListField';

function dispatchGlobalPointerEvent(
  type: 'pointermove' | 'pointerup' | 'pointercancel',
  init: MouseEventInit = {},
) {
  act(() => {
    window.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  });
}

const columns: ContractPropSetterColumn[] = [
  { key: 'label', label: '标签', prop: { type: 'string', default: '' } },
  { key: 'value', label: '值', prop: { type: 'string', default: '' } },
  {
    key: 'width',
    label: '宽度',
    placement: 'advanced',
    summary: { prefix: 'w:' },
    prop: { type: 'number', description: '项目宽度。' },
  },
  {
    key: 'disabled',
    label: '禁用',
    placement: 'advanced',
    summary: true,
    prop: { type: 'boolean', default: false },
  },
];

describe('CompactObjectListField', () => {
  it('支持新增、编辑主字段、展开高级项和摘要显示', () => {
    const onChange = vi.fn();
    render(
      <CompactObjectListField
        label="OPTIONS"
        rows={[{ label: '选项A', value: 'a', width: 120, disabled: true }]}
        columns={columns}
        rowTemplate={{ label: '选项', value: 'option' }}
        rowTitleKey="label"
        rowKeyField="value"
        addLabel="新增选项"
        onChange={onChange}
      />,
    );

    expect(screen.getByText('w:120')).toBeInTheDocument();
    expect(screen.getByText('禁用')).toBeInTheDocument();

    const labelInput = screen.getByLabelText('选项A 标签');
    expect(labelInput).toHaveClass('w-full', 'max-w-full', 'outline-none');
    fireEvent.change(labelInput, { target: { value: '选项B' } });
    fireEvent.blur(labelInput);
    expect(onChange.mock.calls.at(-1)?.[0][0]).toEqual(expect.objectContaining({ label: '选项B' }));

    fireEvent.click(screen.getByRole('button', { name: '展开选项A高级配置' }));
    expect(screen.getByTitle('width')).toBeInTheDocument();
    expect(screen.getByTitle('项目宽度。')).toBeInTheDocument();

    const widthInput = screen.getByLabelText('选项A 宽度');
    fireEvent.change(widthInput, { target: { value: '160' } });
    fireEvent.blur(widthInput);
    expect(onChange.mock.calls.at(-1)?.[0][0]).toEqual(expect.objectContaining({ width: 160 }));

    fireEvent.click(screen.getByRole('button', { name: '新增选项' }));
    expect(onChange.mock.calls.at(-1)?.[0][1]).toEqual(
      expect.objectContaining({ label: '选项', value: 'option2' }),
    );
  });

  it('删除前使用内部确认并且同一时间只展开一行', () => {
    const onChange = vi.fn();
    render(
      <CompactObjectListField
        label="OPTIONS"
        rows={[
          { label: '选项A', value: 'a' },
          { label: '选项B', value: 'b' },
        ]}
        columns={columns}
        rowTitleKey="label"
        testIdPrefix="options"
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '展开选项A高级配置' }));
    expect(screen.getByLabelText('选项A 宽度')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '展开选项B高级配置' }));
    expect(screen.queryByLabelText('选项A 宽度')).not.toBeInTheDocument();
    expect(screen.getByLabelText('选项B 宽度')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '删除选项A' }));
    expect(screen.getByText('确定删除选项A吗？')).toBeInTheDocument();
    expect(screen.queryByLabelText('选项B 宽度')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('cancel-options-0'));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '删除选项A' }));
    fireEvent.click(screen.getByTestId('confirm-options-0'));
    expect(onChange).toHaveBeenCalledWith([{ label: '选项B', value: 'b' }]);
  });

  it('使用 pointer 拖拽排序并显示稳定插入线', () => {
    const onChange = vi.fn();
    render(
      <CompactObjectListField
        label="OPTIONS"
        rows={[
          { label: '选项A', value: 'a' },
          { label: '选项B', value: 'b' },
          { label: '选项C', value: 'c' },
        ]}
        columns={columns}
        rowTitleKey="label"
        testIdPrefix="options"
        onChange={onChange}
      />,
    );

    [0, 1, 2].forEach((index) => {
      vi.spyOn(screen.getByTestId(`options-row-${index}`), 'getBoundingClientRect').mockReturnValue(
        {
          top: index * 20,
          bottom: index * 20 + 20,
          left: 0,
          right: 100,
          width: 100,
          height: 20,
          x: 0,
          y: index * 20,
          toJSON: () => ({}),
        } as DOMRect,
      );
    });

    const dragHandle = screen.getByTestId('options-drag-2');
    expect(dragHandle).not.toHaveAttribute('draggable');

    fireEvent.pointerDown(dragHandle, { button: 0, pointerId: 1 });
    dispatchGlobalPointerEvent('pointermove', { clientY: 2 });
    expect(screen.getByTestId('options-drop-indicator')).toHaveAttribute(
      'data-drop-position',
      'before',
    );
    expect(document.body.style.cursor).toBe('grabbing');

    dispatchGlobalPointerEvent('pointerup', { clientY: 2 });
    expect(
      onChange.mock.calls.at(-1)?.[0].map((row: Record<string, unknown>) => row.value),
    ).toEqual(['c', 'a', 'b']);
  });
});
