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
