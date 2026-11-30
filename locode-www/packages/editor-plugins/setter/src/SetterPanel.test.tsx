import React, { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { ComponentContract, PageSchema, SchemaNode } from '@shenbi/schema';
import {
  agentBubbleContract,
  buttonContract,
  calendarContract,
  descriptionsContract,
  descriptionsItemContract,
  defineContractProps,
  formContract,
  formItemContract,
  iconContract,
  selectContract,
  tableContract,
  tagContract,
  tabsContract,
  timelineContract,
} from '@shenbi/schema';
import { VariableSelectInput } from '@shenbi/expression-input';
import { SetterPanel, __clearCommandEnumResultCacheForTests } from './SetterPanel';

afterEach(() => {
  __clearCommandEnumResultCacheForTests();
});

function dispatchGlobalPointerEvent(
  type: 'pointermove' | 'pointerup' | 'pointercancel',
  init: MouseEventInit = {},
) {
  act(() => {
    window.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
  });
}

function expandSetterGroup(label: string) {
  const expandButton = screen.queryByRole('button', { name: `展开${label}` });
  if (expandButton) {
    fireEvent.click(expandButton);
  }
}

function clickButtonGroupOption(label: string, option: string) {
  const group = screen.getByRole('radiogroup', { name: label });
  fireEvent.click(within(group).getByRole('radio', { name: option }));
}

function editExpressionField(label: string, value: string) {
  const editor = screen.getByLabelText(label);
  act(() => {
    editor.textContent = value;
    fireEvent.input(editor);
  });
  fireEvent.blur(editor);
}

describe('SetterPanel/Calendar date-cell template', () => {
  it('applies the attendance preset as one page schema patch', async () => {
    const selectedNode: SchemaNode = {
      id: 'calendar-1',
      component: 'Calendar',
      props: { fullscreen: false },
    };
    const schema: PageSchema = { id: 'page-1', body: [selectedNode] };
    const onPatchSchema = vi.fn();
    const success = vi.fn();

    render(
      <SetterPanel
        activeTab="props"
        selectedNode={selectedNode}
        contract={calendarContract}
        schema={schema}
        onPatchSchema={onPatchSchema}
        pluginContext={{ notifications: { success } }}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: /应用考勤月历模板|Apply Attendance Template/ }),
    );

    await waitFor(() => expect(onPatchSchema).toHaveBeenCalledTimes(1));
    const patch = onPatchSchema.mock.calls[0]?.[0] as PageSchema;
    expect(patch.state?.attendanceByDate?.default).toEqual({});
    expect(JSON.stringify(patch.body)).toContain('calendar-1-attendance-cell');
    expect(success).toHaveBeenCalled();
  });

  it('asks before replacing a custom template and honors cancellation', async () => {
    const selectedNode: SchemaNode = {
      id: 'calendar-custom',
      component: 'Calendar',
      children: [{ id: 'custom-root', component: 'Container' }],
    };
    const onPatchSchema = vi.fn();
    const confirm = vi.fn().mockResolvedValue(false);

    render(
      <SetterPanel
        activeTab="props"
        selectedNode={selectedNode}
        contract={calendarContract}
        schema={{ id: 'page-1', body: [selectedNode] }}
        onPatchSchema={onPatchSchema}
        pluginContext={{ dialogs: { confirm } }}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: /应用考勤月历模板|Apply Attendance Template/ }),
    );

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(onPatchSchema).not.toHaveBeenCalled();
  });

  it('can select the template root and clear it after confirmation', async () => {
    const selectedNode: SchemaNode = {
      id: 'calendar-custom',
      component: 'Calendar',
      children: [{ id: 'custom-root', component: 'Container' }],
    };
    const onSelectNode = vi.fn();
    const onPatchChildren = vi.fn();
    const confirm = vi.fn().mockResolvedValue(true);

    render(
      <SetterPanel
        activeTab="props"
        selectedNode={selectedNode}
        contract={calendarContract}
        schema={{ id: 'page-1', body: [selectedNode] }}
        onSelectNode={onSelectNode}
        onPatchChildren={onPatchChildren}
        pluginContext={{ dialogs: { confirm } }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /选择模板根节点|Select Template Root/ }));
    expect(onSelectNode).toHaveBeenCalledWith('custom-root');

    fireEvent.click(screen.getByRole('button', { name: /清空模板|Clear Template/ }));
    await waitFor(() => expect(onPatchChildren).toHaveBeenCalledWith([]));
  });
});

describe('SetterPanel/Props contract-driven controls', () => {
  it('boolean 属性使用开关并回写布尔值', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-1',
      component: 'Button',
      props: { block: false },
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

    expandSetterGroup('外观');

    const switchControl = screen.getByRole('switch', { name: 'block' });
    expect(switchControl).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(switchControl);
    expect(onPatchProps).toHaveBeenCalledWith({ block: true });
  });

  it('Button disabled 使用表达式输入并回写表达式', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-disabled-expression',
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

    expandSetterGroup('状态');

    expect(screen.queryByRole('switch', { name: 'disabled' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('disabled').closest('.expression-editor')).toHaveClass(
      'expression-editor--expand-on-focus',
      'setter-expression-input--focus-expand',
    );

    editExpressionField('disabled', '{{ state.locked }}');
    expect(onPatchProps).toHaveBeenLastCalledWith({ disabled: '{{ state.locked }}' });
  });

  it('code setter 聚焦时打开 Monaco 弹窗，确认后才回写', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Demo.Code',
      version: '1.0.0',
      props: defineContractProps({
        scriptType: {
          type: 'enum',
          default: 'js',
          enum: [
            { value: 'js', label: 'JavaScript' },
            { value: 'python', label: 'Python' },
          ],
          setter: 'enum',
        },
        scriptText: {
          type: 'string',
          default: '',
          required: true,
          description: '脚本内容',
          setter: {
            type: 'code',
            languageFrom: {
              field: 'scriptType',
              map: {
                js: 'javascript',
                python: 'python',
              },
              fallback: 'javascript',
            },
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'code-node',
      component: 'Demo.Code',
      props: {
        scriptType: 'js',
        scriptText: 'return 1;',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const preview = screen.getByRole('textbox', { name: 'scriptText' });
    expect(preview).toHaveValue('return 1;');
    expect(preview).toHaveAttribute('readonly');

    fireEvent.focus(preview);

    const dialog = screen.getByTestId('monaco-dialog');
    expect(dialog).toHaveAttribute('data-language', 'javascript');

    fireEvent.change(screen.getByLabelText('monaco-editor'), {
      target: { value: 'return 2;' },
    });
    expect(onPatchProps).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(() => {
      expect(onPatchProps).toHaveBeenCalledWith({ scriptText: 'return 2;' });
    });
  });

  it('code setter 点击打开后取消不回写，readOnly 字段只读查看', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Demo.CodeReadOnly',
      version: '1.0.0',
      props: defineContractProps({
        editableSql: {
          type: 'string',
          default: '',
          setter: { type: 'code', language: 'sql' },
        },
        lockedSql: {
          type: 'string',
          default: '',
          setter: { type: 'code', language: 'sql', readOnly: true },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'code-readonly-node',
      component: 'Demo.CodeReadOnly',
      props: {
        editableSql: 'select 1',
        lockedSql: 'select 2',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    fireEvent.click(screen.getByRole('textbox', { name: 'editableSql' }));
    expect(screen.getByTestId('monaco-dialog')).toHaveAttribute('data-language', 'sql');
    fireEvent.change(screen.getByLabelText('monaco-editor'), {
      target: { value: 'select 3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByTestId('monaco-dialog')).not.toBeInTheDocument();
    });
    expect(onPatchProps).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('textbox', { name: 'lockedSql' }));
    const editor = screen.getByLabelText('monaco-editor');
    expect(editor).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: '格式化' })).toBeDisabled();
    fireEvent.change(editor, {
      target: { value: 'select 4' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(() => {
      expect(screen.queryByTestId('monaco-dialog')).not.toBeInTheDocument();
    });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.focus(screen.getByRole('textbox', { name: 'lockedSql' }));
    expect(screen.queryByTestId('monaco-dialog')).not.toBeInTheDocument();
  });

  it('code setter 格式化只更新弹窗草稿，取消不回写', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Demo.CodeFormatCancel',
      version: '1.0.0',
      props: defineContractProps({
        querySql: {
          type: 'string',
          default: '',
          setter: { type: 'code', language: 'sql' },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'code-format-cancel-node',
      component: 'Demo.CodeFormatCancel',
      props: {
        querySql: 'select 1',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    fireEvent.click(screen.getByRole('textbox', { name: 'querySql' }));
    fireEvent.change(screen.getByLabelText('monaco-editor'), {
      target: { value: 'select * from demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: '格式化' }));

    await waitFor(() => {
      expect(screen.getByLabelText('monaco-editor')).toHaveValue(
        'formatted:sql:select * from demo',
      );
    });
    expect(onPatchProps).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByTestId('monaco-dialog')).not.toBeInTheDocument();
    });
    expect(onPatchProps).not.toHaveBeenCalled();
  });

  it('code setter 格式化后确认才回写', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Demo.CodeFormatCommit',
      version: '1.0.0',
      props: defineContractProps({
        querySql: {
          type: 'string',
          default: '',
          setter: { type: 'code', language: 'sql' },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'code-format-commit-node',
      component: 'Demo.CodeFormatCommit',
      props: {
        querySql: 'select 1',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    fireEvent.click(screen.getByRole('textbox', { name: 'querySql' }));
    fireEvent.click(screen.getByRole('button', { name: '格式化' }));

    await waitFor(() => {
      expect(screen.getByLabelText('monaco-editor')).toHaveValue('formatted:sql:select 1');
    });

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(() => {
      expect(onPatchProps).toHaveBeenCalledWith({ querySql: 'formatted:sql:select 1' });
    });
  });

  it('Button 小枚举属性使用按钮组并回写枚举值', () => {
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

    clickButtonGroupOption('type', '链接');

    expect(onPatchProps).toHaveBeenCalledWith({ type: 'link' });
  });

  it('Button 属性页按契约分组渲染配置项', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-grouped-props',
      component: 'Button',
      props: {
        type: 'default',
        color: 'default',
        loading: false,
        href: '',
        iconPlacement: 'start',
      },
      children: '提交',
    };

    render(<SetterPanel selectedNode={selectedNode} contract={buttonContract} activeTab="props" />);

    expect(screen.getByTestId('setter-group-basic')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-state')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-icon')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-appearance')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-advanced')).toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-link')).not.toBeInTheDocument();
    expect(
      Array.from(document.querySelectorAll('[data-testid^="setter-group-"]')).map((node) =>
        node.getAttribute('data-testid'),
      ),
    ).toEqual([
      'setter-group-basic',
      'setter-group-state',
      'setter-group-icon',
      'setter-group-appearance',
      'setter-group-advanced',
    ]);
    const basicGroup = screen.getByTestId('setter-group-basic');
    const typeGroup = screen.getByRole('radiogroup', { name: 'type' });
    expect(typeGroup).toBeInTheDocument();
    expect(within(typeGroup).getByRole('radio', { name: '主要' })).toBeInTheDocument();
    expect(within(basicGroup).getByLabelText('children')).toHaveValue('提交');
    expect(
      within(basicGroup).queryByRole('radiogroup', { name: 'htmlType' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('color')).not.toBeInTheDocument();

    expandSetterGroup('外观');

    const appearanceGroup = screen.getByTestId('setter-group-appearance');
    const colorGroup = within(appearanceGroup).getByRole('radiogroup', { name: 'color' });
    expect(within(colorGroup).getByRole('radio', { name: '默认' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(colorGroup).getByTestId('button-color-swatch-primary')).toBeInTheDocument();
    expect(within(appearanceGroup).getByRole('switch', { name: 'danger' })).toBeInTheDocument();
    expect(within(appearanceGroup).getByRole('switch', { name: 'ghost' })).toBeInTheDocument();
    expect(within(appearanceGroup).getByRole('switch', { name: 'block' })).toBeInTheDocument();
    expect(
      within(appearanceGroup).getByRole('switch', { name: 'autoInsertSpace' }),
    ).toHaveAttribute('aria-checked', 'true');
    const variantGroup = within(appearanceGroup).getByRole('radiogroup', { name: 'variant' });
    const sizeGroup = within(appearanceGroup).getByRole('radiogroup', { name: 'size' });
    const shapeGroup = within(appearanceGroup).getByRole('radiogroup', { name: 'shape' });
    expect(within(variantGroup).getByRole('radio', { name: '描边' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(sizeGroup).getByRole('radio', { name: '中' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(shapeGroup).getByRole('radio', { name: '默认' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    expandSetterGroup('高级能力');
    const advancedGroup = screen.getByTestId('setter-group-advanced');
    expect(within(advancedGroup).getByRole('radiogroup', { name: 'htmlType' })).toBeInTheDocument();
    expect(within(advancedGroup).getByLabelText('href')).toBeInTheDocument();
    expect(within(advancedGroup).getByRole('radiogroup', { name: 'target' })).toBeInTheDocument();
    expect(
      within(advancedGroup).queryByRole('switch', { name: 'autoInsertSpace' }),
    ).not.toBeInTheDocument();
  });

  it('Button 颜色、变体和图标位置使用契约枚举回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-design-props',
      component: 'Button',
      props: {
        color: 'default',
        variant: 'outlined',
        shape: 'default',
        iconPlacement: 'start',
      },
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

    expandSetterGroup('外观');

    const colorGroup = screen.getByRole('radiogroup', { name: 'color' });
    fireEvent.click(within(colorGroup).getByRole('radio', { name: '危险' }));
    expect(onPatchProps).toHaveBeenLastCalledWith({ color: 'danger' });

    clickButtonGroupOption('variant', '实色');
    expect(onPatchProps).toHaveBeenLastCalledWith({ variant: 'solid' });

    clickButtonGroupOption('shape', '方形');
    expect(onPatchProps).toHaveBeenLastCalledWith({ shape: 'square' });

    expandSetterGroup('图标');

    clickButtonGroupOption('iconPlacement', '结束');
    expect(onPatchProps).toHaveBeenLastCalledWith({ iconPlacement: 'end' });
  });

  it('Button loading 使用表达式输入并回写表达式', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-loading-expression',
      component: 'Button',
      props: {
        loading: false,
      },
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

    expandSetterGroup('状态');

    expect(screen.queryByRole('switch', { name: '启用loading' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('loading 延迟')).not.toBeInTheDocument();

    editExpressionField('loading', '{{ state.loading }}');
    expect(onPatchProps).toHaveBeenLastCalledWith({ loading: '{{ state.loading }}' });
  });

  it('Button 样式字段移动到样式页并保持 props 回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-semantic-props',
      component: 'Button',
      props: {
        className: 'primary-button',
        rootClassName: 'primary-button-root',
        classNames: { root: 'primary-action' },
        styles: { icon: { marginInlineEnd: 4 } },
        style: { minWidth: 96 },
      },
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchProps={onPatchProps}
        activeTab="style"
      />,
    );

    const classNameInput = screen.getByLabelText('className');
    fireEvent.change(classNameInput, { target: { value: 'primary-button-lg' } });
    fireEvent.blur(classNameInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({ className: 'primary-button-lg' });

    expect(screen.getByLabelText('rootClassName')).toHaveValue('primary-button-root');
    expect(screen.getByLabelText('classNames 根节点')).toHaveValue('primary-action');
    const classNamesIconInput = screen.getByLabelText('classNames 图标');
    const callCountBeforeClassNamesTyping = onPatchProps.mock.calls.length;
    fireEvent.change(classNamesIconInput, {
      target: { value: 'primary-action__icon' },
    });
    expect(onPatchProps).toHaveBeenCalledTimes(callCountBeforeClassNamesTyping);
    fireEvent.blur(classNamesIconInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      classNames: {
        root: 'primary-action',
        icon: 'primary-action__icon',
      },
    });

    const stylesIcon = screen.getByLabelText('styles 图标');
    fireEvent.change(stylesIcon, { target: { value: '{"marginInlineEnd":8}' } });
    fireEvent.blur(stylesIcon);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      styles: {
        icon: { marginInlineEnd: 8 },
      },
    });

    const styleInput = screen.getByLabelText('style');
    fireEvent.change(styleInput, { target: { value: '{"minWidth":120}' } });
    fireEvent.blur(styleInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      style: { minWidth: 120 },
    });
  });

  it('Button 属性页不再展示样式专用字段', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-style-props-hidden',
      component: 'Button',
      props: {
        className: 'primary-button',
        rootClassName: 'primary-button-root',
        classNames: { root: 'primary-action' },
        styles: { icon: { marginInlineEnd: 4 } },
        style: { minWidth: 96 },
        icon: { id: 'icon-1', component: 'Icon', props: { name: 'SearchOutlined' } },
      },
      children: '提交',
    };

    render(<SetterPanel selectedNode={selectedNode} contract={buttonContract} activeTab="props" />);

    expandSetterGroup('图标');

    expect(screen.queryByLabelText('className')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rootClassName')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('classNames 根节点')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('styles 图标')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('style')).not.toBeInTheDocument();
    const iconGroup = screen.getByRole('radiogroup', { name: 'icon 图标名称' });
    expect(within(iconGroup).getByRole('radio', { name: 'SearchOutlined' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('Form 样式字段移动到样式页并保持 props 回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'form-semantic-props',
      component: 'Form',
      props: {
        className: 'user-form',
        rootClassName: 'user-form-root',
        classNames: { label: 'user-form__label' },
        styles: { content: { paddingInline: 12 } },
        style: { width: 720 },
      },
      children: [],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={formContract}
        onPatchProps={onPatchProps}
        activeTab="style"
      />,
    );

    const classNameInput = screen.getByLabelText('className');
    fireEvent.change(classNameInput, { target: { value: 'user-form compact' } });
    fireEvent.blur(classNameInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({ className: 'user-form compact' });

    expect(screen.getByLabelText('rootClassName')).toHaveValue('user-form-root');
    expect(screen.getByLabelText('classNames 标签')).toHaveValue('user-form__label');

    const stylesContentInput = screen.getByLabelText('styles 内容');
    fireEvent.change(stylesContentInput, { target: { value: '{"paddingInline":16}' } });
    fireEvent.blur(stylesContentInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      styles: {
        content: { paddingInline: 16 },
      },
    });

    const styleInput = screen.getByLabelText('style');
    fireEvent.change(styleInput, { target: { value: '{"width":840}' } });
    fireEvent.blur(styleInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      style: { width: 840 },
    });
  });

  it('Form 属性页不再展示样式专用字段', () => {
    const selectedNode: SchemaNode = {
      id: 'form-style-props-hidden',
      component: 'Form',
      props: {
        className: 'user-form',
        rootClassName: 'user-form-root',
        classNames: { label: 'user-form__label' },
        styles: { content: { paddingInline: 12 } },
        style: { width: 720 },
        disabled: false,
      },
      children: [],
    };

    render(<SetterPanel selectedNode={selectedNode} contract={formContract} activeTab="props" />);

    expect(screen.queryByLabelText('className')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rootClassName')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('classNames 标签')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('styles 内容')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('style')).not.toBeInTheDocument();
    expandSetterGroup('状态');
    expect(screen.getByLabelText('disabled')).toBeInTheDocument();
  });

  it('Button icon 配置仍保留在属性页', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-icon-props',
      component: 'Button',
      props: {
        icon: { id: 'icon-1', component: 'Icon', props: { name: 'SearchOutlined' } },
      },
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

    expandSetterGroup('图标');

    const iconGroup = screen.getByRole('radiogroup', { name: 'icon 图标名称' });
    expect(within(iconGroup).getByRole('radio', { name: 'SearchOutlined' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const callCountBeforeIconSearch = onPatchProps.mock.calls.length;
    fireEvent.change(screen.getByLabelText('icon 搜索图标'), {
      target: { value: 'Download' },
    });
    expect(onPatchProps).toHaveBeenCalledTimes(callCountBeforeIconSearch);
    fireEvent.click(within(iconGroup).getByRole('radio', { name: 'DownloadOutlined' }));
    expect(onPatchProps).toHaveBeenLastCalledWith({
      icon: {
        id: 'icon-1',
        component: 'Icon',
        props: { name: 'DownloadOutlined' },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: '展开icon高级配置' }));
    const twoToneColorInput = screen.getByLabelText('icon 双色颜色');
    expect(screen.getByLabelText('icon 双色颜色选择器')).toHaveValue('#1677ff');
    fireEvent.change(twoToneColorInput, { target: { value: '#ff4d4f' } });
    fireEvent.blur(twoToneColorInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      icon: {
        id: 'icon-1',
        component: 'Icon',
        props: { name: 'DownloadOutlined', twoToneColor: '#ff4d4f' },
      },
    });

    fireEvent.click(screen.getByLabelText('icon 清除双色颜色'));
    expect(onPatchProps).toHaveBeenLastCalledWith({
      icon: {
        id: 'icon-1',
        component: 'Icon',
        props: { name: 'DownloadOutlined' },
      },
    });

    fireEvent.click(screen.getByLabelText('icon 旋转动画'));
    expect(onPatchProps).toHaveBeenLastCalledWith({
      icon: {
        id: 'icon-1',
        component: 'Icon',
        props: { name: 'DownloadOutlined', spin: true },
      },
    });

    fireEvent.click(screen.getByRole('switch', { name: '启用icon' }));
    expect(onPatchProps).toHaveBeenLastCalledWith({ icon: undefined });
  });

  it('Button icon 选择支持按图标风格分类', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-icon-style',
      component: 'Button',
      props: {
        icon: { id: 'icon-style-1', component: 'Icon', props: { name: 'SearchOutlined' } },
      },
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

    expandSetterGroup('图标');

    const styleGroup = screen.getByRole('radiogroup', { name: 'icon 图标风格' });
    fireEvent.click(within(styleGroup).getByRole('radio', { name: '双色风格' }));

    const iconGroup = screen.getByRole('radiogroup', { name: 'icon 图标名称' });
    fireEvent.click(within(iconGroup).getByRole('radio', { name: 'EditTwoTone' }));

    expect(onPatchProps).toHaveBeenLastCalledWith({
      icon: {
        id: 'icon-style-1',
        component: 'Icon',
        props: { name: 'EditTwoTone' },
      },
    });
  });

  it('Icon 组件契约支持图标名称和旋转配置', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'icon-node-1',
      component: 'Icon',
      props: { name: 'SearchOutlined', spin: false },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={iconContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const nameInput = screen.getByLabelText('name');
    expect(nameInput).toHaveValue('SearchOutlined');
    fireEvent.change(nameInput, { target: { value: 'PlusOutlined' } });
    fireEvent.blur(nameInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({ name: 'PlusOutlined' });

    fireEvent.click(screen.getByLabelText('spin'));
    expect(onPatchProps).toHaveBeenLastCalledWith({ spin: true });
    fireEvent.change(screen.getByLabelText('rotate'), { target: { value: '90' } });
    fireEvent.blur(screen.getByLabelText('rotate'));
    expect(onPatchProps).toHaveBeenLastCalledWith({ rotate: 90 });
  });

  it('Button icon 未配置时可以一键启用默认 Icon 节点', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-icon-empty',
      component: 'Button',
      props: {},
      children: '查询',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('图标');

    const toggle = screen.getByRole('switch', { name: '启用icon' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      icon: {
        component: 'Icon',
        props: { name: 'SearchOutlined' },
      },
    });
  });

  it('enumList 属性使用多选枚举并按顺序回写数组', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-enum-list',
      component: 'Table',
      props: { sortDirections: ['ascend'] },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('排序与滚动');

    const ascend = screen.getByLabelText('sortDirections ascend') as HTMLInputElement;
    const descend = screen.getByLabelText('sortDirections descend') as HTMLInputElement;
    expect(ascend.checked).toBe(true);
    expect(descend.checked).toBe(false);

    fireEvent.click(descend);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      sortDirections: ['ascend', 'descend'],
    });
  });

  it('Table loading 只使用表达式输入，不渲染布尔开关', () => {
    const selectedNode: SchemaNode = {
      id: 'table-loading-expression',
      component: 'Table',
      props: {
        dataSource: '{{ state.tableData }}',
        loading: '{{ state.loading }}',
      },
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    expect(screen.getByLabelText('loading')).toHaveTextContent('state.loading');
    expect(screen.queryByRole('switch', { name: 'loading' })).not.toBeInTheDocument();
    expect(screen.queryByRole('重置 button', { name: '加载中' })).not.toBeInTheDocument();
  });

  it('按 contract.props 数组顺序渲染，条件隐藏后不重排剩余字段', () => {
    const contract: ComponentContract = {
      componentType: 'Demo.Ordered',
      version: '1.0.0',
      props: defineContractProps([
        { key: 'zField', prop: { type: 'string', default: '' } },
        { key: 'requiredField', prop: { type: 'string', default: '', required: true } },
        { key: 'aField', prop: { type: 'string', default: '' } },
        { key: 'gate', prop: { type: 'boolean', default: false } },
        {
          key: 'hiddenField',
          prop: {
            type: 'string',
            default: '',
            dependsOn: { field: 'gate', value: true },
          },
        },
      ]),
    };

    render(
      <SetterPanel
        selectedNode={{
          id: 'ordered-1',
          component: 'Demo.Ordered',
          props: { zField: '', requiredField: '', aField: '', gate: false },
        }}
        contract={contract}
        onPatchProps={vi.fn()}
        activeTab="props"
      />,
    );

    const zField = screen.getByLabelText('zField');
    const requiredField = screen.getByLabelText('requiredField');
    const aField = screen.getByLabelText('aField');
    const gate = screen.getByLabelText('gate');

    expect(screen.queryByLabelText('hiddenField')).not.toBeInTheDocument();
    expect(
      zField.compareDocumentPosition(requiredField) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      requiredField.compareDocumentPosition(aField) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(aField.compareDocumentPosition(gate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('按 ContractProp.dependsOn 与旧 setter.dependsOn 控制属性可见性', () => {
    const contract: ComponentContract = {
      componentType: 'Demo.Conditional',
      version: '1.0.0',
      props: defineContractProps({
        enabled: { type: 'boolean', default: false },
        mode: { type: 'string', default: 'simple' },
        fallback: { type: 'boolean', default: false },
        hidden: { type: 'boolean', default: false },
        legacy: {
          type: 'string',
          default: '',
          setter: { type: 'text', dependsOn: 'enabled' },
        },
        eqField: {
          type: 'string',
          default: '',
          dependsOn: { field: 'mode', value: 'advanced' },
        },
        allField: {
          type: 'string',
          default: '',
          dependsOn: { all: ['enabled', { field: 'mode', value: 'advanced' }] },
        },
        anyField: {
          type: 'string',
          default: '',
          dependsOn: {
            any: [
              { field: 'mode', value: 'advanced' },
              { field: 'fallback', value: true },
            ],
          },
        },
        notField: {
          type: 'string',
          default: '',
          dependsOn: { not: { field: 'hidden', value: true } },
        },
      }),
    };

    const { rerender } = render(
      <SetterPanel
        selectedNode={{
          id: 'conditional-1',
          component: 'Demo.Conditional',
          props: { enabled: false, mode: 'simple', fallback: false, hidden: false },
        }}
        contract={contract}
        onPatchProps={vi.fn()}
        activeTab="props"
      />,
    );

    expect(screen.queryByLabelText('legacy')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('eqField')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('allField')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('anyField')).not.toBeInTheDocument();
    expect(screen.getByLabelText('notField')).toBeInTheDocument();

    rerender(
      <SetterPanel
        selectedNode={{
          id: 'conditional-1',
          component: 'Demo.Conditional',
          props: { enabled: true, mode: 'advanced', fallback: false, hidden: true },
        }}
        contract={contract}
        onPatchProps={vi.fn()}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('legacy')).toBeInTheDocument();
    expect(screen.getByLabelText('eqField')).toBeInTheDocument();
    expect(screen.getByLabelText('allField')).toBeInTheDocument();
    expect(screen.getByLabelText('anyField')).toBeInTheDocument();
    expect(screen.queryByLabelText('notField')).not.toBeInTheDocument();
  });

  it('隐藏属性按 resetOnHidden 写回默认值或删除值', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Demo.Reset',
      version: '1.0.0',
      props: defineContractProps({
        enabled: { type: 'boolean', default: false },
        resetDefault: {
          type: 'string',
          default: 'safe',
          dependsOn: { field: 'enabled', value: true },
          resetOnHidden: 'default',
        },
        resetRemove: {
          type: 'string',
          dependsOn: { field: 'enabled', value: true },
          resetOnHidden: 'remove',
        },
        keep: {
          type: 'string',
          default: '',
          dependsOn: { field: 'enabled', value: true },
        },
      }),
    };

    render(
      <SetterPanel
        selectedNode={{
          id: 'reset-1',
          component: 'Demo.Reset',
          props: {
            enabled: false,
            resetDefault: 'custom',
            resetRemove: 'legacy',
            keep: 'retained',
          },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    await waitFor(() => {
      expect(onPatchProps).toHaveBeenCalledWith({
        resetDefault: 'safe',
        resetRemove: undefined,
      });
    });
  });

  it('objectList 行字段按 row scope 隐藏并重置隐藏列', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Demo.Rows',
      version: '1.0.0',
      props: defineContractProps({
        items: {
          type: 'array',
          default: [],
          setter: {
            type: 'objectList',
            rowTemplate: { kind: 'text', text: '', amount: 0, secret: '' },
            columns: [
              { key: 'kind', label: 'Kind', prop: { type: 'string', default: 'text' } },
              {
                key: 'text',
                label: 'Text',
                prop: { type: 'string', default: '', dependsOn: { field: 'kind', value: 'text' } },
              },
              {
                key: 'amount',
                label: 'Amount',
                prop: {
                  type: 'number',
                  default: 0,
                  dependsOn: { field: 'kind', value: 'number' },
                  resetOnHidden: 'default',
                },
              },
              {
                key: 'secret',
                label: 'Secret',
                prop: {
                  type: 'string',
                  dependsOn: { field: 'kind', value: 'secret' },
                  resetOnHidden: 'remove',
                },
              },
            ],
          },
        },
      }),
    };

    render(
      <SetterPanel
        selectedNode={{
          id: 'rows-1',
          component: 'Demo.Rows',
          props: {
            items: [{ kind: 'text', text: 'hello', amount: 5, secret: 'legacy' }],
          },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('items-0-kind')).toBeInTheDocument();
    expect(screen.getByLabelText('items-0-text')).toBeInTheDocument();
    expect(screen.queryByLabelText('items-0-amount')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('items-0-secret')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(onPatchProps).toHaveBeenCalledWith({
        items: [{ kind: 'text', text: 'hello', amount: 0 }],
      });
    });
  });

  it('Button 文本 children 会通过独立通道回写', () => {
    const onPatchChildren = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-children-1',
      component: 'Button',
      children: '驳回',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchChildren={onPatchChildren}
        activeTab="props"
      />,
    );

    const input = screen.getByLabelText('children') as HTMLInputElement;
    expect(input.value).toBe('驳回');

    fireEvent.change(input, { target: { value: '退回' } });
    expect(onPatchChildren).not.toHaveBeenCalled();
    fireEvent.blur(input);

    expect(onPatchChildren).toHaveBeenCalledWith('退回');
  });

  it('children 编辑缺少直连回调时会从插件上下文回写', () => {
    const onPatchChildren = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-children-context',
      component: 'Button',
      children: '通过',
    };
    const pluginContext = {
      document: {
        patchSelectedNode: {
          children: onPatchChildren,
        },
      },
    } satisfies PluginContext;

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        pluginContext={pluginContext}
        activeTab="props"
      />,
    );

    const input = screen.getByLabelText('children') as HTMLInputElement;
    expect(input.readOnly).toBe(false);

    fireEvent.change(input, { target: { value: '批准' } });
    expect(onPatchChildren).not.toHaveBeenCalled();
    fireEvent.blur(input);

    expect(onPatchChildren).toHaveBeenLastCalledWith('批准');
  });

  it('Tag 文本 children 支持表达式并通过独立通道回写', () => {
    const onPatchChildren = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'tag-children-1',
      component: 'Tag',
      children: '{{text}}',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tagContract}
        onPatchChildren={onPatchChildren}
        activeTab="props"
      />,
    );

    expect(screen.getByText('表达式')).toBeInTheDocument();

    editExpressionField('children', '{{record.status}}');
    expect(onPatchChildren).toHaveBeenCalledWith('{{record.status}}');
  });

  it('Descriptions.Item 文本 children 会显示为内容绑定字段并通过独立通道回写', () => {
    const onPatchChildren = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'desc-item-children-1',
      component: 'Descriptions.Item',
      props: {
        label: '员工姓名',
        name: 'employeeName',
      },
      children: '{{ state.detail.employeeName }}',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={descriptionsItemContract}
        onPatchChildren={onPatchChildren}
        activeTab="props"
      />,
    );

    expect(screen.getByText('内容/绑定值')).toBeInTheDocument();
    expect(screen.getByText('表达式')).toBeInTheDocument();
    expect(screen.getByLabelText('name')).toHaveValue('employeeName');

    editExpressionField('children', '{{ state.detail.department }}');
    expect(onPatchChildren).toHaveBeenCalledWith('{{ state.detail.department }}');
  });

  it('Descriptions.Item 已有非空子节点数组时不展示内容绑定字段', () => {
    const selectedNode: SchemaNode = {
      id: 'desc-item-children-2',
      component: 'Descriptions.Item',
      props: {
        label: '员工姓名',
      },
      children: [{ id: 'text-1', component: 'Typography.Text', children: '张三' }],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={descriptionsItemContract}
        onPatchChildren={vi.fn()}
        activeTab="props"
      />,
    );

    expect(screen.queryByText('内容/绑定值')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('children')).toBeNull();
  });

  it('Descriptions 父级显示数据源和子项配置', () => {
    const selectedNode: SchemaNode = {
      id: 'desc-1',
      component: 'Descriptions',
      props: {
        dataSource: '{{ state.detail }}',
      },
      children: [
        {
          id: 'desc-item-1',
          component: 'Descriptions.Item',
          props: { label: '员工姓名', name: 'employeeName', span: 1 },
        },
      ],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={descriptionsContract}
        onPatchChildren={vi.fn()}
        activeTab="props"
      />,
    );

    expect(screen.getByTestId('setter-group-basic')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-items')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-visual')).toBeInTheDocument();
    expect(screen.getByLabelText('dataSource')).toHaveTextContent('state.detail');

    expandSetterGroup('项目设置');

    expect(screen.getByLabelText('项1 标题')).toHaveValue('员工姓名');
    expect(screen.getByLabelText('项1 name')).toHaveValue('employeeName');
    expect(screen.queryByLabelText('项1 内容/绑定值')).toBeNull();
  });

  it('Descriptions 父级修改字段时写回 Descriptions.Item name', () => {
    const onPatchChildren = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'desc-2',
      component: 'Descriptions',
      props: {
        dataSource: '{{ state.detail }}',
      },
      children: [
        {
          id: 'desc-item-2',
          component: 'Descriptions.Item',
          props: { label: '员工姓名', name: 'employeeName', span: 1 },
        },
      ],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={descriptionsContract}
        onPatchChildren={onPatchChildren}
        activeTab="props"
      />,
    );

    expandSetterGroup('项目设置');

    const fieldInput = screen.getByLabelText('项1 name');
    fireEvent.change(fieldInput, { target: { value: 'department' } });
    fireEvent.blur(fieldInput);

    const nextChildren = onPatchChildren.mock.calls.at(-1)?.[0] as SchemaNode[];
    expect(nextChildren[0]).toMatchObject({
      id: 'desc-item-2',
      component: 'Descriptions.Item',
      props: { label: '员工姓名', name: 'department', span: 1 },
    });
    expect(nextChildren[0]?.children).toBeUndefined();
  });

  it('Descriptions 修改数据源时只迁移旧自动绑定的子项', () => {
    const onPatchProps = vi.fn();
    const onPatchChildren = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'desc-3',
      component: 'Descriptions',
      props: {
        dataSource: '{{ state.detail }}',
      },
      children: [
        {
          id: 'desc-item-3',
          component: 'Descriptions.Item',
          props: { label: '员工姓名' },
          children: '{{ state.detail.employeeName }}',
        },
        {
          id: 'desc-item-custom',
          component: 'Descriptions.Item',
          props: { label: '说明' },
          children: '{{ formatStatus(state.detail.status) }}',
        },
      ],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={descriptionsContract}
        onPatchProps={onPatchProps}
        onPatchChildren={onPatchChildren}
        activeTab="props"
      />,
    );

    editExpressionField('dataSource', '{{ state.employee }}');

    expect(onPatchProps).toHaveBeenLastCalledWith({ dataSource: '{{ state.employee }}' });
    const nextChildren = onPatchChildren.mock.calls.at(-1)?.[0] as SchemaNode[];
    expect(nextChildren[0]).toMatchObject({
      component: 'Descriptions.Item',
      props: { label: '员工姓名', name: 'employeeName' },
    });
    expect(nextChildren[0]?.children).toBeUndefined();
    expect(nextChildren[1]?.children).toBe('{{ formatStatus(state.detail.status) }}');
  });

  it('Descriptions 删除项目时保留非 Descriptions.Item 子节点', () => {
    const onPatchChildren = vi.fn();
    const unmanagedChild: SchemaNode = {
      id: 'extra-text',
      component: 'Typography.Text',
      children: '备注',
    };
    const selectedNode: SchemaNode = {
      id: 'desc-4',
      component: 'Descriptions',
      props: {
        dataSource: '{{ state.detail }}',
      },
      children: [
        {
          id: 'desc-item-4',
          component: 'Descriptions.Item',
          props: { label: '员工姓名', name: 'employeeName' },
        },
        unmanagedChild,
      ],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={descriptionsContract}
        onPatchChildren={onPatchChildren}
        activeTab="props"
      />,
    );

    expandSetterGroup('项目设置');

    fireEvent.click(screen.getByRole('button', { name: '删除项1' }));
    fireEvent.click(screen.getByTestId('confirm-delete-descriptions-item-0'));

    expect(onPatchChildren).toHaveBeenCalledWith([unmanagedChild]);
  });

  it('Button 已有非空子节点数组时不展示文本 children 输入', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-children-2',
      component: 'Button',
      children: [{ id: 'icon-1', component: 'Icon' }] as any,
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchChildren={vi.fn()}
        activeTab="props"
      />,
    );

    expect(screen.queryByLabelText('children')).toBeNull();
  });

  it('enum 选项支持 label/value，并显示标签但回写原始值', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.ApiMeta',
      version: '1.0.0',
      props: defineContractProps({
        logLevel: {
          type: 'enum',
          default: 1,
          enum: [
            { value: 1, label: 'Error' },
            { value: 3, label: 'Info' },
            { value: 7, label: 'Debug' },
          ],
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'api-meta-1',
      component: 'Gateway.ApiMeta',
      props: { logLevel: 1 },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const logLevelSelect = screen.getByLabelText('logLevel') as HTMLSelectElement;
    expect(screen.getByRole('option', { name: '错误日志' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '信息日志' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '调试日志' })).toBeInTheDocument();

    fireEvent.change(logLevelSelect, { target: { value: 'number:7' } });

    expect(onPatchProps).toHaveBeenCalledWith({ logLevel: 7 });
  });

  it('commandEnum 属性支持加载宿主命令选项、按组渲染并回写原始值', async () => {
    const onPatchProps = vi.fn();
    let resolveCommand:
      | ((value: { options: Array<{ value: string; label: string; groupLabel?: string }> }) => void)
      | undefined;
    const pluginContext = {
      commands: {
        execute: vi.fn(
          async () =>
            await new Promise<{
              options: Array<{ value: string; label: string; groupLabel?: string }>;
            }>((resolve) => {
              resolveCommand = resolve;
            }),
        ),
      },
    };
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        tableId: {
          type: 'string',
          default: '',
          setter: {
            type: 'commandEnum',
            commandId: 'locode.database.listMetadataTableOptions',
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'query-command-enum-1',
      component: 'Gateway.Query',
      props: { tableId: '' },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        pluginContext={pluginContext as any}
        activeTab="props"
      />,
    );

    expect(screen.getByRole('option', { name: '加载选项中...' })).toBeInTheDocument();
    await waitFor(() => {
      expect(pluginContext.commands.execute).toHaveBeenCalledTimes(1);
      expect(resolveCommand).toBeTypeOf('function');
    });

    await act(async () => {
      resolveCommand?.({
        options: [
          {
            value: 'meta-1',
            label: '客户 (CUSTOMER)',
            groupLabel: '主库',
          },
          {
            value: 'meta-2',
            label: '订单 (ORDER)',
            groupLabel: '报表库',
          },
        ],
      });
      await Promise.resolve();
    });

    const select = screen.getByRole('combobox', { name: 'tableId' }) as HTMLSelectElement;
    await waitFor(() => {
      expect(screen.getByRole('option', { name: '请选择' })).toBeInTheDocument();
      expect(select.querySelector('optgroup[label="主库"]')).not.toBeNull();
      expect(select.querySelector('optgroup[label="报表库"]')).not.toBeNull();
    });
    expect(select.value).toBe('');
    expect(select.selectedOptions[0]).toHaveTextContent('请选择');

    fireEvent.change(select, { target: { value: 'string:meta-2' } });

    expect(pluginContext.commands.execute).toHaveBeenCalledWith(
      'locode.database.listMetadataTableOptions',
      undefined,
    );
    expect(onPatchProps).toHaveBeenCalledWith({ tableId: 'meta-2' });
  });

  it('commandEnum 属性复用已加载选项，重新挂载时不显示加载占位', async () => {
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        tableId: {
          type: 'string',
          default: '',
          setter: {
            type: 'commandEnum',
            commandId: 'locode.database.cachedMetadataOptions',
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'query-command-enum-cache',
      component: 'Gateway.Query',
      props: { tableId: '' },
    };
    const loadedPluginContext = {
      commands: {
        execute: vi.fn(async () => ({
          options: [
            {
              value: 'users',
              label: '用户表 (users)',
            },
          ],
        })),
      },
    };

    const { unmount } = render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        pluginContext={loadedPluginContext as any}
        activeTab="props"
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: '用户表 (users)' })).toBeInTheDocument();
    });

    unmount();

    const pendingPluginContext = {
      commands: {
        execute: vi.fn(async () => await new Promise(() => undefined)),
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        pluginContext={pendingPluginContext as any}
        activeTab="props"
      />,
    );

    expect(screen.getByRole('option', { name: '用户表 (users)' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '加载选项中...' })).not.toBeInTheDocument();
  });

  it('commandEnum 属性在加载选项失败时显示真实失败', async () => {
    const pluginContext = {
      commands: {
        execute: vi.fn(async () => {
          throw new Error('选项加载失败');
        }),
      },
    };
    const contract: ComponentContract = {
      componentType: 'Gateway.SqlRun',
      version: '1.0.0',
      props: defineContractProps({
        databaseId: {
          type: 'string',
          default: '',
          setter: {
            type: 'commandEnum',
            commandId: 'locode.database.listBoundResourceOptions',
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'sql-run-command-enum-1',
      component: 'Gateway.SqlRun',
      props: { databaseId: '' },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        pluginContext={pluginContext as any}
        activeTab="props"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('选项加载失败')).toBeInTheDocument();
    });
    expect(screen.getByRole('combobox', { name: 'databaseId' })).toHaveClass('border-red-400/70');
  });

  it('commandEnum 属性在没有可选项时展示空状态', async () => {
    const pluginContext = {
      commands: {
        execute: vi.fn(async () => ({ options: [] })),
      },
    };
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        tableId: {
          type: 'string',
          default: '',
          setter: {
            type: 'commandEnum',
            commandId: 'locode.database.listMetadataTableOptions',
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'query-command-enum-2',
      component: 'Gateway.Query',
      props: { tableId: '' },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        pluginContext={pluginContext as any}
        activeTab="props"
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: '暂无可选项' })).toBeInTheDocument();
    });
  });

  it('必填字段显示星号，外部字段错误会显示红框和错误文案', () => {
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        tableId: {
          type: 'string',
          default: '',
          required: true,
          description: '元数据表 ID',
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'query-1',
      component: 'Gateway.Query',
      props: {
        tableId: '',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        fieldErrors={{ tableId: '元数据查询 缺少必填配置：tableId' }}
        activeTab="props"
      />,
    );

    expect(screen.getByTitle('tableId')).toHaveTextContent('元数据表 *');
    const input = screen.getByRole('textbox', { name: 'tableId' });
    expect(input).toHaveClass('border-red-400/70');
    expect(screen.getByText('元数据查询 缺少必填配置：tableId')).toBeInTheDocument();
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

    fireEvent.click(screen.getByLabelText('重置 类型'));
    expect(onPatchProps).toHaveBeenCalledWith({ type: 'default' });
  });

  it('object 属性使用 JSON textarea，非法 JSON 不回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: { editable: { editingKey: '1' } },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('高级能力');

    const editor = screen.getByLabelText('editable');
    fireEvent.change(editor, { target: { value: '{' } });
    fireEvent.blur(editor);

    expect(onPatchProps).not.toHaveBeenCalled();
    expect(screen.getAllByText('属性值必须是object JSON')).toHaveLength(1);
  });

  it('Table.classNames 等 JSON 对象配置非法时不回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-json-props',
      component: 'Table',
      props: { classNames: { table: 'dense-table' } },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="style"
      />,
    );

    const editor = screen.getByLabelText('classNames');
    fireEvent.change(editor, { target: { value: '{' } });
    fireEvent.blur(editor);

    expect(onPatchProps).not.toHaveBeenCalled();
    expect(screen.getAllByText('属性值必须是object JSON')).toHaveLength(1);
  });

  it('Table.rowSelection 使用紧凑对象配置并隐藏低频高级项', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {
        rowSelection: {
          type: 'checkbox',
          selectedRowKeys: '{{ state.selectedRowKeys }}',
          columnTitle: 'aaaa',
          getCheckboxProps: {
            type: 'JSFunction',
            params: ['record'],
            body: 'return { disabled: record.disabled };',
          },
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('行选择');

    expect(screen.queryByLabelText('rowSelection')).not.toBeInTheDocument();
    expect(screen.queryByText('ROWSELECTION')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '启用rowSelection' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const typeGroup = screen.getByRole('radiogroup', { name: 'rowSelection 类型' });
    expect(typeGroup).toBeInTheDocument();
    expect(within(typeGroup).queryByRole('radio', { name: '默认' })).not.toBeInTheDocument();
    expect(within(typeGroup).getByText('多选').closest('button')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const titleInput = screen.getByLabelText('rowSelection 标题');
    expect(titleInput.tagName).toBe('INPUT');
    expect(titleInput).toHaveValue('aaaa');
    expect(screen.getByLabelText('rowSelection 选中键')).toHaveTextContent('state.selectedRowKeys');
    expect(screen.getByLabelText('rowSelection 列宽')).toHaveValue(32);
    const alignGroup = screen.getByRole('radiogroup', { name: 'rowSelection 对齐' });
    expect(within(alignGroup).queryByRole('radio', { name: '默认' })).not.toBeInTheDocument();
    expect(within(alignGroup).getByText('左').closest('button')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.queryByLabelText('rowSelection 默认选中键')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rowSelection 选择菜单')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rowSelection 选择属性')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rowSelection 表头选择属性')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rowSelection 渲染选择框')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rowSelection 单元格属性')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '展开rowSelection高级配置' }),
    ).not.toBeInTheDocument();

    fireEvent.click(within(typeGroup).getByRole('radio', { name: '单选' }));
    let lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.rowSelection).toEqual(
      expect.objectContaining({
        type: 'radio',
        selectedRowKeys: '{{ state.selectedRowKeys }}',
        columnTitle: 'aaaa',
        getCheckboxProps: {
          type: 'JSFunction',
          params: ['record'],
          body: 'return { disabled: record.disabled };',
        },
      }),
    );
  });

  it('Table.rowSelection 未开启时只显示启用开关', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {},
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('行选择');

    const toggle = screen.getByRole('switch', { name: '启用rowSelection' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    const rowSelectionGroup = screen.getByTestId('setter-group-rowSelection');
    expect(within(rowSelectionGroup).queryByText(/1\s*项/)).not.toBeInTheDocument();
    expect(
      within(rowSelectionGroup).queryByRole('button', { name: '展开行选择' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rowSelection 类型')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(onPatchProps).toHaveBeenLastCalledWith({ rowSelection: { type: 'checkbox' } });
  });

  it('Table.rowSelection 开关关闭后移除行选择配置', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {
        rowSelection: { type: 'checkbox' },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('行选择');

    const toggle = screen.getByRole('switch', { name: '启用rowSelection' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(toggle);
    expect(onPatchProps).toHaveBeenLastCalledWith({ rowSelection: null });
  });

  it('Table.pagination 使用紧凑对象配置并内联展示高级项', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {
        pagination: {
          current: '{{ state.pagination.current }}',
          pageSize: '{{ state.pagination.pageSize }}',
          total: 80,
          align: 'center',
          showSizeChanger: true,
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('分页');

    expect(screen.queryByLabelText('pagination')).not.toBeInTheDocument();
    expect(screen.queryByText('PAGINATION')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '启用pagination' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByTitle('current')).toHaveTextContent('当前页');
    expect(screen.getByTitle('当前页码，受控分页时通常绑定状态变量。')).toBeInTheDocument();
    expect(screen.getByLabelText('pagination 当前页')).toHaveTextContent(
      'state.pagination.current',
    );
    expect(screen.getByLabelText('pagination 每页条数')).toHaveTextContent(
      'state.pagination.pageSize',
    );
    const alignGroup = screen.getByRole('radiogroup', { name: 'pagination 对齐' });
    expect(within(alignGroup).getByRole('radio', { name: '中' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.queryByLabelText('pagination 默认页')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 默认条数')).not.toBeInTheDocument();
    expect(screen.getByText('上方')).toBeInTheDocument();
    expect(screen.getByText('下方')).toBeInTheDocument();
    expect(screen.getByText('不显示')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'pagination 切换条数' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByLabelText('pagination 条数选项')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'pagination 快速跳转' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('switch', { name: 'pagination 单页隐藏' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('switch', { name: 'pagination 页码提示' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('switch', { name: 'pagination 简洁模式' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(
      screen.queryByRole('button', { name: '展开pagination高级配置' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 禁用')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 响应式')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 条数切换阈值')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 总数渲染')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 页码渲染')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 语义类名')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 语义样式')).not.toBeInTheDocument();

    const totalInput = screen.getByLabelText('pagination 总数');
    fireEvent.change(totalInput, {
      target: { value: '120' },
    });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.blur(totalInput);
    const lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.pagination).toEqual(
      expect.objectContaining({
        current: '{{ state.pagination.current }}',
        pageSize: '{{ state.pagination.pageSize }}',
        total: 120,
      }),
    );
  });

  it('Table.pagination 关联字段按契约 dependsOn 隐藏并清理', async () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {
        pagination: {
          current: 1,
          pageSize: 10,
          showSizeChanger: false,
          pageSizeOptions: [10, 20, 50],
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('分页');

    expect(screen.getByRole('switch', { name: 'pagination 切换条数' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.queryByLabelText('pagination 条数选项')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(onPatchProps).toHaveBeenCalledWith({
        pagination: {
          current: 1,
          pageSize: 10,
          showSizeChanger: false,
        },
      });
    });
  });

  it('Table.pagination 可编辑高级配置并关闭为 false', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {
        pagination: {
          current: 1,
          pageSize: 10,
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('分页');

    fireEvent.click(screen.getByLabelText('pagination 位置 上方 左'));

    let lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.pagination).toEqual(
      expect.objectContaining({
        placement: ['bottomEnd', 'topStart'],
      }),
    );

    fireEvent.click(screen.getByRole('switch', { name: '启用pagination' }));
    lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch).toEqual({ pagination: false });
  });

  it('Table.pagination 位置按分组单选回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {
        pagination: {
          current: 1,
          pageSize: 10,
          placement: ['topStart', 'bottomEnd'],
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('分页');

    fireEvent.click(screen.getByLabelText('pagination 位置 上方 中'));
    let lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.pagination).toEqual(
      expect.objectContaining({
        placement: ['bottomEnd', 'topCenter'],
      }),
    );

    fireEvent.click(screen.getByLabelText('pagination 位置 下方 中'));
    lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.pagination).toEqual(
      expect.objectContaining({
        placement: ['topStart', 'bottomCenter'],
      }),
    );
  });

  it('Table.pagination 关闭时只显示启用开关并可恢复默认配置', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-1',
      component: 'Table',
      props: {
        pagination: false,
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('分页');

    const toggle = screen.getByRole('switch', { name: '启用pagination' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    const paginationGroup = screen.getByTestId('setter-group-pagination');
    expect(within(paginationGroup).queryByText(/1\s*项/)).not.toBeInTheDocument();
    expect(
      within(paginationGroup).queryByRole('button', { name: '展开分页' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText('pagination 当前页')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      pagination: { current: 1, pageSize: 10 },
    });
  });

  it('Table.scroll/sticky/expandable 使用紧凑对象配置并正确回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-complex-props',
      component: 'Table',
      props: {
        scroll: { x: 1200, y: 400, scrollToFirstRowOnChange: true },
        sticky: { offsetHeader: 64 },
        expandable: {
          childrenColumnName: 'children',
          columnWidth: 48,
          expandedRowKeys: ['1'],
          expandRowByClick: true,
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('排序与滚动');
    expandSetterGroup('高级能力');

    expect(screen.getByLabelText('scroll 横向滚动')).toHaveValue('1200');
    expect(screen.getByRole('switch', { name: '启用sticky' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('switch', { name: '启用expandable' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('switch', { name: 'scroll 变化回首行' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.queryByRole('button', { name: '展开scroll高级配置' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '展开sticky高级配置' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '展开expandable高级配置' }),
    ).not.toBeInTheDocument();

    const scrollYInput = screen.getByLabelText('scroll 纵向滚动');
    fireEvent.change(scrollYInput, {
      target: { value: '480' },
    });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.blur(scrollYInput);
    let lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.scroll).toEqual(
      expect.objectContaining({
        x: 1200,
        y: 480,
        scrollToFirstRowOnChange: true,
      }),
    );

    const indentInput = screen.getByLabelText('expandable 缩进宽度');
    fireEvent.change(indentInput, {
      target: { value: '20' },
    });
    fireEvent.blur(indentInput);
    lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.expandable).toEqual(
      expect.objectContaining({
        indentSize: 20,
      }),
    );

    fireEvent.click(screen.getByRole('switch', { name: '启用sticky' }));
    expect(onPatchProps).toHaveBeenLastCalledWith({ sticky: undefined });
  });

  it('allowExpression 的 boolean 遇到表达式时降级为文本输入', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-3',
      component: 'Button',
      props: { disabled: '{{state.locked}}' },
      children: '提交',
    };

    render(<SetterPanel selectedNode={selectedNode} contract={buttonContract} activeTab="props" />);

    expandSetterGroup('状态');

    const input = screen.getByLabelText('disabled');
    expect(input.getAttribute('type')).not.toBe('checkbox');
    expect(input.textContent ?? '').toContain('state.locked');
  });

  it('typedValue 字段默认按常量回显，并保持字符串直存', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.End',
      version: '1.0.0',
      props: defineContractProps({
        returnData: {
          type: 'any',
          default: '',
          setter: {
            type: 'typedValue',
            valueKinds: ['constant', 'template', 'variable'],
            allowCustomVariable: false,
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'gateway-end-constant',
      component: 'Gateway.End',
      props: { returnData: 'result.ok' },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('returnData 值类型')).toHaveValue('constant');

    const input = screen.getByLabelText('returnData');
    fireEvent.change(input, { target: { value: 'result.changed' } });
    fireEvent.blur(input);

    expect(onPatchProps).toHaveBeenCalledWith({ returnData: 'result.changed' });
  });

  it('typedValue number 字段默认按数字常量回显，并回写 number', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        pageNo: {
          type: 'number',
          default: 1,
          setter: {
            type: 'typedValue',
            valueKinds: ['constant', 'template', 'variable'],
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'gateway-query-page',
      component: 'Gateway.Query',
      props: {},
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('pageNo 值类型')).toHaveValue('constant');
    const input = screen.getByLabelText('pageNo') as HTMLInputElement;
    expect(input.type).toBe('number');
    expect(input).toHaveValue(1);

    fireEvent.change(input, { target: { value: '3' } });
    fireEvent.blur(input);

    expect(onPatchProps).toHaveBeenCalledWith({ pageNo: 3 });
  });

  it('typedValue number 字段切换 template/variable 时保留结构化值', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        pageNo: {
          type: 'number',
          default: 1,
          setter: {
            type: 'typedValue',
            valueKinds: ['constant', 'template', 'variable'],
            allowCustomVariable: false,
          },
        },
      }),
    };

    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-query-page-switch',
        component: 'Gateway.Query',
        props: { pageNo: 2 },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          variableOptions={[
            {
              label: '请求页码 (params.pageNo)',
              path: 'params.pageNo',
              rawValue: 'params.pageNo',
              category: 'gateway',
              status: 'available',
            },
          ]}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.change(screen.getByLabelText('pageNo 值类型'), {
      target: { value: 'template' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      pageNo: {
        __type__: 'template',
        value: '2',
      },
    });

    fireEvent.change(screen.getByLabelText('pageNo 值类型'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('pageNo 值类型')).toHaveValue('variable');
    });

    fireEvent.focus(screen.getByLabelText('pageNo'));
    const optionButtons = await screen.findAllByRole('button', {
      name: /请求页码 \(params\.pageNo\)/,
    });
    const pageNoOption = optionButtons.find((button) =>
      button.className.includes('var-select__menu-item'),
    );
    fireEvent.mouseDown(pageNoOption!);

    expect(onPatchProps).toHaveBeenLastCalledWith({
      pageNo: {
        __type__: 'variable',
        value: 'params.pageNo',
      },
    });
  });

  it('typedValue 模板输入聚焦时使用可展开编辑器样式', () => {
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        sort: {
          type: 'string',
          default: '',
          setter: {
            type: 'typedValue',
            valueKinds: ['constant', 'template', 'variable'],
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'gateway-query-sort-template',
      component: 'Gateway.Query',
      props: {
        sort: {
          __type__: 'template',
          value:
            "=if(__request_params.sort == null || __request_params.sort == '', 'addTime', __request_params.sort)",
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={vi.fn()}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('sort 值类型')).toHaveValue('template');
    expect(screen.getByLabelText('sort').closest('.expression-editor')).toHaveClass(
      'expression-editor--expand-on-focus',
    );
  });

  it.each([
    ['object', { objList: '=node_stat', nested: { count: '=count' } }],
    ['array', [{ objList: '=node_stat' }]],
    ['any', { objList: '=node_stat' }],
    ['any', ['=node_stat']],
  ] as const)('typedValue %s 模板完整回显并保留 JSON 容器类型', (type, value) => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.End',
      version: '1.0.0',
      props: defineContractProps({
        returnData: {
          type,
          setter: { type: 'typedValue', valueKinds: ['constant', 'template', 'variable'] },
        },
      }),
    };
    const { rerender } = render(
      <SetterPanel
        selectedNode={{
          id: 'structured-template',
          component: 'Gateway.End',
          props: { returnData: { __type__: 'template', value } },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const input = screen.getByLabelText('returnData');
    expect(JSON.parse(input.textContent ?? '')).toEqual(value);
    fireEvent.blur(input);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      returnData: { __type__: 'template', value },
    });
    const edited = type === 'object' ? { objList: '=node_stat', total: '=count' } : ['=node_stat'];
    rerender(
      <SetterPanel
        selectedNode={{
          id: 'structured-template',
          component: 'Gateway.End',
          props: { returnData: { __type__: 'template', value: JSON.stringify(edited) } },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );
    fireEvent.blur(screen.getByLabelText('returnData'));
    expect(onPatchProps).toHaveBeenLastCalledWith({
      returnData: { __type__: 'template', value: edited },
    });
  });

  it('typedValue 模板 JSON 输入保留对象，非法 JSON 留在输入框且不提交', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.End',
      version: '1.0.0',
      props: defineContractProps({
        returnData: {
          type: 'object',
          setter: { type: 'typedValue', valueKinds: ['constant', 'template', 'variable'] },
        },
      }),
    };
    const { rerender } = render(
      <SetterPanel
        selectedNode={{
          id: 'new-json-template',
          component: 'Gateway.End',
          props: { returnData: { __type__: 'template', value: '{ "objList":' } },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const input = screen.getByLabelText('returnData');
    fireEvent.blur(input);
    expect(onPatchProps).not.toHaveBeenCalled();
    expect(input.textContent).toBe('{ "objList":');
    expect(screen.getAllByText('属性值必须是object JSON')).toHaveLength(1);
    rerender(
      <SetterPanel
        selectedNode={{
          id: 'new-json-template',
          component: 'Gateway.End',
          props: { returnData: { __type__: 'template', value: '{ "objList": "=node_stat" }' } },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );
    fireEvent.blur(screen.getByLabelText('returnData'));
    expect(onPatchProps).toHaveBeenLastCalledWith({
      returnData: { __type__: 'template', value: { objList: '=node_stat' } },
    });
    expect(screen.queryByText('属性值必须是object JSON')).not.toBeInTheDocument();
  });

  it.each([
    ['object', '=node_stat'],
    ['object', '{{query.id}}'],
    ['array', 'plain text'],
    ['any', '123'],
    ['string', '{"literal":true}'],
  ] as const)('typedValue %s 模板保留原字符串 %s', (type, value) => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.End',
      version: '1.0.0',
      props: defineContractProps({
        returnData: {
          type,
          setter: { type: 'typedValue', valueKinds: ['constant', 'template', 'variable'] },
        },
      }),
    };
    render(
      <SetterPanel
        selectedNode={{
          id: 'string-template',
          component: 'Gateway.End',
          props: { returnData: { __type__: 'template', value } },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );
    const input = screen.getByLabelText('returnData');
    fireEvent.blur(input);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      returnData: { __type__: 'template', value },
    });
  });

  it('typedValue 会自动识别旧的 template/variable 值类型', async () => {
    const contract: ComponentContract = {
      componentType: 'Gateway.End',
      version: '1.0.0',
      props: defineContractProps({
        returnData: {
          type: 'any',
          default: '',
          setter: {
            type: 'typedValue',
            valueKinds: ['constant', 'template', 'variable'],
            allowCustomVariable: false,
          },
        },
      }),
    };

    const { rerender } = render(
      <SetterPanel
        selectedNode={{
          id: 'gateway-end-template',
          component: 'Gateway.End',
          props: {
            returnData: {
              __type__: 'template',
              value: '{{query.id}}',
            },
          },
        }}
        contract={contract}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('returnData 值类型')).toHaveValue('template');

    rerender(
      <SetterPanel
        selectedNode={{
          id: 'gateway-end-variable',
          component: 'Gateway.End',
          props: {
            returnData: {
              __type__: 'variable',
              value: 'query',
            },
          },
        }}
        contract={contract}
        variableOptions={[
          {
            label: '查询结果 (query)',
            path: 'query',
            rawValue: 'query',
            category: 'gateway',
            status: 'available',
          },
        ]}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('returnData 值类型')).toHaveValue('variable');
    fireEvent.focus(screen.getByLabelText('returnData'));

    await waitFor(() => {
      expect(
        screen
          .getAllByRole('button', { name: /查询结果 \(query\)/ })
          .some((button) => button.className.includes('var-select__menu-item')),
      ).toBe(true);
    });
  });

  it('typedValue 切换类型时会按 template/variable 结构回写', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.End',
      version: '1.0.0',
      props: defineContractProps({
        returnData: {
          type: 'any',
          default: '',
          setter: {
            type: 'typedValue',
            valueKinds: ['constant', 'template', 'variable'],
            allowCustomVariable: false,
          },
        },
      }),
    };

    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-end-switch',
        component: 'Gateway.End',
        props: { returnData: 'query' },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          variableOptions={[
            {
              label: '查询结果 (query)',
              path: 'query',
              rawValue: 'query',
              category: 'gateway',
              status: 'available',
            },
          ]}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.change(screen.getByLabelText('returnData 值类型'), {
      target: { value: 'template' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      returnData: {
        __type__: 'template',
        value: 'query',
      },
    });

    fireEvent.change(screen.getByLabelText('returnData 值类型'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('returnData 值类型')).toHaveValue('variable');
    });

    fireEvent.focus(screen.getByLabelText('returnData'));
    const queryButtons = await screen.findAllByRole('button', { name: /查询结果 \(query\)/ });
    const queryOption = queryButtons.find((button) =>
      button.className.includes('var-select__menu-item'),
    );
    fireEvent.mouseDown(queryOption!);

    expect(onPatchProps).toHaveBeenLastCalledWith({
      returnData: {
        __type__: 'variable',
        value: 'query',
      },
    });
  });

  it('typedValue 支持 variable-template 和 JSON 字符串模式回写', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Http',
      version: '1.0.0',
      props: defineContractProps({
        body: {
          type: 'any',
          default: '',
          setter: {
            type: 'typedValue',
            valueKinds: [
              'constant',
              'template',
              'variable',
              'variable-template',
              'json-string',
              'json-string-template',
            ],
          },
        },
      }),
    };

    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-http-body',
        component: 'Gateway.Http',
        props: { body: 'templateObject' },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.change(screen.getByLabelText('body 值类型'), {
      target: { value: 'variable-template' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      body: {
        __type__: 'variable-template',
        value: 'templateObject',
      },
    });

    fireEvent.change(screen.getByLabelText('body 值类型'), {
      target: { value: 'json-string' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('body 值类型')).toHaveValue('json-string');
    });

    const jsonTextarea = screen.getByLabelText('body');
    fireEvent.change(jsonTextarea, { target: { value: '{"name":"Alice"}' } });
    fireEvent.blur(jsonTextarea);

    expect(onPatchProps).toHaveBeenLastCalledWith({
      body: {
        __type__: 'json-string',
        value: '{"name":"Alice"}',
      },
    });

    fireEvent.change(screen.getByLabelText('body 值类型'), {
      target: { value: 'json-string-template' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      body: {
        __type__: 'json-string-template',
        value: '{"name":"Alice"}',
      },
    });
  });

  it('typedValue 在 allowCustomVariable=false 时不能提交候选项之外的变量值', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.End',
      version: '1.0.0',
      props: defineContractProps({
        returnData: {
          type: 'any',
          default: '',
          setter: {
            type: 'typedValue',
            valueKinds: ['constant', 'template', 'variable'],
            allowCustomVariable: false,
          },
        },
      }),
    };

    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-end-no-custom-variable',
        component: 'Gateway.End',
        props: { returnData: '' },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          variableOptions={[
            {
              label: '查询结果 (query)',
              path: 'query',
              rawValue: 'query',
              category: 'gateway',
              status: 'available',
            },
          ]}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.change(screen.getByLabelText('returnData 值类型'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('returnData 值类型')).toHaveValue('variable');
    });

    onPatchProps.mockClear();

    const variableInput = screen.getByLabelText('returnData');
    fireEvent.focus(variableInput);
    fireEvent.change(variableInput, { target: { value: 'unknown' } });
    fireEvent.keyDown(variableInput, { key: 'Enter' });

    expect(onPatchProps).not.toHaveBeenCalled();
  });

  it('Table props 使用分组折叠布局并默认只展开基础', () => {
    const selectedNode: SchemaNode = {
      id: 'table-2',
      component: 'Table',
      props: {
        bordered: true,
        pagination: { current: 1, pageSize: 10 },
      },
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    expect(screen.queryByText('基础属性')).not.toBeInTheDocument();
    expect(screen.queryByText('结构属性')).not.toBeInTheDocument();

    const basicGroup = screen.getByTestId('setter-group-basic');
    const columnsGroup = screen.getByTestId('setter-group-columns');
    expect(within(basicGroup).getByText('基础')).toBeInTheDocument();
    expect(within(columnsGroup).getByText('列设置')).toBeInTheDocument();
    expect(within(columnsGroup).getByText('0 列')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-pagination')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-rowSelection')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-visual')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-sortingScroll')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-advanced')).toBeInTheDocument();

    expect(screen.getByTitle('rowKey')).toBeInTheDocument();
    expect(screen.getByTitle('dataSource')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '展开列设置' })).toBeInTheDocument();
    expect(screen.queryByText('columns')).not.toBeInTheDocument();
    expect(screen.queryByTitle('bordered')).not.toBeInTheDocument();
    expect(screen.queryByTitle('pagination')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('scroll 横向滚动')).not.toBeInTheDocument();
  });

  it('Table.visual 使用紧凑开关和分段按钮布局', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-visual',
      component: 'Table',
      props: {
        bordered: true,
        size: 'middle',
        showHeader: true,
        rowHoverable: false,
        tableLayout: 'fixed',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('视觉样式');

    expect(screen.getByTestId('table-visual-style-field')).toBeInTheDocument();
    expect(screen.getByTitle('bordered')).toBeInTheDocument();
    expect(screen.getByTitle('size')).toBeInTheDocument();
    expect(screen.getByTitle('tableLayout')).toBeInTheDocument();

    expect(screen.getByRole('switch', { name: '边框' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: '行悬停' })).toHaveAttribute('aria-checked', 'false');

    const sizeGroup = screen.getByRole('radiogroup', { name: '尺寸' });
    expect(within(sizeGroup).getByRole('radio', { name: '中' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const layoutGroup = screen.getByRole('radiogroup', { name: '表格布局' });
    expect(within(layoutGroup).getByRole('radio', { name: '固定' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    fireEvent.click(within(sizeGroup).getByRole('radio', { name: '小' }));
    expect(onPatchProps).toHaveBeenLastCalledWith({ size: 'small' });

    fireEvent.click(screen.getByRole('switch', { name: '行悬停' }));
    expect(onPatchProps).toHaveBeenLastCalledWith({ rowHoverable: true });
  });

  it('Table 分组支持搜索匹配字段和分组名', () => {
    const selectedNode: SchemaNode = {
      id: 'table-search',
      component: 'Table',
      props: {},
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    const search = screen.getByRole('textbox', { name: '搜索属性' });
    fireEvent.change(search, { target: { value: 'bordered' } });

    expect(screen.getByTestId('setter-group-visual')).toBeInTheDocument();
    expect(screen.getByTitle('bordered')).toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-basic')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: '列设置' } });

    expect(screen.getByTestId('setter-group-columns')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新增列' })).toBeInTheDocument();
    expect(screen.queryByText('columns')).not.toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-visual')).not.toBeInTheDocument();
  });

  it('Table 分组支持按分类筛选', () => {
    const selectedNode: SchemaNode = {
      id: 'table-filter',
      component: 'Table',
      props: {},
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    fireEvent.click(screen.getByRole('button', { name: '样式' }));
    expect(screen.getByTestId('setter-group-visual')).toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-basic')).not.toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-pagination')).not.toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-rowSelection')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '交互' }));
    expect(screen.getByTestId('setter-group-pagination')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-rowSelection')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-sortingScroll')).toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-visual')).not.toBeInTheDocument();
  });

  it('Table 分组只看已配置时仅保留已有值字段所在分组', () => {
    const selectedNode: SchemaNode = {
      id: 'table-configured',
      component: 'Table',
      props: {
        columns: [{ title: '姓名', dataIndex: 'name' }],
        bordered: true,
        pagination: { current: 1, pageSize: 10 },
      },
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    fireEvent.click(screen.getByRole('button', { name: '只看已配置' }));

    expect(screen.queryByTestId('setter-group-basic')).not.toBeInTheDocument();
    expect(screen.getByTestId('setter-group-columns')).toBeInTheDocument();
    expect(screen.getByTestId('setter-group-pagination')).toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-rowSelection')).not.toBeInTheDocument();
    expect(screen.getByTestId('setter-group-visual')).toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-sortingScroll')).not.toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-advanced')).not.toBeInTheDocument();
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
        activeTab="logic"
      />,
    );

    const editor = screen.getByLabelText('属性 JSON');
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
        activeTab="logic"
      />,
    );

    const editor = screen.getByLabelText('属性 JSON');
    fireEvent.change(editor, { target: { value: '[]' } });
    fireEvent.blur(editor);

    expect(onPatchProps).not.toHaveBeenCalled();
    expect(screen.getByText('props 必须是对象 JSON')).toBeInTheDocument();
  });

  it('属性页不再展示 Logic JSON 和高级 JSON 入口', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-logic-props',
      component: 'Button',
      props: { type: 'default' },
      if: '{{ state.visible }}',
      children: '提交',
    };

    render(<SetterPanel selectedNode={selectedNode} contract={buttonContract} activeTab="props" />);

    expect(screen.queryByLabelText('logic json')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '打开 JSON 视图' })).not.toBeInTheDocument();
  });

  it('高级页直接展示逻辑字段和 props JSON', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-logic-tab',
      component: 'Button',
      props: { type: 'default' },
      if: '{{ state.visible }}',
      show: '{{ state.enabled }}',
      loop: {
        data: '{{ state.rows }}',
        itemKey: 'row',
        indexKey: 'rowIndex',
        key: '{{ row.id }}',
      },
      children: '提交',
    };

    render(<SetterPanel selectedNode={selectedNode} contract={buttonContract} activeTab="logic" />);

    expect(screen.getByText('当前节点')).toBeInTheDocument();
    expect(screen.getByText('Button')).toBeInTheDocument();
    expect(screen.getByText('ID: btn-logic-tab')).toBeInTheDocument();
    expect(screen.getByText('逻辑条件')).toBeInTheDocument();
    expect(screen.queryByLabelText('logic json')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '打开 JSON 视图' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('属性 JSON')).toHaveValue(
      JSON.stringify({ type: 'default' }, null, 2),
    );
    expect(screen.getByLabelText('if').textContent ?? '').toContain('state.visible');
    expect(screen.getByLabelText('show').textContent ?? '').toContain('state.enabled');
    expect(screen.getByLabelText('loop.data').textContent ?? '').toContain('state.rows');
    expect(screen.getByLabelText('itemKey')).toHaveValue('row');
    expect(screen.getByLabelText('indexKey')).toHaveValue('rowIndex');
    expect(screen.getByLabelText('key')).toHaveValue('{{ row.id }}');
  });

  it('高级页支持只展示 props JSON', () => {
    const selectedNode: SchemaNode = {
      id: 'btn-logic-json-only',
      component: 'Button',
      props: { type: 'default' },
      if: '{{ state.visible }}',
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        activeTab="logic"
        logicPanelMode="props-json-only"
      />,
    );

    expect(screen.queryByText('当前节点')).not.toBeInTheDocument();
    expect(screen.queryByText('逻辑条件')).not.toBeInTheDocument();
    expect(screen.getByLabelText('属性 JSON')).toHaveValue(
      JSON.stringify({ type: 'default' }, null, 2),
    );
  });

  it('高级页 if/show 使用表达式输入并按字段回写或清空', () => {
    const onPatchLogic = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'btn-logic-tab',
      component: 'Button',
      props: { type: 'default' },
      if: '{{ state.visible }}',
      children: '提交',
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchLogic={onPatchLogic}
        activeTab="logic"
      />,
    );

    editExpressionField('if', '{{ state.canSubmit }}');
    expect(onPatchLogic).toHaveBeenLastCalledWith({ if: '{{ state.canSubmit }}' });

    editExpressionField('show', '{{ state.show }}');
    expect(onPatchLogic).toHaveBeenLastCalledWith({ show: '{{ state.show }}' });

    editExpressionField('if', '');
    expect(onPatchLogic).toHaveBeenLastCalledWith({ if: null });
  });

  it('高级页 loop.data 保留其他 loop 字段并支持清空 loop', () => {
    const onPatchLogic = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'list-logic-tab',
      component: 'List',
      props: {},
      loop: {
        data: '{{ state.rows }}',
        itemKey: 'row',
        indexKey: 'rowIndex',
        key: '{{ row.id }}',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchLogic={onPatchLogic}
        activeTab="logic"
      />,
    );

    editExpressionField('loop.data', '{{ state.filteredRows }}');

    expect(onPatchLogic).toHaveBeenLastCalledWith({
      loop: {
        data: '{{ state.filteredRows }}',
        itemKey: 'row',
        indexKey: 'rowIndex',
        key: '{{ row.id }}',
      },
    });

    editExpressionField('loop.data', '');

    expect(onPatchLogic).toHaveBeenLastCalledWith({ loop: null });
  });

  it('高级页 loop 元字段会合并回写并可清空单个字段', () => {
    const onPatchLogic = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'list-logic-meta',
      component: 'List',
      props: {},
      loop: {
        data: '{{ state.rows }}',
        itemKey: 'item',
        indexKey: 'index',
        key: '{{ item.id }}',
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={buttonContract}
        onPatchLogic={onPatchLogic}
        activeTab="logic"
      />,
    );

    const itemKeyInput = screen.getByLabelText('itemKey');
    fireEvent.change(itemKeyInput, { target: { value: 'row' } });
    fireEvent.blur(itemKeyInput);

    expect(onPatchLogic).toHaveBeenLastCalledWith({
      loop: {
        data: '{{ state.rows }}',
        itemKey: 'row',
        indexKey: 'index',
        key: '{{ item.id }}',
      },
    });

    const keyInput = screen.getByLabelText('key');
    fireEvent.change(keyInput, { target: { value: '' } });
    fireEvent.blur(keyInput);

    expect(onPatchLogic).toHaveBeenLastCalledWith({
      loop: {
        data: '{{ state.rows }}',
        itemKey: 'item',
        indexKey: 'index',
      },
    });
  });

  it('Table.columns 可视化编辑会回写 onPatchColumns', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [{ title: '姓名', dataIndex: 'name' }],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchColumns={onPatchColumns}
        activeTab="props"
      />,
    );

    expandSetterGroup('列设置');

    const titleInput = screen.getByLabelText('列1 标题');
    const callCountBeforeTyping = onPatchColumns.mock.calls.length;
    fireEvent.change(titleInput, { target: { value: '用户名' } });
    expect(onPatchColumns).toHaveBeenCalledTimes(callCountBeforeTyping);
    fireEvent.blur(titleInput);

    expect(onPatchColumns).toHaveBeenCalled();
    const lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall[0]?.title).toBe('用户名');
  });

  it('Table.columns 字段编辑会合并 dataIndex 与 key', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [{ title: '姓名', dataIndex: 'name', key: 'name' }],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchColumns={onPatchColumns}
        activeTab="props"
      />,
    );

    expandSetterGroup('列设置');

    const fieldInput = screen.getByLabelText('列1 字段');
    fireEvent.change(fieldInput, { target: { value: 'userName' } });
    expect(onPatchColumns).not.toHaveBeenCalled();
    fireEvent.blur(fieldInput);

    const lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall[0]).toEqual(expect.objectContaining({ dataIndex: 'userName' }));
    expect(lastCall[0]).not.toHaveProperty('key');
  });

  it('Table.columns 默认折叠高级配置并隐藏摘要', () => {
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [{ title: '姓名', dataIndex: 'name', width: 120, align: 'center' }],
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    expandSetterGroup('列设置');

    expect(screen.getByLabelText('列1 标题')).toBeInTheDocument();
    expect(screen.getByLabelText('列1 字段')).toBeInTheDocument();
    expect(screen.queryByLabelText('列1 宽度')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('列1 对齐')).not.toBeInTheDocument();
    expect(screen.queryByText('w:120')).not.toBeInTheDocument();
    expect(screen.queryByText('center')).not.toBeInTheDocument();
  });

  it('Table.columns 展开高级配置后可编辑宽度和对齐', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [{ title: '姓名', dataIndex: 'name', width: 120, align: 'center' }],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchColumns={onPatchColumns}
        activeTab="props"
      />,
    );

    expandSetterGroup('列设置');

    fireEvent.click(screen.getByRole('button', { name: '展开列1高级配置' }));
    const widthInput = screen.getByLabelText('列1 宽度');
    const minWidthInput = screen.getByLabelText('列1 最小宽度');
    expect(
      widthInput.compareDocumentPosition(minWidthInput) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.change(widthInput, { target: { value: '140' } });
    expect(onPatchColumns).not.toHaveBeenCalled();
    fireEvent.blur(widthInput);

    let lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall[0]?.width).toBe(140);

    fireEvent.click(within(screen.getByLabelText('列1 对齐')).getByRole('radio', { name: '左' }));

    lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall[0]?.align).toBe('left');
  });

  it('Table.columns 高级字段只保留常用列配置', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [
        {
          title: '姓名',
          dataIndex: 'name',
          fixed: 'left',
          hidden: true,
        },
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

    expandSetterGroup('列设置');

    expect(screen.queryByText('fixed:left')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '展开列1高级配置' }));
    expect(screen.getByTitle('width')).toBeInTheDocument();
    expect(screen.getByTitle('列宽，支持数字或字符串宽度。')).toBeInTheDocument();
    expect(screen.getByLabelText('列1 固定')).toBeInTheDocument();
    expect(screen.getByLabelText('列1 隐藏')).toBeInTheDocument();
    expect(screen.getByLabelText('列1 省略')).toHaveAttribute('role', 'switch');
    expect(
      within(screen.getByLabelText('列1 固定')).getByRole('radio', { name: '左' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('列1 类名')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('列1 响应式 lg')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('列1 排序')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('列1 筛选项')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('列1 渲染')).not.toBeInTheDocument();

    const minWidthInput = screen.getByLabelText('列1 最小宽度');
    fireEvent.change(minWidthInput, {
      target: { value: '120' },
    });
    fireEvent.blur(minWidthInput);
    const lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall[0]?.minWidth).toBe(120);
  });

  it('Table.columns 同一时间只展开一列高级配置', () => {
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [
        { title: '姓名', dataIndex: 'name', width: 120 },
        { title: '邮箱', dataIndex: 'email', width: 160 },
      ],
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    expandSetterGroup('列设置');

    fireEvent.click(screen.getByRole('button', { name: '展开列1高级配置' }));
    expect(screen.getByLabelText('列1 宽度')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '展开列2高级配置' }));
    expect(screen.queryByLabelText('列1 宽度')).not.toBeInTheDocument();
    expect(screen.getByLabelText('列2 宽度')).toBeInTheDocument();
  });

  it('Table.columns 删除列前需要确认', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-3',
      component: 'Table',
      columns: [{ title: '姓名', dataIndex: 'name' }],
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tableContract}
        onPatchColumns={onPatchColumns}
        activeTab="props"
      />,
    );

    expandSetterGroup('列设置');

    fireEvent.click(screen.getByRole('button', { name: '删除列1' }));

    expect(screen.getByText('确定删除列1吗？')).toBeInTheDocument();
    expect(onPatchColumns).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('cancel-delete-column-0'));
    expect(screen.queryByText('确定删除列1吗？')).not.toBeInTheDocument();
    expect(onPatchColumns).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '删除列1' }));
    fireEvent.click(screen.getByTestId('confirm-delete-column-0'));

    expect(onPatchColumns).toHaveBeenCalledWith([]);
  });

  it('Table.columns 支持拖动列顺序', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-4',
      component: 'Table',
      columns: [
        { title: '姓名', dataIndex: 'name' },
        { title: '邮箱', dataIndex: 'email' },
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

    expandSetterGroup('列设置');

    vi.spyOn(screen.getByTestId('table-column-row-0'), 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 20,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(screen.getByTestId('table-column-row-1'), 'getBoundingClientRect').mockReturnValue({
      top: 20,
      bottom: 40,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(screen.getByTestId('table-column-drag-0'), {
      button: 0,
      pointerId: 1,
    });
    dispatchGlobalPointerEvent('pointermove', { clientY: 35 });
    dispatchGlobalPointerEvent('pointerup', { clientY: 35 });

    const lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall.map((column) => column.dataIndex)).toEqual(['email', 'name']);
  });

  it('Table.columns 拖拽悬停显示前后插入标记并按位置排序', () => {
    const onPatchColumns = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'table-4',
      component: 'Table',
      columns: [
        { title: '姓名', dataIndex: 'name' },
        { title: '邮箱', dataIndex: 'email' },
        { title: '电话', dataIndex: 'phone' },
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

    expandSetterGroup('列设置');

    const firstRow = screen.getByTestId('table-column-row-0');
    vi.spyOn(firstRow, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 20,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(screen.getByTestId('table-column-row-1'), 'getBoundingClientRect').mockReturnValue({
      top: 20,
      bottom: 40,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(screen.getByTestId('table-column-row-2'), 'getBoundingClientRect').mockReturnValue({
      top: 40,
      bottom: 60,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 40,
      toJSON: () => ({}),
    } as DOMRect);

    fireEvent.pointerDown(screen.getByTestId('table-column-drag-2'), {
      button: 0,
      pointerId: 2,
    });
    dispatchGlobalPointerEvent('pointermove', { clientY: 2 });
    expect(screen.getByTestId('table-column-drop-indicator')).toHaveAttribute(
      'data-drop-position',
      'before',
    );
    expect(screen.getByTestId('table-column-drop-indicator')).toHaveStyle({ top: '0px' });

    dispatchGlobalPointerEvent('pointermove', { clientY: 18 });
    expect(screen.getByTestId('table-column-drop-indicator')).toHaveAttribute(
      'data-drop-position',
      'after',
    );
    expect(screen.getByTestId('table-column-drop-indicator')).toHaveStyle({ top: '20px' });
    expect(document.body.style.cursor).toBe('grabbing');

    dispatchGlobalPointerEvent('pointerup', { clientY: 18 });

    const lastCall = onPatchColumns.mock.calls.at(-1)?.[0] as Array<Record<string, unknown>>;
    expect(lastCall.map((column) => column.dataIndex)).toEqual(['name', 'phone', 'email']);
  });

  it('Table.columns 使用 pointer 拖拽而不是浏览器原生拖拽', () => {
    const selectedNode: SchemaNode = {
      id: 'table-4',
      component: 'Table',
      columns: [
        { title: '姓名', dataIndex: 'name' },
        { title: '邮箱', dataIndex: 'email' },
      ],
    };

    render(<SetterPanel selectedNode={selectedNode} contract={tableContract} activeTab="props" />);

    expandSetterGroup('列设置');

    const dragHandle = screen.getByTestId('table-column-drag-0');
    expect(dragHandle).not.toHaveAttribute('draggable');

    fireEvent.pointerDown(dragHandle, { button: 0, pointerId: 3 });
    expect(document.body.style.cursor).toBe('grabbing');

    dispatchGlobalPointerEvent('pointerup');
    expect(document.body.style.cursor).toBe('');
  });

  it('Select.options 使用契约紧凑列表并回写 props', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'select-1',
      component: 'Select',
      props: {
        options: [{ label: '选项A', value: 'a', disabled: true }],
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={selectContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expect(screen.getAllByText('禁用').length).toBeGreaterThan(0);
    const labelInput = screen.getByLabelText('选项A 标签');
    fireEvent.change(labelInput, { target: { value: '选项B' } });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.blur(labelInput);

    let lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.options).toEqual([
      expect.objectContaining({ label: '选项B', value: 'a', disabled: true }),
    ]);

    fireEvent.click(screen.getByRole('button', { name: '展开选项A高级配置' }));
    fireEvent.click(screen.getByLabelText('选项A 禁用'));

    lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.options).toEqual([
      expect.objectContaining({ label: '选项A', value: 'a', disabled: false }),
    ]);
  });

  it('Tabs.items 使用契约紧凑列表并支持复杂字段 JSON 回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'tabs-1',
      component: 'Tabs',
      props: {
        items: [{ label: 'Tab A', key: 'tab-a', children: '内容A' }],
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={tabsContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const keyInput = screen.getByLabelText('Tab A Key');
    fireEvent.change(keyInput, { target: { value: 'tab-b' } });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.blur(keyInput);
    let lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.items).toEqual([
      expect.objectContaining({ label: 'Tab A', key: 'tab-b', children: '内容A' }),
    ]);

    fireEvent.click(screen.getByRole('button', { name: '展开Tab A高级配置' }));
    const childrenEditor = screen.getByLabelText('Tab A 内容');
    fireEvent.change(childrenEditor, {
      target: { value: '{"component":"Text","children":"详情"}' },
    });
    fireEvent.blur(childrenEditor);

    lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.items).toEqual([
      expect.objectContaining({
        children: { component: 'Text', children: '详情' },
      }),
    ]);
  });

  it('Timeline.items 使用 AntD v6 字段配置紧凑列表', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'timeline-1',
      component: 'Timeline',
      props: {
        items: [{ content: '提交申请', title: '开始', color: 'blue' }],
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={timelineContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const contentInput = screen.getByLabelText('提交申请 内容');
    fireEvent.change(contentInput, { target: { value: '审批通过' } });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.blur(contentInput);
    let lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.items).toEqual([
      expect.objectContaining({ content: '审批通过', title: '开始', color: 'blue' }),
    ]);

    fireEvent.click(screen.getByRole('button', { name: '展开提交申请高级配置' }));
    const colorInput = screen.getByLabelText('提交申请 颜色');
    fireEvent.change(colorInput, { target: { value: 'green' } });
    fireEvent.blur(colorInput);

    lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.items).toEqual([
      expect.objectContaining({ content: '提交申请', title: '开始', color: 'green' }),
    ]);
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
        activeTab="logic"
      />,
    );

    const editor = screen.getByLabelText('属性 JSON');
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

  it('Form 布局和校验触发使用契约 Setter 回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'form-1',
      component: 'Form',
      props: {
        labelCol: { span: 6 },
        wrapperCol: { span: 18 },
        validateTrigger: ['onChange'],
        scrollToFirstError: { focus: true },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={formContract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expandSetterGroup('布局');
    expandSetterGroup('校验');

    expect(screen.getByLabelText('labelCol 跨度')).toHaveValue(6);
    expect(screen.getByLabelText('wrapperCol 跨度')).toHaveValue(18);
    expect(screen.getByRole('switch', { name: '启用scrollToFirstError' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    const wrapperOffsetInput = screen.getByLabelText('wrapperCol 偏移');
    fireEvent.change(wrapperOffsetInput, {
      target: { value: '2' },
    });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.blur(wrapperOffsetInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      wrapperCol: { span: 18, offset: 2 },
    });

    fireEvent.click(screen.getByLabelText('validateTrigger onBlur'));
    expect(onPatchProps).toHaveBeenLastCalledWith({
      validateTrigger: ['onChange', 'onBlur'],
    });
  });

  it('Form 属性页按契约分组渲染配置项', () => {
    const selectedNode: SchemaNode = {
      id: 'form-grouped-props',
      component: 'Form',
      props: {
        name: 'searchForm',
        layout: 'horizontal',
        size: 'middle',
        disabled: false,
        validateTrigger: ['onChange'],
        tooltip: '字段提示',
      },
    };

    render(<SetterPanel selectedNode={selectedNode} contract={formContract} activeTab="props" />);

    expect(
      Array.from(document.querySelectorAll('[data-testid^="setter-group-"]')).map((node) =>
        node.getAttribute('data-testid'),
      ),
    ).toEqual([
      'setter-group-basic',
      'setter-group-layout',
      'setter-group-appearance',
      'setter-group-state',
      'setter-group-validation',
      'setter-group-feedback',
    ]);

    expect(within(screen.getByTestId('setter-group-basic')).getByLabelText('name')).toHaveValue(
      'searchForm',
    );

    expandSetterGroup('布局');
    expect(
      within(screen.getByTestId('setter-group-layout')).getByLabelText('layout'),
    ).toBeInTheDocument();

    expandSetterGroup('外观');
    expect(
      within(screen.getByTestId('setter-group-appearance')).getByLabelText('size'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('className')).not.toBeInTheDocument();

    expandSetterGroup('状态');
    expect(
      within(screen.getByTestId('setter-group-state')).getByLabelText('disabled'),
    ).toBeInTheDocument();

    expandSetterGroup('校验');
    expect(
      within(screen.getByTestId('setter-group-validation')).getByLabelText(
        'validateTrigger onChange',
      ),
    ).toBeInTheDocument();

    expandSetterGroup('提示反馈');
    expect(
      within(screen.getByTestId('setter-group-feedback')).getByLabelText('tooltip'),
    ).toHaveValue('字段提示');
  });

  it('Form.Item 属性页按契约分组渲染配置项', () => {
    const selectedNode: SchemaNode = {
      id: 'form-item-grouped-props',
      component: 'Form.Item',
      props: {
        name: 'enabled',
        label: '启用',
        labelCol: { span: 8 },
        valuePropName: 'checked',
        validateTrigger: ['onBlur'],
        help: '请选择启用状态',
        hidden: false,
        className: 'form-item-enabled',
      },
    };

    render(
      <SetterPanel selectedNode={selectedNode} contract={formItemContract} activeTab="props" />,
    );

    expect(
      Array.from(document.querySelectorAll('[data-testid^="setter-group-"]')).map((node) =>
        node.getAttribute('data-testid'),
      ),
    ).toEqual([
      'setter-group-basic',
      'setter-group-layout',
      'setter-group-binding',
      'setter-group-validation',
      'setter-group-feedback',
      'setter-group-state',
    ]);
    expect(screen.getByRole('button', { name: '收起字段绑定' })).toBeInTheDocument();

    expect(within(screen.getByTestId('setter-group-basic')).getByLabelText('label')).toHaveValue(
      '启用',
    );

    expandSetterGroup('布局');
    expect(
      within(screen.getByTestId('setter-group-layout')).getByLabelText('labelCol 跨度'),
    ).toHaveValue(8);

    expect(
      within(screen.getByTestId('setter-group-binding')).getByLabelText('name'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('setter-group-binding')).getByLabelText('valuePropName'),
    ).toHaveValue('checked');

    expandSetterGroup('校验');
    expect(
      within(screen.getByTestId('setter-group-validation')).getByLabelText(
        'validateTrigger onBlur',
      ),
    ).toBeInTheDocument();

    expandSetterGroup('提示反馈');
    expect(within(screen.getByTestId('setter-group-feedback')).getByLabelText('help')).toHaveValue(
      '请选择启用状态',
    );

    expandSetterGroup('状态');
    expect(
      within(screen.getByTestId('setter-group-state')).getByLabelText('hidden'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('setter-group-appearance')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('className')).not.toBeInTheDocument();
  });

  it('Form.Item 新增字段绑定与校验配置能正确回写', () => {
    const onPatchProps = vi.fn();
    const selectedNode: SchemaNode = {
      id: 'form-item-extra',
      component: 'Form.Item',
      props: {
        name: 'enabled',
        label: '启用',
        valuePropName: 'checked',
        labelCol: { span: 8 },
        validateTrigger: ['onBlur'],
        validateDebounce: 300,
        messageVariables: { label: '启用状态' },
        hidden: false,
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

    expandSetterGroup('布局');
    expandSetterGroup('字段绑定');
    expandSetterGroup('校验');

    expect(screen.getByLabelText('valuePropName')).toHaveValue('checked');
    expect(screen.getByLabelText('labelCol 跨度')).toHaveValue(8);
    expect(screen.getByLabelText('validateDebounce')).toHaveValue(300);

    const labelOffsetInput = screen.getByLabelText('labelCol 偏移');
    fireEvent.change(labelOffsetInput, {
      target: { value: '1' },
    });
    expect(onPatchProps).not.toHaveBeenCalled();
    fireEvent.blur(labelOffsetInput);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      labelCol: { span: 8, offset: 1 },
    });

    fireEvent.click(screen.getByLabelText('validateTrigger onChange'));
    expect(onPatchProps).toHaveBeenLastCalledWith({
      validateTrigger: ['onBlur', 'onChange'],
    });

    const messageVariablesEditor = screen.getByLabelText('messageVariables');
    fireEvent.change(messageVariablesEditor, {
      target: { value: '{"label":"开关"}' },
    });
    fireEvent.blur(messageVariablesEditor);
    expect(onPatchProps).toHaveBeenLastCalledWith({
      messageVariables: { label: '开关' },
    });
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

    expandSetterGroup('校验');

    const requiredSwitch = screen.getByRole('switch', { name: 'rules.required' });
    expect(requiredSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(requiredSwitch);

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

    expandSetterGroup('校验');

    const requiredSwitch = screen.getByRole('switch', { name: 'rules.required' });
    expect(requiredSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(requiredSwitch);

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

    expandSetterGroup('校验');

    const messageInput = screen.getByLabelText('rules.required.message') as HTMLInputElement;
    expect(messageInput.disabled).toBe(false);
    expect(messageInput.value).toBe('请输入手机号');

    fireEvent.change(messageInput, { target: { value: '手机号不能为空' } });
    fireEvent.blur(messageInput);

    expect(onPatchProps).toHaveBeenCalled();
    const lastPatch = onPatchProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(lastPatch.rules).toEqual([{ required: true, message: '手机号不能为空' }]);
  });

  it('leftValue setter 使用统一输入框并回写后端字段', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Append',
      version: '1.0.0',
      props: defineContractProps({
        targetData: {
          type: 'object',
          default: { __type__: 'leftValue', value: '' },
          setter: { type: 'leftValue' },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'gateway-append-1',
      component: 'Gateway.Append',
      props: { targetData: { __type__: 'leftValue', value: 'ctx.data' } },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    const input = screen.getByRole('textbox', { name: 'targetData' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'orders.rows' } });
    fireEvent.blur(input);

    expect(onPatchProps).toHaveBeenCalledWith({
      targetData: { __type__: 'leftValue', value: 'orders.rows' },
    });
  });

  it('file setter 支持在 fileId 和 variable 两种结构之间切换回写', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.MarkShade',
      version: '1.0.0',
      props: defineContractProps({
        fileData: {
          type: 'object',
          default: { __type__: 'fileId', value: '' },
          setter: { type: 'file' },
        },
      }),
    };

    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-file-1',
        component: 'Gateway.MarkShade',
        props: {
          fileData: { __type__: 'fileId', value: 'file-001' },
        },
      });

      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          activeTab="props"
          variableOptions={[
            {
              label: '上传文件 (uploadedFile)',
              path: 'uploadedFile',
              rawValue: 'uploadedFile',
              category: 'gateway',
              status: 'available',
            },
          ]}
        />
      );
    }

    render(<Host />);

    expect(screen.getByLabelText('fileData 文件值类型')).toHaveValue('fileId');

    const input = screen.getByRole('textbox', { name: 'fileData' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'file-002' } });
    fireEvent.blur(input);

    expect(onPatchProps).toHaveBeenLastCalledWith({
      fileData: { __type__: 'fileId', value: 'file-002' },
    });

    fireEvent.change(screen.getByLabelText('fileData 文件值类型'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('fileData 文件值类型')).toHaveValue('variable');
    });

    fireEvent.focus(screen.getByLabelText('fileData'));
    const optionButtons = await screen.findAllByRole('button', {
      name: /上传文件 \(uploadedFile\)/,
    });
    const fileOption = optionButtons.find((button) =>
      button.className.includes('var-select__menu-item'),
    );
    fireEvent.mouseDown(fileOption!);

    expect(onPatchProps).toHaveBeenLastCalledWith({
      fileData: { __type__: 'variable', value: 'uploadedFile' },
    });
  });

  it.each([
    'static/templates/空白证书申领表.docx',
    'P5r46zx8:static/templates/空白证书申领表.docx',
  ])('file setter 通过路径命令下载预览 %s', async (filePath) => {
    const onPatchProps = vi.fn();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const downloadedNames: string[] = [];
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      downloadedNames.push(this.download);
    });
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.projectFiles.downloadUrl')
        return 'http://localhost/file/browse/download';
      if (commandId === 'locode.projectFiles.previewUrl')
        return 'http://localhost/file/browse/preview';
      throw new Error('Path reads must not query a directory or resolve a historical file ID');
    });
    const contract: ComponentContract = {
      componentType: 'Gateway.Report',
      version: '1.0.0',
      props: defineContractProps({
        templateFile: {
          type: 'object',
          default: { __type__: 'filePath', value: '' },
          setter: { type: 'file', valueKinds: ['filePath', 'fileId', 'variable'] },
        },
      }),
    };

    render(
      <SetterPanel
        selectedNode={{
          id: 'gateway-report-path',
          component: 'Gateway.Report',
          props: { templateFile: { __type__: 'filePath', value: filePath } },
        }}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
        pluginContext={{ commands: { execute } }}
      />,
    );

    expect(screen.getByText('空白证书申领表.docx')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '下载' }));
    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('locode.projectFiles.downloadUrl', { filePath });
      expect(downloadedNames).toEqual(['空白证书申领表.docx']);
    });
    fireEvent.click(screen.getByRole('button', { name: '预览' }));
    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('locode.projectFiles.previewUrl', { filePath });
      expect(openSpy).toHaveBeenCalledWith(
        'http://localhost/file/browse/preview',
        '_blank',
        'noopener,noreferrer',
      );
    });
    clickSpy.mockRestore();
    openSpy.mockRestore();
  });

  it.each([
    {
      defaultFolderPath: 'blank-cert/templates',
      currentValue: '',
      folderPath: 'static/blank-cert/templates',
    },
    { defaultFolderPath: 'static/templates', currentValue: '', folderPath: 'static/templates' },
    { defaultFolderPath: undefined, currentValue: '', folderPath: 'static' },
    {
      defaultFolderPath: 'templates',
      currentValue: 'static/custom/old.docx',
      folderPath: 'static/custom',
    },
    {
      defaultFolderPath: 'templates',
      currentValue: 'other:static/foreign/old.docx',
      folderPath: 'static/templates',
    },
    {
      defaultFolderPath: 'templates',
      currentValue: 'P5r46zx8:outside/old.docx',
      folderPath: 'static/templates',
    },
  ])(
    'file setter 上传到当前项目 $folderPath 并原样回写完整 path',
    async ({ defaultFolderPath, currentValue, folderPath }) => {
      const onPatchProps = vi.fn();
      const returnedPath = `${folderPath}/返回改名.docx`;
      const execute = vi.fn(async (commandId: string) => {
        if (commandId === 'locode.projectFiles.loadLibrary') {
          return { libraryId: 'P5r46zx8', folderId: 'P5r46zx8' };
        }
        if (commandId === 'locode.projectFiles.upload') {
          return {
            fileId: 'file-002',
            fileName: '返回改名.docx',
            libraryId: 'P5r46zx8',
            folderPath,
            path: returnedPath,
          };
        }
        return undefined;
      });
      const contract: ComponentContract = {
        componentType: 'Gateway.Report',
        version: '1.0.0',
        props: defineContractProps({
          templateFile: {
            type: 'object',
            default: { __type__: 'filePath', value: '' },
            setter: {
              type: 'file',
              valueKinds: ['filePath', 'fileId', 'variable'],
              accept: '.docx',
              ...(defaultFolderPath ? { defaultFolderPath } : {}),
              resourceLabel: 'Word 模板文件',
            },
          },
        }),
      };
      render(
        <SetterPanel
          selectedNode={{
            id: 'gateway-report-upload',
            component: 'Gateway.Report',
            props: { templateFile: { __type__: 'filePath', value: currentValue } },
          }}
          contract={contract}
          onPatchProps={onPatchProps}
          activeTab="props"
          pluginContext={{ commands: { execute } }}
        />,
      );
      expect(screen.getByLabelText('上传 templateFile')).toHaveAttribute('accept', '.docx');
      const file = new File(['template'], '新模板.docx');
      fireEvent.change(screen.getByLabelText('上传 templateFile'), { target: { files: [file] } });
      await waitFor(() => {
        expect(execute).toHaveBeenCalledWith('locode.projectFiles.upload', {
          file,
          libraryId: 'P5r46zx8',
          applicationId: 'P5r46zx8',
          folderPath,
          fileName: '新模板.docx',
        });
        expect(onPatchProps).toHaveBeenLastCalledWith({
          templateFile: { __type__: 'filePath', value: returnedPath },
        });
      });
    },
  );

  it('file setter 不把缺失 path 的响应降级为 fileId', async () => {
    const onPatchProps = vi.fn();
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'locode.projectFiles.loadLibrary') return { libraryId: 'app-1' };
      if (commandId === 'locode.projectFiles.upload')
        return { fileId: 'file-1', fileName: 'a.txt' };
      return undefined;
    });
    render(
      <SetterPanel
        selectedNode={{ id: 'file-missing-path', component: 'Gateway.Report', props: {} }}
        contract={{
          componentType: 'Gateway.Report',
          version: '1.0.0',
          props: defineContractProps({
            templateFile: { type: 'object', setter: { type: 'file' } },
          }),
        }}
        onPatchProps={onPatchProps}
        activeTab="props"
        pluginContext={{ commands: { execute } }}
      />,
    );
    fireEvent.change(screen.getByLabelText('上传 templateFile'), {
      target: { files: [new File(['content'], 'a.txt')] },
    });
    expect(await screen.findByText('上传成功但未返回文件路径')).toBeInTheDocument();
    expect(onPatchProps).not.toHaveBeenCalled();
  });

  it.each(['filePath', 'fileId'] as const)(
    'file setter 静态选择器在 %s 模式保留明确引用类型',
    async (kind) => {
      const onPatchProps = vi.fn();
      const execute = vi.fn(async (commandId: string, payload?: unknown) => {
        if (commandId === 'locode.projectFiles.loadLibrary') return { libraryId: 'app-1' };
        if (commandId === 'locode.projectFiles.listFolder') {
          const folderId = (payload as { folderId: string }).folderId;
          if (folderId === 'app-1')
            return [
              { folderId: 'private-folder', folderName: 'attachments' },
              { folderId: 'static-folder', folderName: 'static' },
            ];
          if (folderId === 'static-folder')
            return [{ folderId: 'templates-folder', folderName: 'templates' }];
          if (folderId === 'templates-folder') return [{ fileId: 'file-1', fileName: '模板.xlsx' }];
        }
        return undefined;
      });
      render(
        <SetterPanel
          selectedNode={{
            id: 'static-picker',
            component: 'Gateway.Report',
            props: { templateFile: { __type__: kind, value: '' } },
          }}
          contract={{
            componentType: 'Gateway.Report',
            version: '1.0.0',
            props: defineContractProps({
              templateFile: { type: 'object', setter: { type: 'file' } },
            }),
          }}
          onPatchProps={onPatchProps}
          activeTab="props"
          pluginContext={{ commands: { execute } }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: '选择文件' }));
      fireEvent.click(await screen.findByRole('button', { name: 'templates' }));
      fireEvent.click(await screen.findByRole('button', { name: '模板.xlsx' }));
      expect(onPatchProps).toHaveBeenLastCalledWith({
        templateFile: {
          __type__: kind,
          value: kind === 'filePath' ? 'static/templates/模板.xlsx' : 'file-1',
        },
      });
      expect(screen.queryByRole('button', { name: 'attachments' })).not.toBeInTheDocument();
    },
  );

  it('typedValue 的 list-as-map 模式兼容旧数组值回显', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        queryParams: {
          type: 'any',
          default: {
            __type__: 'list-as-map',
            value: [],
          },
          setter: {
            type: 'typedValue',
            valueKinds: [
              'constant',
              'template',
              'variable',
              'json-string',
              'json-string-template',
              'list-as-map',
            ],
            columns: [{ key: 'key', label: '请求参数名', prop: { type: 'string', default: '' } }],
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'gateway-query-1',
      component: 'Gateway.Query',
      props: {
        queryParams: [{ key: 'orderId', template: '=params.orderId' }],
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('queryParams 值类型')).toHaveValue('list-as-map');
    const queryParamKeyInput = screen.getByRole('textbox', { name: 'queryParams-0-key' });
    fireEvent.mouseEnter(queryParamKeyInput.closest('.group')!);
    expect(queryParamKeyInput).toHaveValue('orderId');
    expect(screen.getByLabelText('queryParams 第 1 项 值类型')).toHaveValue('template');
  });

  it('typedValue 的 list-as-map 模式兼容旧 mapTable 对象值回显', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Desensitize',
      version: '1.0.0',
      props: defineContractProps({
        desensitizeFields: {
          type: 'any',
          default: {},
          setter: {
            type: 'typedValue',
            valueKinds: ['list-as-map', 'variable'],
          },
        },
      }),
    };
    const selectedNode: SchemaNode = {
      id: 'gateway-desensitize-1',
      component: 'Gateway.Desensitize',
      props: {
        desensitizeFields: {
          phone: 'phone',
        },
      },
    };

    render(
      <SetterPanel
        selectedNode={selectedNode}
        contract={contract}
        onPatchProps={onPatchProps}
        activeTab="props"
      />,
    );

    expect(screen.getByLabelText('desensitizeFields-0-value')).toHaveValue('phone');
    expect(screen.getByLabelText('desensitizeFields 值类型')).toHaveValue('list-as-map');
  });

  it('typedValue 的 queryParams 顶层可直接切到 variable 并按 variable 结构回写', async () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Query',
      version: '1.0.0',
      props: defineContractProps({
        queryParams: {
          type: 'any',
          default: {
            __type__: 'list-as-map',
            value: [],
          },
          setter: {
            type: 'typedValue',
            valueKinds: [
              'constant',
              'template',
              'variable',
              'json-string',
              'json-string-template',
              'list-as-map',
            ],
            allowCustomVariable: false,
            columns: [{ key: 'key', label: '请求参数名', prop: { type: 'string', default: '' } }],
          },
        },
      }),
    };

    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-query-1',
        component: 'Gateway.Query',
        props: {
          queryParams: {
            __type__: 'list-as-map',
            value: [],
          },
        },
      });

      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          activeTab="props"
          variableOptions={[
            {
              label: '查询结果 (query)',
              path: 'query',
              rawValue: 'query',
              category: 'gateway',
              status: 'available',
            },
          ]}
        />
      );
    }

    render(<Host />);

    fireEvent.change(screen.getByLabelText('queryParams 值类型'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('queryParams 值类型')).toHaveValue('variable');
    });

    fireEvent.focus(screen.getByLabelText('queryParams'));
    const optionButtons = await screen.findAllByRole('button', { name: /查询结果 \(query\)/ });
    const queryOption = optionButtons.find((button) =>
      button.className.includes('var-select__menu-item'),
    );
    fireEvent.mouseDown(queryOption!);

    expect(onPatchProps).toHaveBeenLastCalledWith({
      queryParams: {
        __type__: 'variable',
        value: 'query',
      },
    });
  });

  it('mapTable setter 可回写对象映射', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Append',
      version: '1.0.0',
      props: defineContractProps({
        fieldMap: {
          type: 'object',
          default: {},
          setter: { type: 'mapTable', keyLabel: '字段名', valueLabel: '计算表达式' },
        },
      }),
    };
    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-append-2',
        component: 'Gateway.Append',
        props: { fieldMap: {} },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.click(screen.getByRole('button', { name: '新增 fieldMap' }));
    expect(screen.getByText('字段名')).toBeInTheDocument();
    expect(screen.getByText('计算表达式')).toBeInTheDocument();
    fireEvent.mouseEnter(
      screen.getByRole('textbox', { name: 'fieldMap-0-key' }).closest('.group')!,
    );
    expect(screen.getByRole('combobox', { name: 'fieldMap 第 1 项 值类型' })).toHaveValue(
      'constant',
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'fieldMap-0-key' }), {
      target: { value: 'statusText' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'fieldMap-0-value' }), {
      target: { value: '=state.label' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      fieldMap: { statusText: '=state.label' },
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'fieldMap 第 1 项 值类型' }), {
      target: { value: 'variable' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      fieldMap: {
        statusText: {
          __type__: 'variable',
          value: '=state.label',
        },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: '删除 fieldMap 第 1 项' }));

    expect(screen.getByRole('button', { name: '确认删除 fieldMap 第 1 项' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '取消删除 fieldMap 第 1 项' })).toBeInTheDocument();
    expect(onPatchProps).toHaveBeenLastCalledWith({
      fieldMap: {
        statusText: {
          __type__: 'variable',
          value: '=state.label',
        },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: '取消删除 fieldMap 第 1 项' }));
    expect(
      screen.queryByRole('button', { name: '确认删除 fieldMap 第 1 项' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '删除 fieldMap 第 1 项' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除 fieldMap 第 1 项' }));

    expect(onPatchProps).toHaveBeenLastCalledWith({
      fieldMap: {},
    });
  });

  it('mapTable setter 支持表格布局', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Append',
      version: '1.0.0',
      props: defineContractProps({
        fieldMap: {
          type: 'object',
          default: {},
          setter: {
            type: 'mapTable',
            keyLabel: '字段名',
            valueLabel: '字段值',
            mapTableLayout: 'table',
          },
        },
      }),
    };
    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-append-3',
        component: 'Gateway.Append',
        props: { fieldMap: {} },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.click(screen.getByRole('button', { name: '新增 fieldMap' }));
    expect(screen.getByText('字段名')).toBeInTheDocument();
    expect(screen.getByText('字段值')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'fieldMap-0-key' }), {
      target: { value: 'name' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'fieldMap-0-value' }), {
      target: { value: '张三' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      fieldMap: { name: '张三' },
    });

    fireEvent.mouseEnter(
      screen.getByRole('textbox', { name: 'fieldMap-0-key' }).closest('.group')!,
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'fieldMap 第 1 项 值类型' }), {
      target: { value: 'template' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      fieldMap: {
        name: {
          __type__: 'template',
          value: '张三',
        },
      },
    });
  });

  it('mapTable setter 新增行使用配置的首个 valueKind', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.SqlRun',
      version: '1.0.0',
      props: defineContractProps({
        runParams: {
          type: 'object',
          default: {},
          setter: {
            type: 'mapTable',
            keyLabel: '参数名',
            valueLabel: '参数值',
            valueKinds: ['variable', 'template', 'constant'],
          },
        },
      }),
    };
    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-sql-run-1',
        component: 'Gateway.SqlRun',
        props: { runParams: {} },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.click(screen.getByRole('button', { name: '新增 runParams' }));

    expect(onPatchProps).toHaveBeenLastCalledWith({
      runParams: {
        field1: {
          __type__: 'variable',
          value: '',
        },
      },
    });
    fireEvent.mouseEnter(
      screen.getByRole('textbox', { name: 'runParams-0-key' }).closest('.group')!,
    );
    expect(screen.getByRole('combobox', { name: 'runParams 第 1 项 值类型' })).toHaveValue(
      'variable',
    );
  });

  it('stringList setter 可编辑字符串数组', () => {
    const onPatchProps = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Gateway.Check',
      version: '1.0.0',
      props: defineContractProps({
        ruleRefTableMate: {
          type: 'array',
          default: [],
          setter: { type: 'stringList' },
        },
      }),
    };
    function Host() {
      const [selectedNode, setSelectedNode] = useState<SchemaNode>({
        id: 'gateway-check-1',
        component: 'Gateway.Check',
        props: { ruleRefTableMate: [] },
      });
      return (
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            setSelectedNode((prev) => ({
              ...prev,
              props: {
                ...(prev.props ?? {}),
                ...patch,
              },
            }));
          }}
          activeTab="props"
        />
      );
    }

    render(<Host />);

    fireEvent.click(screen.getByRole('button', { name: '新增' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'ruleRefTableMate-0' }), {
      target: { value: 'T_DEMO' },
    });

    expect(onPatchProps).toHaveBeenLastCalledWith({
      ruleRefTableMate: ['T_DEMO'],
    });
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
    const button = candidates.find((node) => node.textContent?.trim().startsWith(path)) as
      | HTMLButtonElement
      | undefined;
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
        mapOptionToValue={(option) =>
          option.path.startsWith('state.') ? option.path.slice('state.'.length) : option.path
        }
        mapOptionToLabel={(option) =>
          option.path.startsWith('state.') ? option.path.slice('state.'.length) : option.path
        }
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
      expect(screen.getByText('方法')).toBeInTheDocument();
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

    const removeButton = screen.getByLabelText('移除 query()');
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

    fireEvent.click(screen.getByLabelText('移除 missingMethod()'));

    await waitFor(() => {
      expect(screen.queryByText('missingMethod()')).toBeNull();
    });
  });

  it('页面事件页渲染工具栏分组，并支持搜索和折叠', async () => {
    render(
      <SetterPanel
        activeTab="events"
        schema={{
          ...createPageSchema(),
          name: 'HomePage',
          lifecycle: {
            onLoad: [{ type: 'callMethod', name: 'query' }],
          },
          watchers: [
            {
              watch: ['state.loading'],
              methodName: 'query',
              handler: [{ type: 'callMethod', name: 'query' }],
              enabled: true,
            },
          ],
        }}
        onPatchSchema={vi.fn()}
      />,
    );

    expect(screen.getByText('当前页面')).toBeInTheDocument();
    expect(screen.getByText('HomePage')).toBeInTheDocument();
    expect(screen.getByText('页面生命周期')).toBeInTheDocument();
    expect(screen.getByText('页面监听器')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('搜索事件'), { target: { value: 'state.loading' } });

    await waitFor(() => {
      expect(screen.getAllByText('state.loading').length).toBeGreaterThan(0);
      expect(screen.getByText('没有匹配的事件设置。')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '收起页面监听器' }));

    await waitFor(() => {
      expect(screen.queryAllByText('state.loading')).toHaveLength(0);
    });

    fireEvent.click(screen.getByRole('button', { name: '展开页面监听器' }));

    await waitFor(() => {
      expect(screen.getAllByText('state.loading').length).toBeGreaterThan(0);
    });
  });

  it('组件事件页复用事件工具栏和分组，并支持搜索和只看已配置', () => {
    const contract: ComponentContract = {
      componentType: 'Table',
      version: '1.0.0',
      props: {},
      events: {
        onChange: { params: [] },
        onSelect: { params: [] },
      },
    };
    const selectedNode: SchemaNode = {
      id: 'data-table',
      component: 'Table',
      events: {
        onChange: [{ type: 'callMethod', name: 'query' }],
      },
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={selectedNode}
        contract={contract}
        schema={createPageSchema()}
        onPatchEvents={vi.fn()}
      />,
    );

    expect(screen.getByText('当前节点')).toBeInTheDocument();
    expect(screen.getByText('Table')).toBeInTheDocument();
    expect(screen.getByText('ID: data-table')).toBeInTheDocument();
    expect(screen.getByText('组件事件')).toBeInTheDocument();
    expect(screen.getByText('onChange')).toBeInTheDocument();
    expect(screen.getByText('值、分页、筛选或排序变化时触发')).toBeInTheDocument();
    expect(screen.getByText('onSelect')).toBeInTheDocument();
    expect(screen.getByText('选择项变化时触发')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('搜索事件'), { target: { value: 'onSelect' } });

    expect(screen.queryByText('onChange')).not.toBeInTheDocument();
    expect(screen.getByText('onSelect')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('搜索事件'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '只看已配置' }));

    expect(screen.getByText('onChange')).toBeInTheDocument();
    expect(screen.queryByText('onSelect')).not.toBeInTheDocument();
  });

  it('组件事件方法绑定仍写入 node.events[eventName]', async () => {
    const onPatchEvents = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Table',
      version: '1.0.0',
      props: {},
      events: {
        onSelect: { params: [] },
      },
    };
    const selectedNode: SchemaNode = {
      id: 'data-table',
      component: 'Table',
      events: {},
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={selectedNode}
        contract={contract}
        schema={createPageSchema()}
        onPatchEvents={onPatchEvents}
      />,
    );

    const input = screen.getByLabelText('onSelect method bind');
    fireEvent.focus(input);

    await waitFor(() => {
      expect(screen.getByText('query()')).toBeInTheDocument();
    });

    fireEvent.mouseDown(screen.getByText('query()'));

    expect(onPatchEvents).toHaveBeenCalledWith({
      onSelect: [{ type: 'callMethod', name: 'query' }],
    });
  });

  it('空组件事件显示辅助入口并打开辅助弹框', async () => {
    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={createPageSchema()}
        onPatchSchema={vi.fn()}
        onPatchEvents={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));

    expect(await screen.findByTestId('event-assist-dialog')).toBeInTheDocument();
    expect(screen.getByText('点击后做什么？')).toBeInTheDocument();
    expect(screen.getByText('打开弹窗')).toBeInTheDocument();
    expect(screen.getByText('什么都不做')).toBeInTheDocument();
    expect(screen.queryByLabelText('搜索事件辅助')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '弹窗' })).not.toBeInTheDocument();
    expect(screen.queryByText('绑定已有方法：query')).not.toBeInTheDocument();
  });

  it('Model 组件事件支持新增自定义事件并规范化为 onXxx', () => {
    const onPatchEvents = vi.fn();
    const modelContract: ComponentContract = {
      componentType: 'Model',
      version: '1.0.0',
      props: {},
      events: {},
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'model-record-form',
          component: 'Model',
          events: {},
        }}
        contract={modelContract}
        schema={createPageSchema()}
        onPatchEvents={onPatchEvents}
      />,
    );

    expect(screen.queryByText('新增 onClick')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('自定义事件名'), { target: { value: 'save' } });
    fireEvent.click(screen.getByRole('button', { name: '新增自定义事件' }));

    expect(onPatchEvents).toHaveBeenCalledWith({ onSave: [] });
  });

  it('Model 自定义事件阻止重复和非法事件名', () => {
    const onPatchEvents = vi.fn();
    const modelContract: ComponentContract = {
      componentType: 'Model',
      version: '1.0.0',
      props: {},
      events: {},
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'model-record-form',
          component: 'Model',
          events: {
            onSave: [{ type: 'callMethod', name: 'query' }],
          },
        }}
        contract={modelContract}
        schema={createPageSchema()}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.change(screen.getByLabelText('自定义事件名'), { target: { value: 'onSave' } });
    fireEvent.click(screen.getByRole('button', { name: '新增自定义事件' }));

    expect(screen.getByRole('alert')).toHaveTextContent('事件 onSave 已存在。');
    expect(onPatchEvents).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('自定义事件名'), { target: { value: 'save.done' } });
    fireEvent.click(screen.getByRole('button', { name: '新增自定义事件' }));

    expect(screen.getByRole('alert')).toHaveTextContent('事件名必须是字母开头的英文标识符');
    expect(onPatchEvents).not.toHaveBeenCalled();
  });

  it('组件事件支持外部请求直接打开指定事件辅助', async () => {
    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={createPageSchema()}
        onPatchSchema={vi.fn()}
        onPatchEvents={vi.fn()}
        eventAssistOpenRequest={{ eventName: 'onClick', requestId: 1 }}
      />,
    );

    expect(await screen.findByTestId('event-assist-dialog')).toBeInTheDocument();
    expect(screen.getByText('点击后做什么？')).toBeInTheDocument();
  });

  it('Button onClick 辅助选择什么都不做时不写入 schema 或事件', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={createPageSchema()}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /什么都不做/ }));

    expect(onPatchSchema).not.toHaveBeenCalled();
    expect(onPatchEvents).not.toHaveBeenCalled();
    expect(screen.queryByTestId('event-assist-dialog')).not.toBeInTheDocument();
  });

  it('Button onClick 辅助可创建 Modal、方法并绑定事件', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();
    const onEventAssistNavigate = vi.fn();

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={createPageSchema()}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
        onEventAssistNavigate={onEventAssistNavigate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /^打开弹窗 弹出一个空窗口/ }));
    expect(screen.getByRole('button', { name: /新建/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('名称')).toHaveValue('弹窗');
    fireEvent.click(screen.getByTestId('event-assist-apply'));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.dialogs?.[0]).toMatchObject({
      id: 'buttonDialog',
      component: 'Modal',
      props: { title: '弹窗' },
      events: {
        onCancel: [{ type: 'callMethod', name: 'closeButtonDialog' }],
      },
      children: [],
    });
    expect(schemaPatch.methods?.openButtonDialog?.body).toEqual([
      { type: 'modal', id: 'buttonDialog', open: true },
    ]);
    expect(schemaPatch.methods?.closeButtonDialog?.body).toEqual([
      { type: 'modal', id: 'buttonDialog', open: false },
    ]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onClick: [{ type: 'callMethod', name: 'openButtonDialog' }],
    });
    expect(onEventAssistNavigate).toHaveBeenCalledWith({ type: 'subview', treeId: 'dialogs.0' });
  });

  it('Button onClick 辅助可选择已有 Modal，不重复创建弹窗', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();
    const schema: PageSchema = {
      ...createPageSchema(),
      dialogs: [
        {
          id: 'userDialog',
          component: 'Modal',
          props: { title: '用户详情' },
        },
      ],
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={schema}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /^打开弹窗 弹出一个空窗口/ }));
    fireEvent.click(screen.getByRole('button', { name: /使用已有/ }));
    expect(screen.getByLabelText('选择弹窗')).toHaveValue('userDialog');
    fireEvent.click(screen.getByTestId('event-assist-apply'));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.dialogs).toBeUndefined();
    expect(schemaPatch.methods?.openButtonDialog?.body).toEqual([
      { type: 'modal', id: 'userDialog', open: true },
    ]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onClick: [{ type: 'callMethod', name: 'openButtonDialog' }],
    });
  });

  it('Button onClick 辅助创建弹窗时不再展示内容模式配置', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={createPageSchema()}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /^打开弹窗 弹出一个空窗口/ }));
    expect(screen.queryByText('嵌入页面模块')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('event-assist-apply'));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.dialogs?.[0].children).toEqual([]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onClick: [{ type: 'callMethod', name: 'openButtonDialog' }],
    });
  });

  it('Button onClick 辅助在名称冲突时自动追加后缀', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();
    const baseSchema = createPageSchema();
    const schema: PageSchema = {
      ...baseSchema,
      dialogs: [
        {
          id: 'buttonDialog',
          component: 'Modal',
          props: { title: '已有弹窗' },
        },
      ],
      methods: {
        ...(baseSchema.methods ?? {}),
        openButtonDialog: {
          body: [{ type: 'modal', id: 'buttonDialog', open: true }],
        },
        closeButtonDialog: {
          body: [{ type: 'modal', id: 'buttonDialog', open: false }],
        },
      },
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={schema}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /^打开弹窗 弹出一个空窗口/ }));
    fireEvent.click(screen.getByTestId('event-assist-apply'));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.dialogs?.[1]).toMatchObject({
      id: 'buttonDialog2',
      component: 'Modal',
    });
    expect(schemaPatch.methods?.openButtonDialog2?.body).toEqual([
      { type: 'modal', id: 'buttonDialog2', open: true },
    ]);
    expect(schemaPatch.methods?.closeButtonDialog2?.body).toEqual([
      { type: 'modal', id: 'buttonDialog2', open: false },
    ]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onClick: [{ type: 'callMethod', name: 'openButtonDialog2' }],
    });
  });

  it('Button onClick 辅助显示提示时只配置提示文字', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={createPageSchema()}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /^显示提示/ }));
    fireEvent.change(screen.getByLabelText('提示文字'), { target: { value: '保存成功' } });
    fireEvent.click(screen.getByTestId('event-assist-apply'));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.methods?.handleButtonClickMessage?.body).toEqual([
      { type: 'message', level: 'success', content: '保存成功' },
    ]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onClick: [{ type: 'callMethod', name: 'handleButtonClickMessage' }],
    });
  });

  it('Button onClick 辅助跳转页面时只配置目标页面', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();
    const pluginContext: PluginContext = {
      filesystem: {
        queryFileOptions: vi.fn(() => [
          { rawValue: 'attendance-node', remoteId: 'attendance', label: '考勤页面' },
        ]),
      } as PluginContext['filesystem'],
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'button-1',
          component: 'Button',
          children: '按钮',
          events: {},
        }}
        contract={buttonContract}
        schema={createPageSchema()}
        pluginContext={pluginContext}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onClick 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /^跳转页面/ }));
    fireEvent.change(screen.getByLabelText('目标页面'), { target: { value: 'attendance' } });
    fireEvent.click(screen.getByTestId('event-assist-apply'));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.methods?.handleButtonClickNavigate?.body).toEqual([
      { type: 'navigate', to: 'attendance' },
    ]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onClick: [{ type: 'callMethod', name: 'handleButtonClickNavigate' }],
    });
  });

  it('Table onChange 辅助生成分页筛选排序状态与事件参数映射', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'data-table',
          component: 'Table',
          events: {},
        }}
        contract={tableContract}
        schema={createPageSchema()}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onChange 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /同步分页\/筛选\/排序/ }));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.state?.dataTableData?.default).toMatchObject({
      pageDesc: { pageNo: 1, pageSize: 10, totalRows: 0 },
      filters: {},
      sorter: {},
    });
    expect(schemaPatch.methods?.handleDataTableChange?.params).toEqual([
      'pagination',
      'filters',
      'sorter',
    ]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onChange: [
        {
          type: 'callMethod',
          name: 'handleDataTableChange',
          params: {
            pagination: '{{ event[0] }}',
            filters: '{{ event[1] }}',
            sorter: '{{ event[2] }}',
          },
        },
      ],
    });
  });

  it('Table rowSelection.onChange 辅助生成选中行状态并合并 rowSelection', async () => {
    const onPatchSchema = vi.fn();
    const onPatchProps = vi.fn();
    const onPatchEvents = vi.fn();

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'data-table',
          component: 'Table',
          props: {
            rowSelection: {
              preserveSelectedRowKeys: true,
            },
          },
          events: {},
        }}
        contract={tableContract}
        schema={createPageSchema()}
        onPatchSchema={onPatchSchema}
        onPatchProps={onPatchProps}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 rowSelection.onChange 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /保存选中行/ }));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    expect(schemaPatch.state?.dataTableSelection?.default).toEqual({
      selectedRowKeys: [],
      selectedRows: [],
    });
    expect(schemaPatch.methods?.handleDataTableSelectionChange?.params).toEqual([
      'selectedRowKeys',
      'selectedRows',
      'info',
    ]);
    expect(onPatchProps).toHaveBeenCalledWith({
      rowSelection: {
        preserveSelectedRowKeys: true,
        type: 'checkbox',
        selectedRowKeys: '{{ state.dataTableSelection.selectedRowKeys }}',
      },
    });
    expect(onPatchEvents).toHaveBeenCalledWith({
      'rowSelection.onChange': [
        {
          type: 'callMethod',
          name: 'handleDataTableSelectionChange',
          params: {
            selectedRowKeys: '{{ event[0] }}',
            selectedRows: '{{ event[1] }}',
            info: '{{ event[2] }}',
          },
        },
      ],
    });
  });

  it('Modal 关闭事件辅助生成关闭当前弹窗的方法', async () => {
    const onPatchSchema = vi.fn();
    const onPatchEvents = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Modal',
      version: '1.0.0',
      props: {},
      events: {
        onCancel: { params: [] },
      },
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={{
          id: 'userDialog',
          component: 'Modal',
          props: { title: '用户详情' },
          events: {},
        }}
        contract={contract}
        schema={createPageSchema()}
        onPatchSchema={onPatchSchema}
        onPatchEvents={onPatchEvents}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '打开 onCancel 辅助配置' }));
    fireEvent.click(await screen.findByRole('button', { name: /关闭当前对话框/ }));

    const schemaPatch = onPatchSchema.mock.calls[0]?.[0] as Partial<PageSchema>;
    const methodName = Object.keys(schemaPatch.methods ?? {}).find((name) => name !== 'query');
    expect(methodName).toBeTruthy();
    expect(schemaPatch.methods?.[methodName!]?.body).toEqual([
      { type: 'modal', id: 'userDialog', open: false },
    ]);
    expect(onPatchEvents).toHaveBeenCalledWith({
      onCancel: [{ type: 'callMethod', name: methodName }],
    });
  });

  it('组件事件启用开关写入 eventMeta 且不清空事件方法', async () => {
    const onPatchEvents = vi.fn();
    const onPatchEventMeta = vi.fn();
    const contract: ComponentContract = {
      componentType: 'Table',
      version: '1.0.0',
      props: {},
      events: {
        onChange: { params: [] },
      },
    };
    const selectedNode: SchemaNode = {
      id: 'data-table',
      component: 'Table',
      events: {
        onChange: [{ type: 'callMethod', name: 'query' }],
      },
    };

    render(
      <SetterPanel
        activeTab="events"
        selectedNode={selectedNode}
        contract={contract}
        schema={createPageSchema()}
        onPatchEvents={onPatchEvents}
        onPatchEventMeta={onPatchEventMeta}
      />,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'onChange event handler 启用监听' }));

    expect(onPatchEventMeta).toHaveBeenCalledWith({
      onChange: {
        enabled: false,
      },
    });
    expect(onPatchEvents).not.toHaveBeenCalled();
    expect(screen.getByText('query()')).toBeInTheDocument();
  });

  it('生命周期启用开关写入 lifecycleMeta 且保留 lifecycle 方法', async () => {
    const onPatchSchema = vi.fn();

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
          onPatchSchema={(patch) => {
            onPatchSchema(patch);
            setSchema((prev) => ({ ...prev, ...patch }));
          }}
        />
      );
    }

    render(<Host />);

    fireEvent.click(screen.getByRole('switch', { name: 'onLoad lifecycle handler 启用监听' }));

    await waitFor(() => {
      expect(onPatchSchema).toHaveBeenLastCalledWith({
        lifecycleMeta: {
          onLoad: {
            enabled: false,
          },
        },
      });
      expect(screen.getByText('query()')).toBeInTheDocument();
    });
  });

  it('watcher 启用开关写入 watchers enabled', async () => {
    const onPatchSchema = vi.fn();

    function Host() {
      const [schema, setSchema] = useState<PageSchema>({
        ...createPageSchema(),
        watchers: [
          {
            watch: ['state.loading'],
            methodName: 'query',
            handler: [{ type: 'callMethod', name: 'query' }],
            enabled: true,
          },
        ],
      });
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

    fireEvent.click(screen.getByRole('switch', { name: 'watcher-1-handler 启用监听' }));

    await waitFor(() => {
      const watcherPatchCall = onPatchSchema.mock.calls
        .map((call) => call[0] as Partial<PageSchema>)
        .reverse()
        .find((patch) => Array.isArray(patch.watchers));
      expect(watcherPatchCall?.watchers?.[0]?.enabled).toBe(false);
    });
  });

  it('watcher 删除前使用行内二次确认', async () => {
    const onPatchSchema = vi.fn();

    function Host() {
      const [schema, setSchema] = useState<PageSchema>({
        ...createPageSchema(),
        watchers: [
          {
            watch: ['state.loading'],
            methodName: 'query',
            handler: [{ type: 'callMethod', name: 'query' }],
            enabled: true,
          },
        ],
      });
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

    fireEvent.click(screen.getByRole('button', { name: '删除监听器 #1' }));

    expect(screen.getByText('确定删除该监听器吗？')).toBeInTheDocument();
    expect(onPatchSchema).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('cancel-delete-watcher'));
    expect(screen.queryByText('确定删除该监听器吗？')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '删除监听器 #1' }));
    fireEvent.click(screen.getByTestId('confirm-delete-watcher'));

    await waitFor(() => {
      expect(onPatchSchema).toHaveBeenLastCalledWith({ watchers: [] });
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
    fireEvent.click(screen.getByRole('button', { name: /新增监听器|Add watcher/ }));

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
    fireEvent.click(screen.getByRole('button', { name: /新增监听器|Add watcher/ }));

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
        .find(
          (patch) =>
            Array.isArray(patch.watchers) &&
            patch.watchers.length > 0 &&
            Array.isArray(patch.watchers[0]?.watch),
        );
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
    fireEvent.click(screen.getByRole('button', { name: /新增监听器|Add watcher/ }));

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
        .find(
          (patch) =>
            Array.isArray(patch.watchers) &&
            patch.watchers.length > 0 &&
            Array.isArray(patch.watchers[0]?.watch),
        );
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

describe('SetterPanel/AgentBubble configuration', () => {
  it('hides fixed dimensions only while an inline chat fills its container', () => {
    let saved: SchemaNode = {
      id: 'agent-fill',
      component: 'AgentBubble',
      props: { displayMode: 'inline', width: 760, height: 620 },
    };
    function Host() {
      const [node, setNode] = useState(saved);
      return (
        <SetterPanel
          activeTab="props"
          selectedNode={node}
          contract={agentBubbleContract}
          onPatchProps={(patch) => {
            saved = { ...node, props: { ...node.props, ...patch } };
            setNode(saved);
          }}
        />
      );
    }
    render(<Host />);
    expandSetterGroup('基础');
    expect(screen.getByText('默认模型')).toBeInTheDocument();
    expandSetterGroup('布局');
    expect(screen.getByText('撑满容器')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'width' })).toHaveValue(760);
    fireEvent.click(screen.getByRole('switch', { name: 'fillContainer' }));
    expect(screen.queryByRole('spinbutton', { name: 'width' })).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: 'height' })).not.toBeInTheDocument();
    expect(saved.props).toMatchObject({ width: 760, height: 620, fillContainer: true });
    fireEvent.click(screen.getByRole('switch', { name: 'fillContainer' }));
    expect(screen.getByRole('spinbutton', { name: 'width' })).toHaveValue(760);
  });

  it('shows Chinese attachment controls and preserves hidden values on save and reload', () => {
    const onPatchProps = vi.fn();
    let saved: SchemaNode = {
      id: 'agent',
      component: 'AgentBubble',
      props: { allowUpload: true, attachmentDisplay: 'dropzone' },
    };
    function Host() {
      const [node, setNode] = useState(saved);
      return (
        <SetterPanel
          activeTab="props"
          selectedNode={node}
          contract={agentBubbleContract}
          onPatchProps={(patch) => {
            onPatchProps(patch);
            saved = { ...node, props: { ...node.props, ...patch } };
            setNode(saved);
          }}
        />
      );
    }
    const { unmount } = render(<Host />);
    expandSetterGroup('上传');
    expect(screen.getByText('附件区域布局')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'allowUpload' }));
    expect(onPatchProps).toHaveBeenLastCalledWith({ allowUpload: false });
    expect(screen.queryByText('附件区域布局')).not.toBeInTheDocument();
    expect(saved.props?.attachmentDisplay).toBe('dropzone');
    unmount();
    render(<Host />);
    expandSetterGroup('上传');
    expect(screen.getByRole('switch', { name: 'allowUpload' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: 'allowUpload' }));
    expect(screen.getByText('附件区域布局')).toBeInTheDocument();
    expect(saved.props?.attachmentDisplay).toBe('dropzone');
    expandSetterGroup('侧栏');
    expect(screen.getByText('显示会话侧栏')).toBeInTheDocument();
    expect(screen.getByText('侧栏宽度')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'conversationListWidth' })).toHaveValue(200);
    fireEvent.click(screen.getByRole('switch', { name: 'showConversationList' }));
    expect(screen.queryByText('侧栏宽度')).not.toBeInTheDocument();
    expandSetterGroup('输入框');
    expect(screen.getByRole('spinbutton', { name: 'inputMaxRows' })).toHaveValue(4);
  });
});
