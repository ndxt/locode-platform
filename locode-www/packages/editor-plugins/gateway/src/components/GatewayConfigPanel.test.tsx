import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatValidationIssue, useDiagnosticStore } from '@shenbi/editor-ui';
import type { GatewayNode } from '../types';
import { GatewayConfigPanel } from './GatewayConfigPanel';

afterEach(() => {
  cleanup();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

function createGatewayNode(
  kind: GatewayNode['data']['kind'],
  config: Record<string, unknown>,
): GatewayNode {
  return {
    id: `node-${kind}`,
    type: kind,
    position: { x: 0, y: 0 },
    data: {
      kind,
      label: kind,
      config,
    },
  } as GatewayNode;
}

describe('GatewayConfigPanel', () => {
  it.each([
    ['sql-query', 'lucide-database', '#f59e0b'],
    ['query', 'lucide-search', '#f59e0b'],
    ['sql-run', 'lucide-play', '#f59e0b'],
    ['http', 'lucide-globe', '#3b82f6'],
    ['user-filter', 'lucide-funnel', '#64748b'],
    ['branch', 'lucide-git-branch', '#ec4899'],
  ] as const)(
    'shows the %s contract icon and color in its property header',
    (kind, icon, color) => {
      const onUpdateConfig = vi.fn();
      const { container } = render(
        <GatewayConfigPanel
          selectedNode={createGatewayNode(kind, {})}
          onUpdateConfig={onUpdateConfig}
        />,
      );
      const headerIcon = container.querySelector(
        '.gateway-config-panel__header .gateway-config-panel__icon',
      );
      expect(headerIcon?.querySelector(`svg.${icon}`)).toBeInTheDocument();
      expect(headerIcon).toHaveStyle({ backgroundColor: color });
      expect(onUpdateConfig).not.toHaveBeenCalled();
    },
  );

  it('通过 SetterPanel 渲染 script 的后端字段，并通过 code 弹窗确认回写 scriptText', async () => {
    const onUpdateConfig = vi.fn();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('script', {
          scriptType: 'js',
          scriptText: 'return 1;',
        })}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    const scriptType = screen.getByRole('combobox', { name: 'scriptType' });
    const scriptText = screen.getByRole('textbox', { name: 'scriptText' });

    expect(scriptType).toBeInTheDocument();
    expect(scriptText).toBeInTheDocument();
    expect(scriptText).toHaveAttribute('readonly');
    expect(screen.queryByLabelText('code')).not.toBeInTheDocument();

    fireEvent.focus(scriptText);
    expect(screen.getByTestId('monaco-dialog')).toHaveAttribute('data-language', 'javascript');

    fireEvent.change(screen.getByLabelText('monaco-editor'), {
      target: { value: 'return 2;' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    await waitFor(() => {
      expect(onUpdateConfig).toHaveBeenCalledWith(
        'node-script',
        expect.objectContaining({
          scriptType: 'js',
          scriptText: 'return 2;',
        }),
      );
    });
  });

  it('SQL 与 Python 脚本 code 字段按契约语言打开弹窗', () => {
    const { unmount } = render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('sql-query', {
          databaseId: 'db-main',
          querySql: 'select 1',
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('textbox', { name: 'querySql' }));
    expect(screen.getByTestId('monaco-dialog')).toHaveAttribute('data-language', 'sql');

    unmount();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('script', {
          scriptType: 'python',
          scriptText: 'return 1',
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('textbox', { name: 'scriptText' }));
    expect(screen.getByTestId('monaco-dialog')).toHaveAttribute('data-language', 'python');
  });

  it('记录匹配节点使用结构化字段列表和受约束算法 Setter', () => {
    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('record-match', {
          leftData: { __type__: 'variable', value: 'leftRecords' },
          rightData: { __type__: 'variable', value: 'rightRecords' },
          matchFields: [
            {
              leftField: 'name',
              rightField: 'fullName',
              algorithm: 'jaroWinkler',
              weight: 2,
            },
          ],
          blockingFields: [
            {
              leftField: 'tenantId',
              rightField: 'tenantId',
              algorithm: 'exact',
            },
          ],
          threshold: 0.8,
          maxCandidatesPerLeft: 20,
          dedupeMode: false,
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    expect((screen.getByLabelText('leftData 值类型') as HTMLSelectElement).value).toBe('variable');
    expect((screen.getByLabelText('rightData 值类型') as HTMLSelectElement).value).toBe('variable');
    expect(screen.getByRole('button', { name: '添加匹配字段' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '添加阻断字段' })).toBeTruthy();

    const matchRow = screen.getByTestId('compact-list-matchFields-row-0');
    expect((within(matchRow).getByLabelText(/左字段$/) as HTMLInputElement).value).toBe('name');
    expect((within(matchRow).getByLabelText(/右字段$/) as HTMLInputElement).value).toBe('fullName');
    fireEvent.click(within(matchRow).getByRole('button', { name: /展开|expand/i }));
    expect(
      (within(matchRow).getByRole('combobox', { name: /匹配算法$/ }) as HTMLSelectElement).value,
    ).toBe('jaroWinkler');
    expect((within(matchRow).getByLabelText(/权重$/) as HTMLInputElement).valueAsNumber).toBe(2);

    const blockingRow = screen.getByTestId('compact-list-blockingFields-row-0');
    fireEvent.click(within(blockingRow).getByRole('button', { name: /展开|expand/i }));
    expect(within(blockingRow).getByRole('radiogroup', { name: /阻断算法$/ })).toBeTruthy();

    expect(
      (screen.getByRole('spinbutton', { name: 'threshold' }) as HTMLInputElement).valueAsNumber,
    ).toBe(0.8);
    expect(
      (
        screen.getByRole('spinbutton', {
          name: 'maxCandidatesPerLeft',
        }) as HTMLInputElement
      ).valueAsNumber,
    ).toBe(20);
    expect(screen.getByRole('switch', { name: 'dedupeMode' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('结构探查与 SQL 分析节点使用数据源、SQL 和参数映射 Setter', () => {
    const { unmount } = render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('schema-inspect', {
          databaseId: 'db-main',
          schema: 'public',
          objectName: 'user_%',
          objectTypes: 'TABLE,VIEW',
          maxObjects: 200,
          includeColumns: true,
          includeIndexes: true,
          includeForeignKeys: true,
          includeSystemSchema: false,
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    expect(screen.getByRole('combobox', { name: 'databaseId' })).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'schema' }) as HTMLInputElement).value).toBe(
      'public',
    );
    expect((screen.getByRole('textbox', { name: 'objectName' }) as HTMLInputElement).value).toBe(
      'user_%',
    );
    expect((screen.getByRole('textbox', { name: 'objectTypes' }) as HTMLInputElement).value).toBe(
      'TABLE,VIEW',
    );
    expect(
      (screen.getByRole('spinbutton', { name: 'maxObjects' }) as HTMLInputElement).valueAsNumber,
    ).toBe(200);
    expect(
      screen.getByRole('switch', { name: 'includeColumns' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      screen.getByRole('switch', { name: 'includeSystemSchema' }).getAttribute('aria-checked'),
    ).toBe('false');

    unmount();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('sql-analyze', {
          sql: 'select * from users where id = :id',
          dialect: 'postgresql',
          sampleParams: {},
          expandOnly: false,
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    const sqlInput = screen.getByRole('textbox', { name: 'sql' });
    expect(sqlInput.hasAttribute('readonly')).toBe(true);
    fireEvent.click(sqlInput);
    expect(screen.getByTestId('monaco-dialog').getAttribute('data-language')).toBe('sql');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect((screen.getByRole('textbox', { name: 'dialect' }) as HTMLInputElement).value).toBe(
      'postgresql',
    );
    expect(screen.getByRole('button', { name: '新增 sampleParams' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'expandOnly' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('所有 Gateway 节点固定显示基础字段，并能把 name 回写为节点标题', () => {
    const onUpdateConfig = vi.fn();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('query', {
          description: '原说明',
          exceptionAsError: true,
          logLevel: 'debug',
          queryType: 'get',
        })}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    expect(screen.getByRole('textbox', { name: 'name' })).toHaveValue('query');
    expect(screen.getByRole('textbox', { name: 'description' })).toHaveValue('原说明');
    expect(screen.getByRole('switch', { name: 'exceptionAsError' })).toBeChecked();
    expect(screen.getByRole('option', { name: '调试日志' })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'name' }), {
      target: { value: '获取在运行的所有项目' },
    });
    fireEvent.blur(screen.getByRole('textbox', { name: 'name' }));

    expect(onUpdateConfig).toHaveBeenCalledWith(
      'node-query',
      expect.objectContaining({
        description: '原说明',
        exceptionAsError: true,
        logLevel: 'debug',
        queryType: 'get',
      }),
      { label: '获取在运行的所有项目' },
    );
  });

  it('description 基础字段使用 textarea，并能编辑多行内容', () => {
    const onUpdateConfig = vi.fn();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('update', {
          description: '第一行',
          updateType: 'update',
        })}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    const descriptionField = screen.getByLabelText('description') as HTMLTextAreaElement;
    expect(descriptionField.tagName).toBe('TEXTAREA');

    fireEvent.change(descriptionField, {
      target: { value: '第一行\n第二行说明' },
    });
    fireEvent.blur(descriptionField);

    expect(onUpdateConfig).toHaveBeenCalledWith(
      'node-update',
      expect.objectContaining({
        description: '第一行\n第二行说明',
        updateType: 'update',
      }),
    );
  });

  it('end 节点的 returnData 使用 typedValue 选择器，并兼容字符串常量回显', () => {
    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('end', {
          resultType: 'data',
          returnData: 'result.ok',
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('returnData 值类型')).toHaveValue('constant');
    expect(screen.getByLabelText('returnData')).toHaveValue('result.ok');
  });

  it('end 节点的 returnData 变量模式只从传入候选项中选择，并按 variable 结构回写', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('end', {
          resultType: 'data',
          returnData: '',
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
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
            {
              label: '请求体',
              path: '__request_body',
              rawValue: '__request_body',
              category: 'gateway',
              status: 'available',
            },
          ]}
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

    onUpdateConfig.mockClear();

    fireEvent.focus(screen.getByLabelText('returnData'));

    const queryButtons = await screen.findAllByRole('button', { name: /查询结果 \(query\)/ });
    const queryOption = queryButtons.find((button) =>
      button.className.includes('var-select__menu-item'),
    );
    fireEvent.mouseDown(queryOption!);

    expect(onUpdateConfig).toHaveBeenCalledWith(
      'node-end',
      expect.objectContaining({
        resultType: 'data',
        returnData: {
          __type__: 'variable',
          value: 'query',
        },
      }),
      undefined,
    );
  });

  it('分支节点条件通过统一 Setter 回写，并补齐稳定 id 与顺序', () => {
    const onUpdateConfig = vi.fn();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('branch', {
          conditions: [{ id: 'condition-a', name: '条件A', expression: 'a > 1', order: 1 }],
          elseBranch: true,
        })}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    const conditionNameInput = screen.getByRole('textbox', { name: 'conditions-0-name' });

    fireEvent.change(conditionNameInput!, {
      target: { value: '库存足够' },
    });

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-branch',
      expect.objectContaining({
        conditions: [{ id: 'condition-a', name: '库存足够', expression: 'a > 1', order: 1 }],
        elseBranch: true,
      }),
    );
  });

  it('start 节点的 HTTP 镜像字段为只读', () => {
    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('start', {
          httpMethod: 'POST',
          path: '/orders/create',
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    const methodInput = screen.getByRole('textbox', { name: 'httpMethod' }) as HTMLInputElement;
    const pathInput = screen.getByRole('textbox', { name: 'path' }) as HTMLInputElement;

    expect(methodInput).toHaveAttribute('readonly');
    expect(pathInput).toHaveAttribute('readonly');
  });

  it('query 节点属性显示国际化标签，并为枚举下拉显示中文选项', () => {
    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('query', {
          desensitize: true,
          queryType: 'get',
          tableId: 'meta_table',
          withChildrenDeep: 1,
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    expect(screen.getByText('脱敏查询')).toBeInTheDocument();
    expect(screen.getByText('追加请求参数')).toBeInTheDocument();
    expect(screen.getByText('子级深度')).toBeInTheDocument();
    expect(screen.queryByText('返回分页信息')).not.toBeInTheDocument();
    expect(screen.getByTitle('desensitize')).toBeInTheDocument();
    expect(screen.getByTitle('是否对查询结果中的敏感字段进行脱敏处理。')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '单条查询' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '列表查询' })).toBeInTheDocument();
  });

  it('query 节点配置面板按合约顺序渲染字段', () => {
    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('query', {
          desensitize: false,
          queryType: 'get',
          tableId: 'meta_table',
          withChildrenDeep: 1,
          isAppendRequestParams: false,
          queryParams: {
            __type__: 'list-as-map',
            value: [],
          },
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    const tableId = screen.getByLabelText('tableId');
    const queryType = screen.getByLabelText('queryType');
    const withChildrenDeep = screen.getByLabelText('withChildrenDeep');
    const queryParamsAdd = screen.getByRole('button', { name: '新增 queryParams' });
    const isAppendRequestParams = screen.getByLabelText('isAppendRequestParams');
    const desensitize = screen.getByLabelText('desensitize');
    const name = screen.getByLabelText('name');

    expect(
      tableId.compareDocumentPosition(queryType) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      queryType.compareDocumentPosition(withChildrenDeep) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      withChildrenDeep.compareDocumentPosition(queryParamsAdd) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      queryParamsAdd.compareDocumentPosition(isAppendRequestParams) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      isAppendRequestParams.compareDocumentPosition(desensitize) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      desensitize.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('query 节点的 queryParams 使用 mapTable 行回写普通对象', () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('query', {
          queryType: 'get',
          tableId: 'meta_order',
          queryParams: {},
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
        />
      );
    }

    render(<Host />);

    fireEvent.click(screen.getByRole('button', { name: '新增 queryParams' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'queryParams-0-key' }), {
      target: { value: 'orderId' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'queryParams-0-value' }), {
      target: { value: '=__request_params.orderId' },
    });

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'get',
        tableId: 'meta_order',
        queryParams: { orderId: '=__request_params.orderId' },
      }),
      undefined,
    );
  });

  it('query 节点仅在 list 查询时显示分页返回选项，切回 get 时重置分页开关', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('query', {
          queryType: 'get',
          tableId: 'meta_order',
          isReturnPageInfo: false,
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
        />
      );
    }

    render(<Host />);

    expect(screen.queryByRole('switch', { name: 'isReturnPageInfo' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'isAppendRequestParams' })).toBeInTheDocument();

    const queryTypeSelect = screen.getByRole('combobox', {
      name: 'queryType',
    }) as HTMLSelectElement;
    const listValue = Array.from(queryTypeSelect.options).find(
      (option) => option.text === '列表查询',
    )?.value;
    const getValue = Array.from(queryTypeSelect.options).find(
      (option) => option.text === '单条查询',
    )?.value;

    fireEvent.change(queryTypeSelect, { target: { value: listValue } });

    expect(screen.getByRole('switch', { name: 'isReturnPageInfo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'isReturnPageInfo' }));
    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'list',
        tableId: 'meta_order',
        isReturnPageInfo: true,
      }),
      undefined,
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'queryType' }), {
      target: { value: getValue },
    });

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'get',
        tableId: 'meta_order',
        isReturnPageInfo: false,
      }),
      undefined,
    );
  });

  it('query 节点切到 list 查询时会把分页默认值写入真实配置', () => {
    const onUpdateConfig = vi.fn();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('query', {
          queryType: 'get',
          tableId: 'meta_order',
        })}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    const queryTypeSelect = screen.getByRole('combobox', {
      name: 'queryType',
    }) as HTMLSelectElement;
    const listValue = Array.from(queryTypeSelect.options).find(
      (option) => option.text === '列表查询',
    )?.value;

    fireEvent.change(queryTypeSelect, { target: { value: listValue } });

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'list',
        tableId: 'meta_order',
        queryParams: {},
        isAppendRequestParams: false,
        sort: '',
        order: '',
        pageNo: 1,
        pageSize: 20,
        isReturnPageInfo: true,
        desensitize: false,
      }),
    );
  });

  it('query 节点排序字段使用 typedValue，常量和变量会回写到独立 sort/order 字段', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('query', {
          queryType: 'list',
          tableId: 'meta_order',
          sort: 'addTime',
          order: 'desc',
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
          variableOptions={[
            {
              label: '排序字段 (__request_params.sort)',
              path: '__request_params.sort',
              rawValue: '__request_params.sort',
              category: 'gateway',
              status: 'available',
            },
            {
              label: '排序方向 (__request_params.order)',
              path: '__request_params.order',
              rawValue: '__request_params.order',
              category: 'gateway',
              status: 'available',
            },
          ]}
        />
      );
    }

    render(<Host />);

    expect(screen.getByLabelText('sort 值类型')).toHaveValue('constant');
    expect(screen.getByLabelText('order 值类型')).toHaveValue('constant');

    const sortInput = screen.getByLabelText('sort') as HTMLInputElement;
    expect(sortInput.type).toBe('text');
    expect(sortInput).toHaveValue('addTime');

    fireEvent.change(sortInput, { target: { value: 'userName' } });
    fireEvent.blur(sortInput);

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'list',
        tableId: 'meta_order',
        sort: 'userName',
        order: 'desc',
      }),
      undefined,
    );

    fireEvent.change(screen.getByLabelText('order 值类型'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('order 值类型')).toHaveValue('variable');
    });

    fireEvent.focus(screen.getByLabelText('order'));
    const optionButtons = await screen.findAllByRole('button', {
      name: /排序方向 \(__request_params\.order\)/,
    });
    const orderOption = optionButtons.find((button) =>
      button.className.includes('var-select__menu-item'),
    );
    fireEvent.mouseDown(orderOption!);

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'list',
        tableId: 'meta_order',
        sort: 'userName',
        order: {
          __type__: 'variable',
          value: '__request_params.order',
        },
      }),
      undefined,
    );
  });

  it('query 节点分页字段使用 typedValue，常量回写 number 且变量回写结构化值', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('query', {
          queryType: 'list',
          tableId: 'meta_order',
          pageNo: 1,
          pageSize: 20,
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
          variableOptions={[
            {
              label: '请求页码 (__request_params.pageNo)',
              path: '__request_params.pageNo',
              rawValue: '__request_params.pageNo',
              category: 'gateway',
              status: 'available',
            },
            {
              label: '每页数量 (__request_params.pageSize)',
              path: '__request_params.pageSize',
              rawValue: '__request_params.pageSize',
              category: 'gateway',
              status: 'available',
            },
          ]}
        />
      );
    }

    render(<Host />);

    expect(screen.getByLabelText('pageNo 值类型')).toHaveValue('constant');
    expect(screen.getByLabelText('pageSize 值类型')).toHaveValue('constant');

    const pageNoInput = screen.getByLabelText('pageNo') as HTMLInputElement;
    expect(pageNoInput.type).toBe('number');
    expect(pageNoInput).toHaveValue(1);

    fireEvent.change(pageNoInput, { target: { value: '3' } });
    fireEvent.blur(pageNoInput);

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'list',
        tableId: 'meta_order',
        pageNo: 3,
        pageSize: 20,
      }),
      undefined,
    );

    fireEvent.change(screen.getByLabelText('pageSize 值类型'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('pageSize 值类型')).toHaveValue('variable');
    });

    fireEvent.focus(screen.getByLabelText('pageSize'));
    const optionButtons = await screen.findAllByRole('button', {
      name: /每页数量 \(__request_params\.pageSize\)/,
    });
    const pageSizeOption = optionButtons.find((button) =>
      button.className.includes('var-select__menu-item'),
    );
    fireEvent.mouseDown(pageSizeOption!);

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'list',
        tableId: 'meta_order',
        pageNo: 3,
        pageSize: {
          __type__: 'variable',
          value: '__request_params.pageSize',
        },
      }),
      undefined,
    );
  });

  it('sql-query 节点按 firstRowAsObject/offlineFile/isPaging 显示互斥查询字段', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('sql-query', {
          databaseId: 'main',
          querySql: 'select * from demo',
          firstRowAsObject: false,
          offlineFile: false,
          offlineFileFormat: 'json',
          isPaging: false,
          isReturnPageInfo: false,
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
        />
      );
    }

    render(<Host />);

    expect(screen.getByRole('switch', { name: 'offlineFile' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'isPaging' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'offlineFileFormat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'isReturnPageInfo' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'offlineFile' }));
    expect(screen.getByRole('combobox', { name: 'offlineFileFormat' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'isPaging' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'offlineFile' }));
    expect(screen.queryByRole('combobox', { name: 'offlineFileFormat' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'isPaging' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'isPaging' }));
    expect(screen.getByRole('switch', { name: 'isReturnPageInfo' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'firstRowAsObject' }));

    await waitFor(() => {
      expect(screen.queryByRole('switch', { name: 'offlineFile' })).not.toBeInTheDocument();
      expect(screen.queryByRole('switch', { name: 'isPaging' })).not.toBeInTheDocument();
      expect(screen.queryByRole('switch', { name: 'isReturnPageInfo' })).not.toBeInTheDocument();
      expect(onUpdateConfig).toHaveBeenLastCalledWith(
        'node-sql-query',
        expect.objectContaining({
          firstRowAsObject: true,
          offlineFile: false,
          isReturnPageInfo: false,
        }),
        undefined,
      );
    });
  });

  it('http 节点按 method/bodyType 显示请求体和文件字段', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('http', {
          httpServiceId: 'svc-http',
          method: 'get',
          respondType: 'file',
          bodyType: 'json',
          fileFieldName: 'upload',
          file: { fileId: 'file-1' },
          body: {
            __type__: 'template',
            value: '{"name":"demo"}',
          },
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
        />
      );
    }

    render(<Host />);

    const respondTypeSelect = screen.getByRole('combobox', {
      name: 'respondType',
    }) as HTMLSelectElement;
    expect(
      Array.from(respondTypeSelect.options).some((option) => option.value.endsWith(':file')),
    ).toBe(true);
    expect(screen.queryByRole('combobox', { name: 'bodyType' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'body' })).not.toBeInTheDocument();

    const methodSelect = screen.getByRole('combobox', { name: 'method' }) as HTMLSelectElement;
    const postValue = Array.from(methodSelect.options).find(
      (option) => option.text.toLowerCase() === 'post' || option.value.endsWith(':post'),
    )?.value;

    fireEvent.change(methodSelect, {
      target: { value: postValue },
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'bodyType' })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'body' })).toBeInTheDocument();
    });
    await waitFor(() => {
      const nextRespondTypeSelect = screen.getByRole('combobox', {
        name: 'respondType',
      }) as HTMLSelectElement;
      expect(
        Array.from(nextRespondTypeSelect.options).some((option) => option.value.endsWith(':file')),
      ).toBe(false);
      expect(onUpdateConfig).toHaveBeenLastCalledWith(
        'node-http',
        expect.objectContaining({
          method: 'post',
          respondType: 'json',
        }),
        undefined,
      );
    });

    const bodyTypeSelect = screen.getByRole('combobox', { name: 'bodyType' }) as HTMLSelectElement;
    const fileValue = Array.from(bodyTypeSelect.options).find(
      (option) => option.text.toLowerCase() === 'file' || option.value.endsWith(':file'),
    )?.value;
    const jsonValue = Array.from(bodyTypeSelect.options).find(
      (option) => option.text === 'json',
    )?.value;

    fireEvent.change(bodyTypeSelect, {
      target: { value: fileValue },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('fileFieldName')).toBeInTheDocument();
      expect(screen.getByLabelText('file')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'bodyType' }), {
      target: { value: jsonValue },
    });

    await waitFor(() => {
      expect(screen.queryByLabelText('fileFieldName')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('file')).not.toBeInTheDocument();
    });
  });

  it('loop-start 节点按 cycleType 显示循环对象、区间和树遍历字段', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('loop-start', {
          cycleType: 'forEach',
          loopObject: 'items',
          rangeBegin: 1,
          rangeEnd: 10,
          rangeStep: 2,
          traverseType: 'breadthFirst',
          childrenField: 'nodes',
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
        />
      );
    }

    render(<Host />);

    expect(screen.getByLabelText('loopObject')).toBeInTheDocument();
    expect(screen.queryByLabelText('source')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('rangeBegin')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('childrenField')).not.toBeInTheDocument();

    const cycleTypeSelect = screen.getByRole('combobox', {
      name: 'cycleType',
    }) as HTMLSelectElement;
    const rangeValue = Array.from(cycleTypeSelect.options).find(
      (option) => option.text === '区间循环',
    )?.value;
    const traverseTreeValue = Array.from(cycleTypeSelect.options).find(
      (option) => option.text === '树遍历',
    )?.value;

    fireEvent.change(cycleTypeSelect, { target: { value: rangeValue } });

    await waitFor(() => {
      expect(screen.getByLabelText('rangeBegin')).toBeInTheDocument();
      expect(screen.getByLabelText('rangeEnd')).toBeInTheDocument();
      expect(screen.queryByLabelText('loopObject')).not.toBeInTheDocument();
      expect(onUpdateConfig).toHaveBeenLastCalledWith(
        'node-loop-start',
        expect.objectContaining({
          cycleType: 'range',
          loopObject: '',
          traverseType: 'depthFirst',
          childrenField: 'children',
        }),
        undefined,
      );
    });

    fireEvent.change(screen.getByRole('combobox', { name: 'cycleType' }), {
      target: { value: traverseTreeValue },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('loopObject')).toBeInTheDocument();
      expect(screen.getByLabelText('childrenField')).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'traverseType' })).toBeInTheDocument();
      expect(screen.queryByLabelText('rangeBegin')).not.toBeInTheDocument();
    });
  });

  it('query 节点的 tableId 使用命令型下拉并回写元数据表 ID', async () => {
    const onUpdateConfig = vi.fn();
    const pluginContext = {
      commands: {
        execute: vi.fn(async (commandId: string) => {
          if (commandId === 'locode.database.listMetadataTableOptions') {
            return {
              options: [
                {
                  value: 'meta_customer',
                  label: '客户 (CUSTOMER)',
                  groupLabel: '主库 (postgresql)',
                },
                {
                  value: 'meta_order',
                  label: '订单 (ORDER)',
                  groupLabel: '主库 (postgresql)',
                },
              ],
            };
          }
          return { options: [] };
        }),
      },
    };

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('query', {
          queryType: 'get',
          tableId: 'meta_customer',
        })}
        onUpdateConfig={onUpdateConfig}
        pluginContext={pluginContext as any}
      />,
    );

    const tableSelect = screen.getByRole('combobox', { name: 'tableId' }) as HTMLSelectElement;
    await waitFor(() => {
      expect(tableSelect.querySelector('optgroup[label="主库 (postgresql)"]')).not.toBeNull();
    });

    fireEvent.change(tableSelect, { target: { value: 'string:meta_order' } });

    expect(pluginContext.commands.execute).toHaveBeenCalledWith(
      'locode.database.listMetadataTableOptions',
      undefined,
    );
    expect(onUpdateConfig).toHaveBeenCalledWith(
      'node-query',
      expect.objectContaining({
        queryType: 'get',
        tableId: 'meta_order',
      }),
    );
  });

  it('sqlRun 节点的 databaseId 使用命令型下拉并回写数据库 ID', async () => {
    const onUpdateConfig = vi.fn();
    const pluginContext = {
      commands: {
        execute: vi.fn(async (commandId: string) => {
          if (commandId === 'locode.database.listBoundResourceOptions') {
            return {
              options: [
                {
                  value: 'svc-main',
                  label: '主库 (postgresql)',
                },
                {
                  value: 'svc-report',
                  label: '报表库 (mysql)',
                },
              ],
            };
          }
          return { options: [] };
        }),
      },
    };

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('sql-run', {
          databaseId: 'svc-main',
          runSql: 'update demo set name = :name where id = :id',
        })}
        onUpdateConfig={onUpdateConfig}
        pluginContext={pluginContext as any}
      />,
    );

    const databaseSelect = screen.getByRole('combobox', {
      name: 'databaseId',
    }) as HTMLSelectElement;
    await waitFor(() => {
      expect(screen.getByRole('option', { name: '报表库 (mysql)' })).toBeInTheDocument();
    });

    fireEvent.change(databaseSelect, { target: { value: 'string:svc-report' } });

    expect(pluginContext.commands.execute).toHaveBeenCalledWith(
      'locode.database.listBoundResourceOptions',
      undefined,
    );
    expect(onUpdateConfig).toHaveBeenCalledWith(
      'node-sql-run',
      expect.objectContaining({
        databaseId: 'svc-report',
        runSql: 'update demo set name = :name where id = :id',
      }),
    );
  });

  it('createFlow 节点的 flowCode 使用命令型下拉并回写流程代码', async () => {
    const onUpdateConfig = vi.fn();
    const pluginContext = {
      commands: {
        execute: vi.fn(async (commandId: string) => {
          if (commandId === 'locode.flow.listGatewayFlowOptions') {
            return {
              options: [
                { value: '27c775ee132c', label: '请假审批流程' },
                { value: 'abcdef123456', label: '报销流程', flowVersion: 1 },
              ],
            };
          }
          return { options: [] };
        }),
      },
    };

    render(
      <GatewayConfigPanel
        fileId="api-flow-options"
        moduleId="business-module"
        selectedNode={createGatewayNode('create-flow', {
          flowCode: '27c775ee132c',
        })}
        onUpdateConfig={onUpdateConfig}
        pluginContext={pluginContext as any}
      />,
    );

    const flowCodeSelect = screen.getByRole('combobox', {
      name: 'flowCode',
    }) as HTMLSelectElement;
    await waitFor(() => {
      expect(screen.getByRole('option', { name: '报销流程' })).toBeInTheDocument();
    });

    fireEvent.change(flowCodeSelect, { target: { value: 'string:abcdef123456' } });

    expect(pluginContext.commands.execute).toHaveBeenCalledWith(
      'locode.flow.listGatewayFlowOptions',
      { fileId: 'api-flow-options', moduleId: 'business-module' },
    );
    expect(onUpdateConfig).toHaveBeenCalledWith(
      'node-create-flow',
      expect.objectContaining({
        flowCode: 'abcdef123456',
      }),
    );
    expect(onUpdateConfig.mock.calls[0]?.[1]).not.toHaveProperty('flowVersion');
    expect(onUpdateConfig.mock.calls[0]?.[1]).not.toHaveProperty('optParams.flowVersion');
  });

  it('createFlow 模块切换重新加载流程选项，保留当前流程编码', async () => {
    const onUpdateConfig = vi.fn();
    const selectedNode = createGatewayNode('create-flow', { flowCode: 'flow-a' });
    const execute = vi.fn(async (_commandId: string, payload: { moduleId: string }) => ({
      options: [{ value: `flow-${payload.moduleId}`, label: `模块 ${payload.moduleId} 流程` }],
    }));
    const pluginContext = { commands: { execute } } as any;
    const { rerender } = render(
      <GatewayConfigPanel
        fileId="api-module-switch"
        moduleId="a"
        selectedNode={selectedNode}
        onUpdateConfig={onUpdateConfig}
        pluginContext={pluginContext}
      />,
    );
    await screen.findByRole('option', { name: '模块 a 流程' });
    rerender(
      <GatewayConfigPanel
        fileId="api-module-switch"
        moduleId="b"
        selectedNode={selectedNode}
        onUpdateConfig={onUpdateConfig}
        pluginContext={pluginContext}
      />,
    );
    await screen.findByRole('option', { name: '模块 b 流程' });
    expect(execute).toHaveBeenLastCalledWith('locode.flow.listGatewayFlowOptions', {
      fileId: 'api-module-switch',
      moduleId: 'b',
    });
    expect(screen.queryByRole('option', { name: '模块 a 流程' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'flowCode', exact: true })).toHaveValue(
      'string:flow-a',
    );
    expect(onUpdateConfig).not.toHaveBeenCalled();
  });

  it('createFlow 正确回显并保留动态流程模板，不加载固定选项', async () => {
    const onUpdateConfig = vi.fn();
    const execute = vi.fn(async () => {
      throw new Error('不应查询流程列表');
    });
    render(
      <GatewayConfigPanel
        fileId="api-dynamic-flow"
        moduleId="business-module"
        selectedNode={createGatewayNode('create-flow', {
          flowCode: { __type__: 'template', value: '=node_mapping.flowCode' },
        })}
        onUpdateConfig={onUpdateConfig}
        pluginContext={{ commands: { execute } } as any}
      />,
    );
    const field = screen.getByRole('textbox', { name: 'flowCode', exact: true });
    expect(field).toHaveTextContent('=node_mapping.flowCode');
    expect(onUpdateConfig).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    fireEvent.blur(field);
    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-create-flow',
      expect.objectContaining({
        flowCode: { __type__: 'template', value: '=node_mapping.flowCode' },
      }),
    );
    expect(screen.queryByText('加载失败')).not.toBeInTheDocument();
  });

  it('sqlRun 节点的 runParams 直接显示多参数映射并回写普通对象', () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('sql-run', {
          databaseId: 'svc-main',
          runSql: 'update users set status = :status where user_code in (:userCode)',
          isBatch: false,
          runParams: {},
        }),
      );

      return (
        <GatewayConfigPanel
          selectedNode={selectedNode}
          onUpdateConfig={(nodeId, config, patch) => {
            onUpdateConfig(nodeId, config, patch);
            setSelectedNode((prev) => ({
              ...prev,
              data: {
                ...prev.data,
                ...(patch?.label ? { label: patch.label } : {}),
                config,
              },
            }));
          }}
        />
      );
    }

    render(<Host />);

    expect(screen.getByText('暂无映射')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '新增 runParams' }));
    const userCodeKey = screen.getByRole('textbox', { name: 'runParams-0-key' });
    fireEvent.change(userCodeKey, {
      target: { value: 'userCode' },
    });
    fireEvent.mouseEnter(userCodeKey.closest('.group')!);
    fireEvent.change(screen.getByRole('combobox', { name: 'runParams 第 1 项 值类型' }), {
      target: { value: 'constant' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'runParams-0-value' }), {
      target: { value: '=__request_body.userCode' },
    });

    fireEvent.click(screen.getByRole('button', { name: '新增 runParams' }));
    const statusKey = screen.getByRole('textbox', { name: 'runParams-1-key' });
    fireEvent.change(statusKey, {
      target: { value: 'status' },
    });
    fireEvent.mouseEnter(statusKey.closest('.group')!);
    fireEvent.change(screen.getByRole('combobox', { name: 'runParams 第 2 项 值类型' }), {
      target: { value: 'constant' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'runParams-1-value' }), {
      target: { value: '=__request_body.status' },
    });

    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      'node-sql-run',
      expect.objectContaining({
        databaseId: 'svc-main',
        runSql: 'update users set status = :status where user_code in (:userCode)',
        isBatch: false,
        isAppendRequestParams: false,
        runParams: {
          userCode: '=__request_body.userCode',
          status: '=__request_body.status',
        },
      }),
      undefined,
    );
  });

  it('Gateway 节点配置不显示 Logic JSON 区块', () => {
    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('query', {
          queryType: 'get',
          tableId: 'meta_table',
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    expect(screen.queryByText('LOGIC JSON')).not.toBeInTheDocument();
  });

  it.each(['error', 'warning', 'info'] as const)(
    '节点属性仅在对应输入框下显示一次 error，不显示聚合汇总（%s）',
    async (level) => {
      useDiagnosticStore.getState().replaceFileDiagnostics('gateway-api-1', {
        gateway: [
          {
            level,
            code: 'gateway.nodeConfigRequired',
            messageKey: 'validation.gateway.nodeConfigRequired',
            params: { node: 'query', field: 'tableId' },
            target: { path: '/nodes/0/config/tableId', nodeId: 'node-query', fieldKey: 'tableId' },
          },
          {
            level: 'warning',
            code: 'gateway.nodeUnreachable',
            messageKey: 'validation.reportText',
            params: { text: 'node-wide-problem-only-in-console' },
            target: { path: '/nodes/0', nodeId: 'node-query' },
          },
        ],
      });

      render(
        <GatewayConfigPanel
          fileId="gateway-api-1"
          pluginContext={{ commands: { execute: vi.fn(async () => ({ options: [] })) } } as any}
          selectedNode={createGatewayNode('query', {
            queryType: 'get',
            tableId: '',
          })}
          onUpdateConfig={vi.fn()}
        />,
      );

      expect(screen.getByTitle('tableId')).toHaveTextContent('元数据表 *');
      await waitFor(() => {
        const field = screen.getByRole('combobox', { name: 'tableId' });
        if (level === 'error') expect(field).toHaveClass('border-red-400/70');
        else expect(field).not.toHaveClass('border-red-400/70');
      });

      const issues = useDiagnosticStore.getState().getFileDiagnostics('gateway-api-1');
      expect(issues).toHaveLength(2);
      expect(screen.queryAllByText(formatValidationIssue(issues[0]!))).toHaveLength(
        level === 'error' ? 1 : 0,
      );
      expect(screen.queryByText('node-wide-problem-only-in-console')).not.toBeInTheDocument();
    },
  );
});
