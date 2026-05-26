import { CheckCircleOutlined, DeleteOutlined, SendOutlined, StopOutlined } from '@ant-design/icons';
import { Button, Collapse, Popconfirm, Space, Tag, Tooltip, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { flowDefineApi, flowModuleApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { useStore } from '@/store';
import {
  developFlowColumns,
  developFlowOrganizeColumns,
  developFlowRoleColumns,
  developFlowStageColumns,
  developFlowVariableColumns,
} from '../columns';
import { developFlowItems } from '../form_items';
import type {
  AppPageRow,
  FlowOperationProps,
  FlowParamOperationProps,
  FlowParamType,
  FlowRow,
  FlowStateProps,
  ResourceNameProps,
} from '../types';
import CopyChunk from './operation/CopyChunk';
import GetFlowInstance from './operation/GetFlowInstance';
import GetFlowVersion from './operation/GetFlowVersion';
import SetFlow from './operation/SetFlow';
import SetFlowParams from './operation/SetFlowParams';

const varTypeMap: Record<string, string> = {
  E: '集合',
  S: '单值',
};

export default function FlowList() {
  const tableRef = useRef<TableRef>(null);
  const variableTableRef = useRef<TableRef>(null);
  const stageTableRef = useRef<TableRef>(null);
  const roleTableRef = useRef<TableRef>(null);
  const organizeTableRef = useRef<TableRef>(null);
  const [searchParams] = useSearchParams();
  const dict = useStore((state) => state.dict);
  const moduleId = searchParams.get('moduleId') || '';
  const [activeKeys, setActiveKeys] = useState<string[]>(['variable', 'stage', 'role', 'organize']);
  const [params, setParams] = useState<Record<string, unknown>>({});

  const flowState = useMemo(
    () =>
      (dict.FLOW_STATE ?? []).reduce<Record<string, { dataValue?: string; color?: string }>>(
        (map, item) => {
          map[String(item.dataCode)] = item;
          return map;
        },
        {},
      ),
    [dict.FLOW_STATE],
  );

  const reload = async (overrideParams?: Record<string, unknown>): Promise<void> => {
    if (!moduleId) return;
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({ moduleId, ...currentParams });
  };

  const reloadParams = async (type: FlowParamType): Promise<void> => {
    if (!moduleId) return;
    const query = { moduleId };
    if (type === 'variable') await variableTableRef.current?.reload(query);
    if (type === 'stage') await stageTableRef.current?.reload(query);
    if (type === 'role') await roleTableRef.current?.reload(query);
    if (type === 'organize') await organizeTableRef.current?.reload(query);
  };

  const removeParams = async (type: FlowParamType, row: AppPageRow): Promise<void> => {
    if (!moduleId) return;
    let response;

    if (type === 'variable') {
      response = await flowModuleApi.deleteVariable(moduleId, String(row.varName ?? ''));
    } else if (type === 'stage') {
      response = await flowModuleApi.deleteStage(moduleId, String(row.stageCode ?? ''));
    } else if (type === 'role') {
      response = await flowModuleApi.deleteRole(moduleId, String(row.roleCode ?? ''));
    } else {
      response = await flowModuleApi.deleteOrganize(moduleId, String(row.roleCode ?? ''));
    }
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadParams(type);
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const operateFlow = async (
    action: (flowCode: string) => Promise<unknown>,
    row: FlowRow,
    successText: string,
  ): Promise<void> => {
    const response = await action(String(row.flowCode ?? ''));
    const payload = (response as { data?: { code?: number; message?: string } } | undefined)?.data;
    if (payload?.code === 0) {
      message.success(successText);
      await reload();
    } else {
      message.error(payload?.message || '操作失败');
    }
  };

  useEffect(() => {
    void reload();
    void Promise.allSettled([
      reloadParams('variable'),
      reloadParams('stage'),
      reloadParams('role'),
      reloadParams('organize'),
    ]);
    setActiveKeys(['role', 'stage']);
  }, [moduleId]);

  const paramExtra = (type: FlowParamType) => (
    <Space size="small" onClick={(event) => event.stopPropagation()}>
      <SetFlowParams type={type} onOk={() => void reloadParams(type)} />
      <Button size="small" onClick={() => void reloadParams(type)}>
        刷新
      </Button>
    </Space>
  );

  const collapseItems = [
    {
      key: 'role',
      label: '办件角色',
      extra: paramExtra('role'),
      children: (
        <Table
          ref={roleTableRef}
          query={flowModuleApi.listRoles}
          columns={developFlowRoleColumns}
          useOrder={false}
          scroll={false}
        >
          <FlowParamOperation
            key="operation"
            type="role"
            onReload={reloadParams}
            onRemove={removeParams}
          />
        </Table>
      ),
    },
    {
      key: 'stage',
      label: '流程阶段',
      extra: paramExtra('stage'),
      children: (
        <Table
          ref={stageTableRef}
          query={flowModuleApi.listStages}
          columns={developFlowStageColumns}
          useOrder={false}
          scroll={false}
        >
          <FlowParamOperation
            key="operation"
            type="stage"
            onReload={reloadParams}
            onRemove={removeParams}
          />
        </Table>
      ),
    },
    {
      key: 'variable',
      label: '流程变量',
      extra: paramExtra('variable'),
      children: (
        <Table
          ref={variableTableRef}
          query={flowModuleApi.listVariables}
          columns={developFlowVariableColumns}
          useOrder={false}
          scroll={false}
        >
          <VarType key="varType" />
          <FlowParamOperation
            key="operation"
            type="variable"
            onReload={reloadParams}
            onRemove={removeParams}
          />
        </Table>
      ),
    },
    {
      key: 'organize',
      label: '组织角色',
      extra: paramExtra('organize'),
      children: (
        <Table
          ref={organizeTableRef}
          query={flowModuleApi.listOrganizes}
          columns={developFlowOrganizeColumns}
          useOrder={false}
          scroll={false}
        >
          <FlowParamOperation
            key="operation"
            type="organize"
            onReload={reloadParams}
            onRemove={removeParams}
          />
        </Table>
      ),
    },
  ];

  return (
    <div className="flow_panel">
      <div className="left">
        <Collapse
          ghost
          activeKey={activeKeys}
          items={collapseItems}
          onChange={(keys) => setActiveKeys(Array.isArray(keys) ? keys : [keys])}
        />
      </div>
      <div className="right">
        <Form
          layout="inline"
          items={developFlowItems.reloadFlowItems}
          data={params}
          style={{ marginBottom: 10 }}
          onChange={setParams}
          onFinish={() => void reload()}
        >
          <SetFlow key="operation" onOk={() => void reload()} />
        </Form>
        <Table ref={tableRef} query={flowDefineApi.query} columns={developFlowColumns}>
          <ResourceName key="flowName" />
          <FlowState key="flowState" map={flowState} />
          <FlowOperation
            key="operation"
            onEnable={(row) => operateFlow(flowDefineApi.enable, row, '启用成功')}
            onDisable={(row) => operateFlow(flowDefineApi.disable, row, '禁用成功')}
            onPublish={(row) => operateFlow(flowDefineApi.publish, row, '发布成功')}
            onRemove={(row) => operateFlow(flowDefineApi.recycle, row, '删除成功')}
            onReload={reload}
          />
        </Table>
      </div>
    </div>
  );
}

function ResourceName({ value }: ResourceNameProps) {
  return (
    <Tooltip title="查看" placement="left">
      <div
        className="to"
        onClick={() => window.open('https://cloud.centit.com/locode/shenbi/?mode=shell')}
      >
        {String(value ?? '')}
      </div>
    </Tooltip>
  );
}

function VarType({ value }: { value?: unknown }) {
  return <>{varTypeMap[String(value ?? '')] ?? ''}</>;
}

function FlowState({ value, map }: FlowStateProps) {
  const item = map[String(value ?? '')];
  return item ? (
    <Tag variant="filled" color={item.color || 'default'}>
      {item.dataValue ?? ''}
    </Tag>
  ) : null;
}

function FlowParamOperation({ row, type, onReload, onRemove }: FlowParamOperationProps) {
  if (!row) return null;

  const name = String(
    row.varName ?? row.stageName ?? row.roleName ?? row.orgName ?? row.roleCode ?? '',
  );

  return (
    <Space size="small">
      <SetFlowParams type={type} row={row} onOk={() => void onReload(type)} />
      <Popconfirm title={`删除（${name}）？`} onConfirm={() => void onRemove(type, row)}>
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}

function FlowOperation({
  row,
  onEnable,
  onDisable,
  onPublish,
  onRemove,
  onReload,
}: FlowOperationProps) {
  if (!row) return null;

  const state = String(row.flowState ?? '');
  const name = String(row.flowName ?? '');

  return (
    <Space size="small">
      {['A', 'B'].includes(state) ? (
        <>
          <SetFlow row={row} onOk={() => void onReload()} />
          <CopyChunk type="flow" row={row} onOk={() => void onReload()} />
          <GetFlowVersion row={row} />
          <Popconfirm
            title={`发布（${name}）？`}
            placement="left"
            onConfirm={() => void onPublish(row)}
          >
            <Tooltip title="发布">
              <SendOutlined className="orange" />
            </Tooltip>
          </Popconfirm>
        </>
      ) : null}
      <GetFlowInstance row={row} />
      <Tooltip title={state === 'D' ? '启用' : '禁用'}>
        {state === 'D' ? (
          <CheckCircleOutlined className="green" onClick={() => void onEnable(row)} />
        ) : (
          <StopOutlined className="red" onClick={() => void onDisable(row)} />
        )}
      </Tooltip>
      <Popconfirm
        title={`删除（${name}）？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
