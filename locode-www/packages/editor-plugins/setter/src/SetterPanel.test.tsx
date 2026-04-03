import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { buttonContract, formItemContract, tableContract } from '@shenbi/schema';
import { VariableSelectInput } from '@shenbi/expression-input';
import { SetterPanel } from './SetterPanel';

describe('SetterPanel/Props contract-driven controls', () => {
  it('boolean 属性使用 checkbox 并回写布尔值', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-1',
      component: 'Button',
      props: { disabled: false },
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const checkbox = screen.getByLabelText('disabled') as HTMLInputElement;
    expect(checkbox.type).toBe('checkbox');
    expect(checkbox.checked).toBe(false);

    fireEvent.click(checkbox);
    expect(onPatchProps).toHaveBeenCalledWith({ disabled: true });
  });

  it('enum 属性使用 select 并回写枚举值', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-2',
      component: 'Button',
      props: { type: 'default' },
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const typeSelect = screen.getByLabelText('type') as HTMLSelectElement;
    fireEvent.change(typeSelect, { target: { value: 'link' } });

    expect(onPatchProps).toHaveBeenCalledWith({ type: 'link' });
  });

  it('属性值偏离默认值时可一键重置为默认值', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-2-reset',
      component: 'Button',
      props: { type: 'link' },
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    fireEvent.click(screen.getByLabelText('type-reset'));
    expect(onPatchProps).toHaveBeenCalledWith({ type: 'default' });
  });

  it('object 属性使用 JSON textarea，非法 JSON 不回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: { rowSelection: { type: 'checkbox' } },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const editor = screen.getByLabelText('rowSelection');
    fireEvent.change(editor, { target: { value: '{' } });
    fireEvent.blur(editor);

    expect(onPatchProps).not.toHaveBeenCalled();
    expect(screen.getByText('Property value must be a valid JSON object')).toBeInTheDocument();
  });

  it('allowExpression 的 boolean 遇到表达式时降级为文本输入', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-3',
      component: 'Button',
      props: { disabled: '{{state.locked}}' },
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        activeTab="props"
      />,
    );

    const input = screen.getByLabelText('disabled') as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(input.value).toBe('{{state.locked}}');
  });

  it('Props 按基础属性与结构属性分组展示', () => {
    const selectedNode: SchemaNode = {
      id: 'table-2',
      component: 'Table',
      props: {
        bordered: true,
        pagination: { current: 1, pageSize: 10 },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        activeTab="props"
      />,
    );

    expect(screen.getByText('Basic Props')).toBeInTheDocument();
    expect(screen.getByText('Structural Props')).toBeInTheDocument();
  });

  it('高级属性 JSON 视图可回写 props patch', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-4',
      component: 'Button',
      props: { type: 'default' },
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open JSON View' }));
    const editor = screen.getByLabelText('props json');
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({ type: 'primary', loading: true }),
      },
    });
    fireEvent.blur(editor);

    expect(onPatchProps).toHaveBeenCalledWith({ type: 'primary', loading: true });
  });

  it('高级属性 JSON 非对象时提示错误且不回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-5',
      component: 'Button',
      props: { type: 'default' },
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open JSON View' }));
    const editor = screen.getByLabelText('props json');
    fireEvent.change(editor, { target: { value: '[]' } });
    fireEvent.blur(editor);

    expect(onPatchProps).not.toHaveBeenCalled();
    expect(screen.getByText('props must be a valid JSON object')).toBeInTheDocument();
  });

  it('Table.columns 可视化编辑会回写 onPatchColumns', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [
        { title: '姓名', dataIndex: 'name' },
      ],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchColumns={onPatchColumns}
        activeTab="props"
      />,
    );

    const titleInput = screen.getByLabelText('Column 1 Title');
    fireEvent.change(titleInput, { target: { value: '用户名' } });

    expect(onPatchColumns).toHaveBeenCalled();
    const lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall[0]?.title).toBe('用户名');
  });

  it('Table props JSON 中的 columns 会拆分为 onPatchColumns 回写', () => {
    const onPatchProps = vi.fn();
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-4',
      component: 'Table',
      props: { bordered: true },
      columns: [{ title: '姓名', dataIndex: 'name' }],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        onPatchColumns={onPatchColumns}
        activeTab="props"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open JSON View' }));
    const editor = screen.getByLabelText('props json');
    fireEvent.change(editor, {
      target: {
        value: JSON.stringify({
          bordered: false,
          columns: [{ title: '邮箱', dataIndex: 'email' }],
        }),
      },
    });
    fireEvent.blur(editor);

    expect(onPatchColumns).toHaveBeenCalledWith([{ title: '邮箱', dataIndex: 'email' }]);
    expect(onPatchProps).toHaveBeenCalledWith({ bordered: false });
  });

  it('Form.Item 的 rules.required 可开启必填规则', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'form-item-1',
      component: 'Form.Item',
      props: {
        label: '姓名',
        name: 'name',
        rules: [{ min: 2, message: '至少 2 个字符' }],
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={formItemContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const requiredCheckbox = screen.getByLabelText('rules.required') as HTMLInputElement;
    expect(requiredCheckbox.checked).toBe(false);

    fireEvent.click(requiredCheckbox);

    expect(onPatchProps).toHaveBeenCalled();
    const lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    const rules = lastPatch.rules as Array<Record<string, unknown>>;
    expect(Array.isArray(rules)).toBe(true);
    expect(rules[0]?.required).toBe(true);
  });

  it('Form.Item 的 rules.required 关闭时会移除必填规则', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'form-item-2',
      component: 'Form.Item',
      props: {
        label: '邮箱',
        name: 'email',
        rules: [
          { required: true, message: '请输入邮箱' },
          { pattern: '^[^@]+@[^@]+$', message: '格式错误' },
        ],
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={formItemContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const requiredCheckbox = screen.getByLabelText('rules.required') as HTMLInputElement;
    expect(requiredCheckbox.checked).toBe(true);

    fireEvent.click(requiredCheckbox);

    expect(onPatchProps).toHaveBeenCalled();
    const lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.rules).toEqual([{ pattern: '^[^@]+@[^@]+$', message: '格式错误' }]);
  });

  it('Form.Item 可编辑 rules.required.message 并回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'form-item-3',
      component: 'Form.Item',
      props: {
        label: '手机号',
        name: 'phone',
        rules: [{ required: true, message: '请输入手机号' }],
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={formItemContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const messageInput = screen.getByLabelText('rules.required.message') as HTMLInputElement;
    expect(messageInput.disabled).toBe(false);
    expect(messageInput.value).toBe('请输入手机号');

    fireEvent.change(messageInput, { target: { value: '手机号不能为空' } });
    fireEvent.blur(messageInput);

    expect(onPatchProps).toHaveBeenCalled();
    const lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.rules).toEqual([{ required: true, message: '手机号不能为空' }]);
  });
});

describe('SetterPanel/Events watchers', () => {
  function createPageSchema(): PageSchema {
    return {
      state: {
        loading: { type: 'boolean', default: false },
        tableData: { type: 'array', default: [] },
      },
      params: {
        values: {},
      },
      methods: {
        query: {
          body: [],
        },
      },
      body: [],
    };
  }

  function findWatcherOption(path: string): HTMLButtonElement {
    const candidates = Array.from(document.querySelectorAll('button'));
    const button = candidates.find(
      (node) => node.textContent?.trim().startsWith(path),
    ) as HTMLButtonElement | undefined;
    if (!button) {
      throw new Error(`watcher option not found: ${path}`);
    }
    return button;
  }

  function getWatcherInput(): HTMLInputElement {
    return screen.getByLabelText('watcher-1-sources') as HTMLInputElement;
  }

  it('失效的 state 单选会保留为红色 chip，并支持退格清空', async () => {
    const onChange = vi.fn();

    render(
      <VariableSelectInput
        mode="single"
        schema={createPageSchema()}
        value="missingKey"
        onChange={onChange}
        ariaLabel="setState.key"
        allowedCategories={['state']}
        allowMissingSelections={true}
        showTypeHint={false}
        mapOptionToValue={(option) => (
          option.path.startsWith('state.') ? option.path.slice('state.'.length) : option.path
        )}
        mapOptionToLabel={(option) => (
          option.path.startsWith('state.') ? option.path.slice('state.'.length) : option.path
        )}
      />,
    );

    const chip = screen.getByText('missingKey').closest('.var-select__tag');
    expect(chip).toHaveClass('var-select__tag--missing');

    const input = screen.getByLabelText('setState.key') as HTMLInputElement;
    fireEvent.focus(input);
    expect(input.value).toBe('');

    fireEvent.keyDown(input, { key: 'Backspace' });
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('生命周期方法选择使用统一分组下拉', async () => {
    function Host() {
      const [schema, setSchema] = useState<PageSchema>(createPageSchema());
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => setSchema((prev) => ({ ...prev, ...patch }))}
        />
      );
    }

    render(<Host />);

    const input = screen.getByLabelText('onLoad lifecycle handler');
    fireEvent.focus(input);

    await waitFor(() => {
      expect(screen.getByText('METHODS')).toBeInTheDocument();
      expect(screen.getByText('query()')).toBeInTheDocument();
    });
  });

  it('生命周期方法已选中后可以通过 chip 清空', async () => {
    function Host() {
      const [schema, setSchema] = useState<PageSchema>({
        ...createPageSchema(),
        lifecycle: {
          onLoad: [{ type: 'callMethod', name: 'query' }],
        },
      });
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => setSchema((prev) => ({ ...prev, ...patch }))}
        />
      );
    }

    render(<Host />);

    const removeButton = screen.getByLabelText('remove query()');
    fireEvent.click(removeButton);

    await waitFor(() => {
      const input = screen.getByLabelText('onLoad lifecycle handler') as HTMLInputElement;
      expect(input.value).toBe('');
    });
  });

  it('生命周期方法聚焦后保持 chip，空输入退格可清空', async () => {
    function Host() {
      const [schema, setSchema] = useState<PageSchema>({
        ...createPageSchema(),
        lifecycle: {
          onLoad: [{ type: 'callMethod', name: 'query' }],
        },
      });
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => setSchema((prev) => ({ ...prev, ...patch }))}
        />
      );
    }

    render(<Host />);

    const input = screen.getByLabelText('onLoad lifecycle handler') as HTMLInputElement;
    fireEvent.focus(input);

    await waitFor(() => {
      expect(screen.getAllByText('query()').length).toBeGreaterThan(0);
      expect(input.value).toBe('');
    });

    fireEvent.keyDown(input, { key: 'Backspace' });

    await waitFor(() => {
      expect(screen.queryByText('query()')).toBeNull();
      expect(input.value).toBe('');
    });
  });

  it('生命周期方法失效时保留为红色 chip，并可通过删除按钮清空', async () => {
    function Host() {
      const [schema, setSchema] = useState<PageSchema>({
        ...createPageSchema(),
        lifecycle: {
          onLoad: [{ type: 'callMethod', name: 'missingMethod' }],
        },
      });
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => setSchema((prev) => ({ ...prev, ...patch }))}
        />
      );
    }

    render(<Host />);

    const chip = screen.getByText('missingMethod()').closest('.var-select__tag');
    expect(chip).toHaveClass('var-select__tag--missing');

    fireEvent.click(screen.getByLabelText('remove missingMethod()'));

    await waitFor(() => {
      expect(screen.queryByText('missingMethod()')).toBeNull();
    });
  });

  it('watch 输入框聚焦时会弹出 state/params 下拉', async () => {
    function Host() {
      const [schema, setSchema] = useState<PageSchema>(createPageSchema());
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => setSchema((prev) => ({ ...prev, ...patch }))}
        />
      );
    }

    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /\+\s*add/i }));

    const input = getWatcherInput();
    fireEvent.focus(input);

    await waitFor(() => {
      expect(screen.getByText('state.loading')).toBeInTheDocument();
      expect(screen.getByText('params.values')).toBeInTheDocument();
    });
  });

  it('watch 支持连续选择多个变量并写回 watch 数组', async () => {
    const onPatchSchema = vi.fn();

    function Host() {
      const [schema, setSchema] = useState<PageSchema>(createPageSchema());
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => {
            onPatchSchema(patch);
            setSchema((prev) => ({ ...prev, ...patch }));
          }}
        />
      );
    }

    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /\+\s*add/i }));

    const input = getWatcherInput();
    fireEvent.focus(input);

    await waitFor(() => {
      expect(screen.getByText('state.loading')).toBeInTheDocument();
    });

    fireEvent.mouseDown(findWatcherOption('state.loading'));
    await waitFor(() => {
      expect(screen.getByText('params.values')).toBeInTheDocument();
    });

    fireEvent.mouseDown(findWatcherOption('params.values'));

    await waitFor(() => {
      const watcherPatchCall = onPatchSchema.mock.calls
        .map((call) => call[0] as Partial<PageSchema>)
        .reverse()
        .find((patch) => Array.isArray(patch.watchers) && patch.watchers.length > 0 && Array.isArray(patch.watchers[0]?.watch));
      expect(watcherPatchCall).toBeTruthy();
      expect(watcherPatchCall?.watchers?.[0]?.watch).toEqual(['state.loading', 'params.values']);
    });
  });

  it('watch 输入框在空查询时支持退格删除最后一个已选项', async () => {
    const onPatchSchema = vi.fn();

    function Host() {
      const [schema, setSchema] = useState<PageSchema>(createPageSchema());
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => {
            onPatchSchema(patch);
            setSchema((prev) => ({ ...prev, ...patch }));
          }}
        />
      );
    }

    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /\+\s*add/i }));

    const input = getWatcherInput();
    fireEvent.focus(input);

    await waitFor(() => {
      expect(screen.getByText('state.loading')).toBeInTheDocument();
    });

    fireEvent.mouseDown(findWatcherOption('state.loading'));
    await waitFor(() => {
      expect(screen.getByText('params.values')).toBeInTheDocument();
    });
    fireEvent.mouseDown(findWatcherOption('params.values'));
    fireEvent.keyDown(input, { key: 'Backspace' });

    await waitFor(() => {
      const watcherPatchCall = onPatchSchema.mock.calls
        .map((call) => call[0] as Partial<PageSchema>)
        .reverse()
        .find((patch) => Array.isArray(patch.watchers) && patch.watchers.length > 0 && Array.isArray(patch.watchers[0]?.watch));
      expect(watcherPatchCall?.watchers?.[0]?.watch).toEqual(['state.loading']);
    });
  });

  it('watch 会保留失效 source 为红色 tag，并允许与有效 source 混合显示', async () => {
    function Host() {
      const [schema, setSchema] = useState<PageSchema>({
        ...createPageSchema(),
        watchers: [
          {
            watch: ['state.loading', 'params.gone'],
            handler: [{ type: 'callMethod', name: 'query' }],
            enabled: true,
          },
        ],
      });
      return (
        <SetterPanel
          activeTab="events"
          schema={schema}
          onPatchSchema={(patch) => setSchema((prev) => ({ ...prev, ...patch }))}
        />
      );
    }

    render(<Host />);

    const validChip = screen.getByText('state.loading').closest('.var-select__tag');
    const missingChip = screen.getByText('params.gone').closest('.var-select__tag');

    expect(validChip).not.toHaveClass('var-select__tag--missing');
    expect(missingChip).toHaveClass('var-select__tag--missing');
  });
});
