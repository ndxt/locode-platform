import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDiagnosticStore } from '@shenbi/editor-ui';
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
  it('通过 SetterPanel 渲染 script 的后端字段并回写 scriptText', () => {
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
    expect(screen.queryByLabelText('code')).not.toBeInTheDocument();

    fireEvent.change(scriptText!, {
      target: { value: 'return 2;' },
    });
    fireEvent.blur(scriptText!);

    expect(onUpdateConfig).toHaveBeenCalledWith('node-script', {
      scriptType: 'js',
      scriptText: 'return 2;',
    });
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
    expect(screen.getByRole('checkbox', { name: 'exceptionAsError' })).toBeChecked();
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

    expect(onUpdateConfig).toHaveBeenCalledWith('node-update', expect.objectContaining({
      description: '第一行\n第二行说明',
      updateType: 'update',
    }));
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

    expect(screen.getByLabelText('returnData-typed-kind')).toHaveValue('constant');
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

    fireEvent.change(screen.getByLabelText('returnData-typed-kind'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('returnData-typed-kind')).toHaveValue('variable');
    });

    onUpdateConfig.mockClear();

    fireEvent.focus(screen.getByLabelText('returnData'));

    const queryButtons = await screen.findAllByRole('button', { name: /查询结果 \(query\)/ });
    const queryOption = queryButtons.find((button) => button.className.includes('var-select__menu-item'));
    fireEvent.mouseDown(queryOption!);

    expect(onUpdateConfig).toHaveBeenCalledWith('node-end', expect.objectContaining({
      resultType: 'data',
      returnData: {
        __type__: 'variable',
        value: 'query',
      },
    }), undefined);
  });

  it('分支节点条件通过统一 Setter 回写，并补齐稳定 id 与顺序', () => {
    const onUpdateConfig = vi.fn();

    render(
      <GatewayConfigPanel
        selectedNode={createGatewayNode('branch', {
          conditions: [
            { id: 'condition-a', name: '条件A', expression: 'a > 1', order: 1 },
          ],
          elseBranch: true,
        })}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    const conditionNameInput = screen.getByRole('textbox', { name: 'conditions-0-name' });

    fireEvent.change(conditionNameInput!, {
      target: { value: '库存足够' },
    });

    expect(onUpdateConfig).toHaveBeenLastCalledWith('node-branch', {
      conditions: [
        { id: 'condition-a', name: '库存足够', expression: 'a > 1', order: 1 },
      ],
      elseBranch: true,
    });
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
    expect(screen.getByText('返回分页信息')).toBeInTheDocument();
    expect(screen.getByTitle('desensitize')).toBeInTheDocument();
    expect(screen.getByTitle('是否对查询结果中的敏感字段进行脱敏处理。')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '单条查询' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '列表查询' })).toBeInTheDocument();
  });

  it('query 节点的 queryParams 顶层可直接切到 variable 并按 typedValue 结构回写', async () => {
    const onUpdateConfig = vi.fn();

    function Host() {
      const [selectedNode, setSelectedNode] = React.useState(
        createGatewayNode('query', {
          queryType: 'get',
          tableId: 'meta_order',
          queryParams: {
            __type__: 'list-as-map',
            value: [],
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

    fireEvent.change(screen.getByLabelText('queryParams-typed-kind'), {
      target: { value: 'variable' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('queryParams-typed-kind')).toHaveValue('variable');
    });

    fireEvent.focus(screen.getByLabelText('queryParams'));
    const optionButtons = await screen.findAllByRole('button', { name: /查询结果 \(query\)/ });
    const queryOption = optionButtons.find((button) => button.className.includes('var-select__menu-item'));
    fireEvent.mouseDown(queryOption!);

    expect(onUpdateConfig).toHaveBeenLastCalledWith('node-query', expect.objectContaining({
      queryType: 'get',
      tableId: 'meta_order',
      queryParams: {
        __type__: 'variable',
        value: 'query',
      },
    }), undefined);
  });

  it('query 节点始终显示分页与请求参数选项，且非 list 时会强制分页开关为 false', async () => {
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

    expect(screen.getByRole('checkbox', { name: 'isReturnPageInfo' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'isAppendRequestParams' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'isReturnPageInfo' }));
    expect(onUpdateConfig).toHaveBeenLastCalledWith('node-query', expect.objectContaining({
      queryType: 'get',
      tableId: 'meta_order',
      isReturnPageInfo: false,
    }), undefined);

    const queryTypeSelect = screen.getByRole('combobox', { name: 'queryType' }) as HTMLSelectElement;
    const listValue = Array.from(queryTypeSelect.options).find((option) => option.text === '列表查询')?.value;
    const getValue = Array.from(queryTypeSelect.options).find((option) => option.text === '单条查询')?.value;

    fireEvent.change(queryTypeSelect, { target: { value: listValue } });

    fireEvent.click(screen.getByRole('checkbox', { name: 'isReturnPageInfo' }));
    expect(onUpdateConfig).toHaveBeenLastCalledWith('node-query', expect.objectContaining({
      queryType: 'list',
      tableId: 'meta_order',
      isReturnPageInfo: true,
    }), undefined);

    fireEvent.change(screen.getByRole('combobox', { name: 'queryType' }), {
      target: { value: getValue },
    });

    expect(onUpdateConfig).toHaveBeenLastCalledWith('node-query', expect.objectContaining({
      queryType: 'get',
      tableId: 'meta_order',
      isReturnPageInfo: false,
    }), undefined);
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
    expect(onUpdateConfig).toHaveBeenCalledWith('node-query', {
      queryType: 'get',
      tableId: 'meta_order',
    });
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

    const databaseSelect = screen.getByRole('combobox', { name: 'databaseId' }) as HTMLSelectElement;
    await waitFor(() => {
      expect(screen.getByRole('option', { name: '报表库 (mysql)' })).toBeInTheDocument();
    });

    fireEvent.change(databaseSelect, { target: { value: 'string:svc-report' } });

    expect(pluginContext.commands.execute).toHaveBeenCalledWith(
      'locode.database.listBoundResourceOptions',
      undefined,
    );
    expect(onUpdateConfig).toHaveBeenCalledWith('node-sql-run', {
      databaseId: 'svc-report',
      runSql: 'update demo set name = :name where id = :id',
    });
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

  it('节点真实诊断会落到具体字段，并显示必填星号与错误文案', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('gateway-api-1', {
      gateway: [{
        id: 'diag-table-id',
        level: 'error',
        code: 'GW_NODE_REQUIRED_query_tableId',
        message: 'query 缺少必填配置：tableId',
        file: { id: 'gateway-api-1', name: 'demo.api.json' },
        anchors: {
          fileId: 'gateway-api-1',
          nodeId: 'node-query',
          fieldKey: 'tableId',
        },
      }],
    });

    render(
      <GatewayConfigPanel
        fileId="gateway-api-1"
        selectedNode={createGatewayNode('query', {
          queryType: 'get',
          tableId: '',
        })}
        onUpdateConfig={vi.fn()}
      />,
    );

    expect(screen.getByTitle('tableId')).toHaveTextContent('元数据表 *');
    expect(screen.getByRole('combobox', { name: 'tableId' })).toHaveClass('border-red-400/70');
    expect(screen.getByText('query 缺少必填配置：tableId')).toBeInTheDocument();
  });
});
