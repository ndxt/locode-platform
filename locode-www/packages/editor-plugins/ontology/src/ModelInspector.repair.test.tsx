import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n/core';
import { ModelInspector, type ModelInspectorProps } from './ModelInspector';
import { inspectorDiagnosticFocus } from './DiagnosticFocus';
import type { ModelEntry } from './model-graph';

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});
const original = {
  objects: [{ id: 'record', properties: [] }],
  actions: [
    {
      id: 'recordApproval',
      displayName: '记录审批',
      target: 'record',
      implementation: {
        kind: 'gateway-node',
        gatewayFileId: 'file-original',
        nodeId: 'node_record',
        'x-note': { source: '需求分析原文' },
      },
      effects: [{ kind: 'draft-effect', 'x-keep': true }],
      'x-action': { preserved: true },
    },
    { id: 'notify', target: 'record', implementation: { kind: 'function', functionRef: 'notify' } },
  ],
};
const props = (): ModelInspectorProps => ({
  fileId: 'model-file',
  model: structuredClone(original),
  selected: 'actions:0',
  readOnly: false,
  onChange: vi.fn(),
  onCreate: vi.fn(),
  onEditFields: vi.fn(),
  onDialog: vi.fn(),
  onReveal: vi.fn(),
  onJSON: vi.fn(),
  onSave: vi.fn(async () => {}),
  beginEdit: vi.fn(),
  commitEdit: vi.fn(),
});
const json = () =>
  screen.getByRole('textbox', { name: 'implementation 属性 JSON' }) as HTMLTextAreaElement;

describe('inspector local property repair', () => {
  it('retains every original link and extension, applies once to the current action, and saves explicitly', async () => {
    const options = props();
    let current: ModelEntry = options.model;
    function Inspector() {
      const [model, setModel] = useState(current);
      return (
        <ModelInspector
          {...options}
          model={model}
          diagnostic={{
            target: 'actions:0',
            path: '$.actions[0].implementation.kind',
            code: 'ONT-IMPL-407',
            message: '原始诊断：实现类型待核对',
            sequence: 1,
          }}
          onChange={(value) => {
            current = value as ModelEntry;
            options.onChange(value);
            setModel(value as ModelEntry);
          }}
        />
      );
    }
    const { container } = render(<Inspector />);
    expect(
      container.querySelector('.ontology-diagnostic-target')?.getAttribute('data-ontology-field'),
    ).toBe('implementation');
    expect(screen.getByRole('alert').textContent).toContain('原始诊断：实现类型待核对');
    expect(JSON.parse(json().value)).toEqual(original.actions[0]!.implementation);
    const updated = {
      ...original.actions[0]!.implementation,
      kind: 'dde-api',
      optApiId: 'confirmed-api',
    };
    fireEvent.change(json(), { target: { value: JSON.stringify(updated, null, 2) } });
    expect(options.onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '保存当前文件' }).matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '应用修改' }));
    expect(options.onChange).toHaveBeenCalledTimes(1);
    expect(options.commitEdit).toHaveBeenCalledTimes(2);
    expect(current).toEqual({
      ...original,
      actions: [{ ...original.actions[0], implementation: updated }, original.actions[1]],
    });
    expect(options.onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '保存当前文件' }));
    await waitFor(() => expect(options.onSave).toHaveBeenCalledTimes(1));
  });

  it('keeps invalid or non-object JSON local, and cancellation does not dirty the document', () => {
    const options = props();
    render(<ModelInspector {...options} />);
    const input = json();
    for (const text of ['{ "kind": ', '[]', 'null']) {
      fireEvent.change(input, { target: { value: text } });
      fireEvent.click(screen.getByRole('button', { name: '应用修改' }));
      expect(screen.getByRole('alert')).toBeDefined();
      expect(options.onChange).not.toHaveBeenCalled();
      expect(input.value).toBe(text);
    }
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(JSON.parse(input.value)).toEqual(original.actions[0]!.implementation);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(options.onChange).not.toHaveBeenCalled();
  });

  it('retains unapplied IME text across rerenders and element switches without applying it to another action', async () => {
    const options = props();
    const { rerender } = render(<ModelInspector {...options} />);
    const input = json();
    const text = '{ "kind": "待核对的节点关联"';
    fireEvent.focus(input);
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: text } });
    rerender(<ModelInspector {...options} />);
    expect(json()).toBe(input);
    expect(input.value).toBe(text);
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(screen.getByRole('textbox', { name: 'implementation property JSON' })).toBe(input);
    expect(input.value).toBe(text);
    fireEvent.compositionEnd(input);
    fireEvent.blur(input);
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    rerender(<ModelInspector {...options} selected="actions:1" />);
    expect(JSON.parse(json().value)).toEqual(original.actions[1]!.implementation);
    expect(screen.getByRole('button', { name: '应用修改' }).matches(':disabled')).toBe(true);
    rerender(<ModelInspector {...options} selected="objects:0" />);
    rerender(<ModelInspector {...options} />);
    expect(json().value).toBe(text);
    expect(options.onChange).not.toHaveBeenCalled();
  });

  it('retains drafts but blocks stale application after an external edit or undo', () => {
    const options = props();
    const { rerender } = render(<ModelInspector {...options} />);
    const pending = JSON.stringify({ kind: 'function', functionRef: 'pending' });
    fireEvent.change(json(), { target: { value: pending } });
    const changed = structuredClone(original);
    changed.actions[0]!.implementation.nodeId = 'new_node';
    rerender(<ModelInspector {...options} model={changed} />);
    expect(json().value).toBe(pending);
    expect(screen.getByText(/当前属性已被其他编辑或撤销修改/)).toBeDefined();
    expect(screen.getByRole('button', { name: '应用修改' }).matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(JSON.parse(json().value).nodeId).toBe('new_node');
    expect(options.onChange).not.toHaveBeenCalled();
  });

  it('repairs other complex properties in place and leaves the rest of the action intact', () => {
    const options = props();
    render(
      <ModelInspector
        {...options}
        diagnostic={{
          target: 'actions:0',
          path: '$.actions[0].effects[0].kind',
          code: 'test',
          message: '修复效果',
          sequence: 1,
        }}
      />,
    );
    const local = screen.getByRole('textbox', { name: 'effects 属性 JSON' });
    fireEvent.change(local, { target: { value: '[{"kind":"documentation","x-keep":true}]' } });
    const section = local.closest('section')!;
    fireEvent.click(section.querySelector('button')!);
    expect(options.onChange).toHaveBeenCalledWith({
      ...original,
      actions: [
        { ...original.actions[0], effects: [{ kind: 'documentation', 'x-keep': true }] },
        original.actions[1],
      ],
    });
  });

  it('requires an explicit removal confirmation and disables every write in read-only mode', async () => {
    const options = props();
    const { rerender } = render(<ModelInspector {...options} />);
    fireEvent.click(screen.getByRole('button', { name: '移除实现追踪' }));
    expect(options.onChange).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: '移除属性' }));
    expect(options.onChange).toHaveBeenCalledTimes(1);
    expect(
      (options.onChange as ReturnType<typeof vi.fn>).mock.calls[0]![0].actions[0].implementation,
    ).toBeUndefined();
    rerender(<ModelInspector {...options} readOnly />);
    expect(json().matches(':disabled')).toBe(true);
    for (const name of ['应用修改', '保存当前文件', '移除实现追踪'])
      expect(screen.getByRole('button', { name }).matches(':disabled')).toBe(true);
  });

  it.each(['security', 'audit', 'idempotency'])(
    'repairs a valid %s container with unknown metadata at the highlighted owner and preserves form controls',
    (property) => {
      const options = props();
      const model = { actions: [{ id: 'a', [property]: { note: '保留原有说明' } }] };
      const { container } = render(
        <ModelInspector
          {...options}
          model={model}
          diagnostic={{
            target: 'actions:0',
            path: `$.actions[0].${property}`,
            code: 'ONT-IMPL-407',
            message: '技术元数据待核对',
            sequence: 1,
            source: { details: ['未知技术属性 note，已保留', '风险说明尚待完善'] },
          }}
        />,
      );
      const highlighted = container.querySelector('.ontology-diagnostic-target')!;
      expect(highlighted.getAttribute('data-ontology-field')).toBe(property);
      const local = screen.getByRole('textbox', { name: `${property} 属性 JSON` });
      expect(highlighted.contains(local)).toBe(true);
      expect(screen.getByText('详细原因')).toBeDefined();
      fireEvent.click(screen.getByText('详细原因'));
      expect(screen.getByText('未知技术属性 note，已保留')).toBeDefined();
      expect((local as HTMLTextAreaElement).value).toContain('保留原有说明');
      expect(options.onChange).not.toHaveBeenCalled();
    },
  );

  it('maps malformed container diagnostics to a local JSON editor rather than a dead-end form', () => {
    const model = { actions: [{ id: 'a', security: 'malformed' }] };
    expect(
      inspectorDiagnosticFocus(
        {
          target: 'actions:0',
          path: '$.actions[0].security.risk',
          code: 'schema',
          message: '类型无效',
          sequence: 1,
        },
        'actions:0',
        model,
      )?.field,
    ).toBe('$advanced');
    render(
      <ModelInspector
        {...props()}
        model={model}
        diagnostic={{
          target: 'actions:0',
          path: '$.actions[0].security.risk',
          code: 'schema',
          message: '类型无效',
          sequence: 1,
        }}
      />,
    );
    expect(
      (screen.getByRole('textbox', { name: 'security 属性 JSON' }) as HTMLTextAreaElement).value,
    ).toBe('"malformed"');
  });
});
