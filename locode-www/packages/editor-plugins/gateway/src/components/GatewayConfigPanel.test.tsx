import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GatewayNode } from '../types';
import { GatewayConfigPanel } from './GatewayConfigPanel';

afterEach(() => {
  cleanup();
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
    expect(screen.getByTitle('desensitize')).toBeInTheDocument();
    expect(screen.getByTitle('是否对查询结果中的敏感字段进行脱敏处理。')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '单条查询' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '列表查询' })).toBeInTheDocument();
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
});
