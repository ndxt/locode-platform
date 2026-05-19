import {
  DeleteOutlined,
  DeploymentUnitOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { Button, Popconfirm, Space, Tag, Tooltip, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flowManagerApi } from '@/api';
import { type TableRef, Form, Modal, Table } from '@/components';
import { useStore } from '@/store';
import { developFlowInstanceColumns } from '../../columns';
import { developFlowItems } from '../../form_items';
import type {
  AppPageRow,
  FlowInstanceOperationProps,
  FlowStateProps,
  GetFlowInstanceProps,
} from '../../types';
import SetFlowInstance from './SetFlowInstance';

export default function GetFlowInstance({ row }: GetFlowInstanceProps) {
  const tableRef = useRef<TableRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const dict = useStore((state) => state.dict);
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<AppPageRow[]>([]);
  const [userOptions, setUserOptions] = useState<AppPageRow[]>([]);

  const instState = useMemo(
    () =>
      (dict.FLOW_INSTANCE_STATE ?? []).reduce<
        Record<string, { dataValue?: string; color?: string }>
      >((map, item) => {
        map[String(item.dataCode)] = item;
        return map;
      }, {}),
    [dict.FLOW_INSTANCE_STATE],
  );

  const reload = async (nextParams?: Record<string, unknown>): Promise<void> => {
    const paramsToUse = nextParams ?? params;
    await tableRef.current?.reload(paramsToUse);
    setSelected([]);
  };

  const operate = async (
    action: (data: Record<string, unknown>) => Promise<unknown>,
    rowData: AppPageRow,
    successText: string,
  ): Promise<void> => {
    const response = await action({ flowInstId: rowData.flowInstId });
    const payload = (response as { data?: { code?: number; message?: string } } | undefined)?.data;
    if (payload?.code === 0) {
      message.success(successText);
      await reload();
    } else {
      message.error(payload?.message || '操作失败');
    }
  };

  const remove = async (rowData: AppPageRow): Promise<void> => {
    const response = await flowManagerApi.remove(String(rowData.flowInstId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const removeBatch = async (): Promise<void> => {
    const response = await flowManagerApi.removeBatch(selected.map((item) => item.flowInstId));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const afterOpen = (read: () => void): void => {
    const nextParams = { applicationId: appInfo.applicationId };
    setParams(nextParams);
    read();
  };

  const handleClose = (): void => {
    setParams({});
    setSelected([]);
    setUserOptions([]);
  };

  return (
    <Modal
      title={`流程（${String(row.flowName ?? '')}）实例`}
      wrapClassName="full-modal"
      footer={null}
      styles={{ body: { flexDirection: 'column', height: 'calc(100vh - 120px)' } }}
      after={afterOpen}
      close={handleClose}
    >
      <Tooltip key="trigger" title="实例">
        <DeploymentUnitOutlined className="orange" />
      </Tooltip>
      <Form
        layout="inline"
        items={developFlowItems.reloadFlowInstanceItems({
          reload: (nextData) => void reload(nextData),
          userResult: setUserOptions,
        })}
        data={params}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <SetFlowInstance
          key="operation"
          parent={row}
          userOptions={userOptions}
          onOk={() => void reload()}
        />
      </Form>
      <div style={{ marginBottom: 10 }}>
        <Popconfirm
          title="批量删除选中项？"
          disabled={!selected.length}
          onConfirm={() => void removeBatch()}
        >
          <Button size="small" disabled={!selected.length} className="red">
            批量删除
          </Button>
        </Popconfirm>
      </div>
      <Table
        ref={tableRef}
        query={flowManagerApi.list}
        columns={developFlowInstanceColumns}
        selection={{
          type: 'checkbox',
          onChange: (_keys: Array<string | number>, rows: AppPageRow[]) => setSelected(rows),
        }}
      >
        <InstanceState key="instState" map={instState} />
        <FlowInstanceOperation
          key="operation"
          onSuspend={(item) => operate(flowManagerApi.setSuspend, item, '已暂停')}
          onActivate={(item) => operate(flowManagerApi.setActivate, item, '已唤醒')}
          onStop={(item) => operate(flowManagerApi.setStop, item, '已强制结束')}
          onRestart={(item) => operate(flowManagerApi.setRestart, item, '已重新运行')}
          onRemove={remove}
        />
      </Table>
      <InitialTableLoader key="initial-loader" params={params} onLoad={reload} />
    </Modal>
  );
}

function InitialTableLoader({
  params,
  onLoad,
}: {
  params: Record<string, unknown>;
  onLoad: (params: Record<string, unknown>) => Promise<void>;
}) {
  const loadedRef = useRef(false);

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    void onLoad(params);
  }, [onLoad, params]);

  return null;
}

function InstanceState({ value, map }: FlowStateProps) {
  const item = map[String(value ?? '')];
  return item ? (
    <Tag variant="filled" color={item.color || 'default'}>
      {item.dataValue ?? ''}
    </Tag>
  ) : null;
}

function FlowInstanceOperation({
  row,
  onSuspend,
  onActivate,
  onStop,
  onRestart,
  onRemove,
}: FlowInstanceOperationProps) {
  if (!row) return null;

  const name = String(row.flowOptName ?? '');
  const state = String(row.instState ?? '');

  return (
    <Space size="small">
      {state === 'N' ? (
        <>
          <Popconfirm
            title={`暂停（${name}）？`}
            placement="left"
            onConfirm={() => void onSuspend(row)}
          >
            <Tooltip title="暂停">
              <PauseCircleOutlined className="orange" />
            </Tooltip>
          </Popconfirm>
          <Popconfirm
            title={`强制结束（${name}）？`}
            placement="left"
            onConfirm={() => void onStop(row)}
          >
            <Tooltip title="强制结束">
              <StopOutlined className="red" />
            </Tooltip>
          </Popconfirm>
        </>
      ) : null}
      {state === 'P' ? (
        <>
          <Popconfirm
            title={`唤醒（${name}）？`}
            placement="left"
            onConfirm={() => void onActivate(row)}
          >
            <Tooltip title="唤醒">
              <PlayCircleOutlined className="green" />
            </Tooltip>
          </Popconfirm>
          <Popconfirm
            title={`重新运行（${name}）？`}
            placement="left"
            onConfirm={() => void onRestart(row)}
          >
            <Tooltip title="重新运行">
              <ReloadOutlined className="orange" />
            </Tooltip>
          </Popconfirm>
        </>
      ) : null}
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
