import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentActionForm } from './AgentActionForm';
import type { AgentFormObject } from '@shenbi/schema';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;
afterEach(cleanup);

it('explains a fixed-width digit constraint and keeps leading zeroes in the edited value', () => {
  const onChange = vi.fn();
  render(
    <AgentActionForm
      inputSchema={{
        type: 'object',
        properties: { code: { title: '编码', type: 'string', pattern: '^[0-9]{6}$' } },
        required: ['code'],
      }}
      values={{ code: 'A12345' }}
      onChange={onChange}
    />,
  );
  const input = screen.getByRole('textbox', { name: 'code' });
  expect(input).toHaveAttribute('inputmode', 'numeric');
  expect(screen.getByRole('alert')).toHaveTextContent('请输入 6 位半角数字（0–9）');
  fireEvent.change(input, { target: { value: '000123' } });
  expect(onChange).toHaveBeenCalledWith({ code: '000123' });
});

it('changes conditional missing fields without losing known values and renders a real upload control', () => {
  const inputSchema = {
    type: 'object',
    properties: {
      category: { type: 'string', enum: ['ordinary', 'expense'] },
      proof: { type: 'string', format: 'locode-file-id', title: '凭证' },
      note: { type: 'string' },
    },
    required: ['category'],
    if: { properties: { category: { const: 'expense' } }, required: ['category'] },
    then: { required: ['proof'] },
  };
  const { rerender } = render(
    <AgentActionForm
      inputSchema={inputSchema}
      values={{ category: 'ordinary', note: '保留用途' }}
      onChange={vi.fn()}
    />,
  );
  expect(screen.queryByText('上传凭证')).not.toBeInTheDocument();
  rerender(
    <AgentActionForm
      inputSchema={inputSchema}
      values={{ category: 'expense', note: '保留用途' }}
      onChange={vi.fn()}
    />,
  );
  expect(screen.getByText('上传凭证')).toBeInTheDocument();
  expect(screen.getByText('保留用途')).toBeInTheDocument();
  expect(document.querySelector('input[type="file"]')).toBeTruthy();
});

it('shows query labels for duplicate names while keeping real object IDs as parameter values', () => {
  const changes = vi.fn();
  function Host() {
    const [values, setValues] = useState<AgentFormObject>({ note: '保留说明' });
    return (
      <AgentActionForm
        inputSchema={{
          type: 'object',
          properties: {
            projectId: { type: 'string', enum: ['P1', 'P2'], title: '项目' },
            note: { type: 'string', title: '说明' },
          },
          required: ['projectId'],
        }}
        parameterOptions={{
          projectId: [
            { value: 'P1', label: '同名项目 / 一部 [P1]' },
            { value: 'P2', label: '同名项目 / 二部 [P2]' },
          ],
        }}
        values={values}
        onChange={(next) => {
          changes(next);
          setValues(next);
        }}
      />
    );
  }
  render(<Host />);
  expect(screen.queryByLabelText('note')).not.toBeInTheDocument();
  fireEvent.mouseDown(screen.getByLabelText('projectId'));
  fireEvent.click(screen.getByText('同名项目 / 二部 [P2]'));
  expect(changes).toHaveBeenLastCalledWith({ note: '保留说明', projectId: 'P2' });
  expect(screen.queryByText(/确认选择|保存选择/)).not.toBeInTheDocument();
});
const schema = {
  type: 'object',
  properties: {
    purpose: { type: 'string', title: '用途' },
    lines: {
      type: 'array',
      title: '明细',
      items: { type: 'object', properties: { product: { type: 'string', title: '产品' } } },
    },
  },
};
describe('trusted assistant form', () => {
  it('edits header and details as data without automatically saving or executing', () => {
    const save = vi.fn();
    const spy = vi.fn();
    function Host() {
      const [values, setValues] = useState<AgentFormObject>({
        purpose: '=fetch("/never")',
        lines: [{ product: '柴油' }],
      });
      return (
        <AgentActionForm
          inputSchema={schema}
          values={values}
          onChange={(v) => {
            spy(v);
            setValues(v);
          }}
        />
      );
    }
    render(<Host />);
    fireEvent.click(screen.getByText('修改用途'));
    fireEvent.click(screen.getByText('修改明细'));
    expect(screen.getByLabelText('purpose')).toHaveValue('=fetch("/never")');
    fireEvent.change(screen.getByLabelText('purpose'), { target: { value: '设备保养' } });
    fireEvent.click(screen.getByText('新增明细'));
    fireEvent.change(screen.getByLabelText('lines.1.product'), { target: { value: '汽油' } });
    expect(spy.mock.lastCall?.[0]).toEqual({
      purpose: '设备保养',
      lines: [{ product: '柴油' }, { product: '汽油' }],
    });
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByText('保存办理草稿')).not.toBeInTheDocument();
    expect(screen.queryByText('提交业务')).not.toBeInTheDocument();
  });
  it('falls back for executable/unknown schema and does not render its controls', () => {
    const open = vi.fn();
    render(
      <AgentActionForm
        inputSchema={{ ...schema, watcher: 'send()' }}
        values={{}}
        onChange={vi.fn()}
        onOpenBusinessPage={open}
      />,
    );
    expect(screen.queryByLabelText('purpose')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('打开业务页面'));
    expect(open).toHaveBeenCalledOnce();
  });
  it('keeps explicit null distinct from clearing an optional field', () => {
    const change = vi.fn();
    render(
      <AgentActionForm
        inputSchema={{ type: 'object', properties: { note: { type: ['string', 'null'] } } }}
        values={{ note: '内容' }}
        onChange={change}
      />,
    );
    fireEvent.click(screen.getByText('修改note'));
    fireEvent.click(screen.getByText('设为空值'));
    expect(change).toHaveBeenLastCalledWith({ note: null });
    fireEvent.click(screen.getByText('清除此项'));
    expect(change).toHaveBeenLastCalledWith({});
  });
});

it('only asks for the missing leave category and preserves known date and duration', () => {
  const schema = {
    type: 'object',
    properties: {
      date: { type: 'string', format: 'date', title: '日期' },
      days: { type: 'number', title: '时长' },
      kind: { type: 'string', title: '类别', enum: ['年假', '事假'] },
    },
    required: ['date', 'days', 'kind'],
  };
  render(
    <AgentActionForm
      inputSchema={schema}
      values={{ date: '2026-09-21', days: 1 }}
      onChange={vi.fn()}
    />,
  );
  expect(screen.queryByLabelText('date')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('days')).not.toBeInTheDocument();
  expect(screen.getByLabelText('kind')).toBeInTheDocument();
  expect(screen.getByText('2026-09-21')).toBeInTheDocument();
});

describe('date and time parameters', () => {
  const inputSchema = {
    type: 'object',
    properties: {
      start: { type: 'string', format: 'date-time', title: '开始时间' },
    },
    required: ['start'],
  };

  it('provides a date and time picker without inventing a date for an empty parameter', () => {
    const change = vi.fn();
    render(<AgentActionForm inputSchema={inputSchema} values={{}} onChange={change} />);
    const input = screen.getByLabelText('start');
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('type', 'datetime-local');
    expect(input).toHaveAttribute('step', '1');
    expect(input).not.toHaveAttribute('placeholder', expect.stringContaining('2026-09-20'));
    expect(change).not.toHaveBeenCalled();
  });

  it('preserves the business date and timezone when displaying and editing a known time', () => {
    const change = vi.fn();
    render(
      <AgentActionForm
        inputSchema={inputSchema}
        values={{ start: '2026-10-23T00:15:00+14:00' }}
        onChange={change}
      />,
    );
    expect(screen.getByText('2026-10-23 00:15:00 +14:00')).toBeInTheDocument();
    fireEvent.click(screen.getByText('修改开始时间'));
    const input = screen.getByLabelText('start');
    expect(input).toHaveValue('2026-10-23T00:15');
    fireEvent.change(input, { target: { value: '2026-10-23T18:00' } });
    expect(change).toHaveBeenLastCalledWith({ start: '2026-10-23T18:00:00+14:00' });
  });

  it('preserves an offset time that falls inside the browser timezone DST gap', () => {
    const change = vi.fn();
    render(
      <AgentActionForm
        inputSchema={inputSchema}
        values={{ start: '2026-03-08T02:30:00+08:00' }}
        onChange={change}
      />,
    );
    fireEvent.click(screen.getByText('修改开始时间'));
    const input = screen.getByLabelText('start');
    expect(input).toHaveValue('2026-03-08T02:30');
    expect(change).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '2026-03-08T02:45:12.125' } });
    expect(change).toHaveBeenLastCalledWith({ start: '2026-03-08T02:45:12.125+08:00' });
  });

  it.each(['2026-01-23 18:00:00', '2026-07-23 18:00:00'])(
    'uses the selected local date offset for a previously empty parameter: %s',
    (text) => {
      const change = vi.fn();
      render(<AgentActionForm inputSchema={inputSchema} values={{}} onChange={change} />);
      const input = screen.getByLabelText('start');
      fireEvent.change(input, { target: { value: text.replace(' ', 'T') } });
      const offsetMinutes = -new Date(text.replace(' ', 'T')).getTimezoneOffset();
      const offset = `${offsetMinutes >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(offsetMinutes) / 60)).padStart(2, '0')}:${String(Math.abs(offsetMinutes) % 60).padStart(2, '0')}`;
      expect(change).toHaveBeenLastCalledWith({ start: text.replace(' ', 'T') + offset });
    },
  );
});

describe('enum field captions', () => {
  it.each([
    ['选项类型：A=选项甲（说明一）；B=选项乙（说明二）', '选项类型'],
    ['Option type: A=option alpha; B=option beta', 'Option type'],
  ])('keeps the caption separate from the first enum option in %s', (description, caption) => {
    const inputSchema = {
      type: 'object',
      properties: {
        body: {
          type: 'object',
          properties: { optionType: { type: 'string', enum: ['A', 'B'], description } },
          required: ['optionType'],
        },
      },
      required: ['body'],
    };
    const original = structuredClone(inputSchema);
    const change = vi.fn();
    render(
      <AgentActionForm
        inputSchema={inputSchema}
        values={{ body: { optionType: 'B' } }}
        onChange={change}
      />,
    );
    expect(screen.getByText(caption, { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.queryByText(/A=/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('修改body'));
    expect(screen.getByText(`${caption} *`)).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();
    expect(inputSchema).toEqual(original);
  });

  it('preserves an explicit title over a description caption', () => {
    render(
      <AgentActionForm
        inputSchema={{
          type: 'object',
          properties: {
            optionType: {
              type: 'string',
              title: '自定义类别',
              description: '选项类型：A=选项甲；B=选项乙',
              enum: ['A', 'B'],
            },
          },
        }}
        values={{ optionType: 'B' }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('自定义类别', { selector: 'dt' })).toBeInTheDocument();
    expect(screen.queryByText('选项类型', { selector: 'dt' })).not.toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
  });
});

it('selects a batch with real labels and stable numeric IDs, showing the selected count', () => {
  const changes = vi.fn();
  function Host() {
    const [values, setValues] = useState<AgentFormObject>({ note: '保留' });
    return (
      <AgentActionForm
        inputSchema={{
          type: 'object',
          properties: {
            ids: {
              type: 'array',
              title: '对象',
              minItems: 1,
              maxItems: 2,
              uniqueItems: true,
              items: { type: 'integer', enum: [0, 2] },
            },
            note: { type: 'string' },
          },
          required: ['ids'],
        }}
        parameterOptions={{
          ids: [
            { value: 0, label: '同名 / 一部 [0]' },
            { value: 2, label: '同名 / 二部 [2]' },
          ],
        }}
        values={values}
        onChange={(next) => {
          changes(next);
          setValues(next);
        }}
      />
    );
  }
  const view = render(<Host />);
  fireEvent.mouseDown(screen.getByLabelText('ids'));
  fireEvent.click(screen.getByText('同名 / 一部 [0]'));
  fireEvent.click(screen.getByText('同名 / 二部 [2]'));
  expect(changes).toHaveBeenLastCalledWith({ note: '保留', ids: [0, 2] });
  expect(screen.getByText('已选择 2 项，最多 2 项')).toBeInTheDocument();
  view.unmount();
  render(
    <AgentActionForm
      inputSchema={{
        type: 'object',
        properties: {
          ids: { type: 'array', uniqueItems: true, items: { type: 'integer', enum: [0, 2] } },
        },
      }}
      parameterOptions={{
        ids: [
          { value: 0, label: '同名 / 一部 [0]' },
          { value: 2, label: '同名 / 二部 [2]' },
        ],
      }}
      values={{ ids: [0, 2] }}
      onChange={vi.fn()}
    />,
  );
  expect(screen.getByText('共 2 项')).toBeInTheDocument();
  expect(screen.getByText('同名 / 一部 [0]')).toBeInTheDocument();
  expect(screen.getByText('同名 / 二部 [2]')).toBeInTheDocument();
});

it('uses query labels for nested body IDs and preserves sibling parameters', () => {
  const change = vi.fn();
  render(
    <AgentActionForm
      inputSchema={{
        type: 'object',
        properties: {
          body: {
            type: 'object',
            properties: {
              productId: { type: 'string', enum: ['P1', 'P2'] },
              note: { type: 'string' },
            },
            required: ['productId'],
          },
        },
        required: ['body'],
      }}
      parameterOptions={{
        'body.productId': [
          { value: 'P1', label: 'Product / North [P1]' },
          { value: 'P2', label: 'Product / South [P2]' },
        ],
      }}
      values={{ body: { note: 'Keep this note' } }}
      onChange={change}
    />,
  );
  fireEvent.mouseDown(screen.getByLabelText('body.productId'));
  fireEvent.click(screen.getByText('Product / South [P2]'));
  expect(change).toHaveBeenLastCalledWith({ body: { note: 'Keep this note', productId: 'P2' } });
});
