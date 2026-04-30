import { DeleteOutlined, SendOutlined } from '@ant-design/icons';
import { Popconfirm, Space, Tag, Tooltip, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ddeApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { useStore } from '@/store';
import { developDdeColumns } from '../columns';
import { developDdeItems } from '../form_items';
import type {
  DdeOperationProps,
  DdeRow,
  LogLevelProps,
  PublishedProps,
  ResourceNameProps,
  TaskTypeProps,
} from '../types';
import CopyChunk from './operation/CopyChunk';
import SetDde from './operation/SetDde';
import SetDdePower from './operation/SetDdePower';

const fallbackTaskType: Record<string, string> = {
  G: 'GET请求',
  P: 'POST请求',
  U: 'PUT请求',
  D: 'DELETE请求',
  T: '定时任务',
  M: '消息触发任务',
  S: '子模块',
};

export default function DdeList() {
  const tableRef = useRef<TableRef>(null);
  const [searchParams] = useSearchParams();
  const dict = useStore((state) => state.dict);
  const moduleId = searchParams.get('moduleId') || '';
  const [params, setParams] = useState<Record<string, unknown>>({});

  const taskTypeText = useMemo(
    () =>
      (dict.DDE_TYPE ?? []).reduce<Record<string, string>>((map, item) => {
        map[String(item.dataCode)] = String(item.dataValue);
        return map;
      }, {}),
    [dict.DDE_TYPE],
  );

  const logLevelMap = useMemo(
    () =>
      (dict.DDE_LOG_LEVEL ?? []).reduce<Record<string, { dataValue?: string; color?: string }>>(
        (map, item) => {
          map[String(item.dataCode)] = item;
          return map;
        },
        {},
      ),
    [dict.DDE_LOG_LEVEL],
  );

  const reload = async (overrideParams?: Record<string, unknown>): Promise<void> => {
    if (!moduleId) return;
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({ moduleId, ...currentParams });
  };

  const publish = async (row: DdeRow): Promise<void> => {
    const response = await ddeApi.publish(String(row.optApiId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('发布成功');
      await reload();
    }
  };

  const remove = async (row: DdeRow): Promise<void> => {
    const response = await ddeApi.recycle(String(row.optApiId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  useEffect(() => {
    void reload();
  }, [moduleId]);

  return (
    <>
      <Form
        layout="inline"
        items={developDdeItems.reloadDdeItems((nextData) => void reload(nextData))}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <SetDde key="operation" onOk={() => void reload()} />
      </Form>
      <Table ref={tableRef} query={ddeApi.query} columns={developDdeColumns}>
        <ResourceName key="optName" />
        <Published key="ddeState" />
        <TaskType key="taskType" map={taskTypeText} />
        <LogLevel key="logLevel" map={logLevelMap} />
        <DdeOperation key="operation" onPublish={publish} onRemove={remove} onReload={reload} />
      </Table>
    </>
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

function Published({ row }: PublishedProps<DdeRow>) {
  return row?.publishTime ? (
    <Tag variant="filled" color="blue">
      已发布
    </Tag>
  ) : null;
}

function TaskType({ value, map }: TaskTypeProps) {
  return <>{map[String(value ?? '')] ?? fallbackTaskType[String(value ?? '')] ?? ''}</>;
}

function LogLevel({ value, map }: LogLevelProps) {
  const item = map[String(value ?? '')];
  return item ? (
    <Tag variant="filled" color={item.color || 'default'}>
      {item.dataValue ?? ''}
    </Tag>
  ) : null;
}

function DdeOperation({ row, onPublish, onRemove, onReload }: DdeOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      {!row.publishTime ? (
        <>
          <SetDde row={row} onOk={() => void onReload()} />
          <CopyChunk type="dde" row={row} onOk={() => void onReload()} />
          <Popconfirm
            title={`发布（${String(row.optName ?? '')}）？`}
            onConfirm={() => void onPublish(row)}
          >
            <Tooltip title="发布">
              <SendOutlined className="orange" />
            </Tooltip>
          </Popconfirm>
        </>
      ) : (
        <SetDdePower row={row} onOk={() => void onReload()} />
      )}
      <Popconfirm
        title={`删除（${String(row.optName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
