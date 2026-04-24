import { DeleteOutlined, UndoOutlined } from '@ant-design/icons';
import { Button, Popconfirm, Space, Tabs, Tag, Tooltip, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ddeApi, pageApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { useStore } from '@/store';
import { getCache, setCache } from '@/utils';
import { recycleDdeColumns, recyclePageColumns } from '../columns';
import { recycleItems } from '../form_items';
import './style.less';
import type {
  LogLevelProps,
  PublishedProps,
  RecycleMode,
  RecycleOperationProps,
  RecycleRow,
  TaskTypeProps,
} from '../types';

export default function AppRecyclePage() {
  const tableRef = useRef<TableRef>(null);
  const { applicationId = '' } = useParams();
  const dict = useStore((state) => state.dict);
  const [active, setActive] = useState<RecycleMode>('page');
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<RecycleRow[]>([]);

  const taskType = useMemo(
    () =>
      (dict.DDE_TYPE ?? []).reduce<Record<string, string>>((map, item) => {
        map[String(item.dataCode)] = String(item.dataValue);
        return map;
      }, {}),
    [dict.DDE_TYPE],
  );
  const logLevel = useMemo(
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

  const mode =
    active === 'page'
      ? {
          formItems: recycleItems.reloadPageItems,
          columns: recyclePageColumns,
          query: pageApi.garbage,
          recover: (row: RecycleRow) => pageApi.recover(String(row.pageId ?? '')),
          remove: (row: RecycleRow) => pageApi.delete({ pageId: row.pageId }),
          clear: () => pageApi.clear(),
        }
      : {
          formItems: recycleItems.reloadDdeItems,
          columns: recycleDdeColumns,
          query: ddeApi.garbage,
          recover: (row: RecycleRow) => ddeApi.recover(String(row.optApiId ?? '')),
          remove: (row: RecycleRow) => ddeApi.delete(String(row.optApiId ?? '')),
          clear: () => ddeApi.clear(),
        };

  const reload = async (): Promise<void> => {
    await tableRef.current?.reload({ applicationId, ...params });
    setSelected([]);
  };

  const recover = async (row: RecycleRow): Promise<void> => {
    const response = await mode.recover(row);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('还原成功');
      await reload();
    }
  };

  const remove = async (row: RecycleRow): Promise<void> => {
    const response = await mode.remove(row);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const clear = async (): Promise<void> => {
    if (selected.length) {
      await Promise.all(selected.map((row) => mode.remove(row)));
      message.success('删除成功');
      await reload();
      return;
    }
    const response = await mode.clear();
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  useEffect(() => {
    const cache = getCache<{ modeTab?: string }>('appState') ?? {};
    setActive(cache.modeTab === 'dde' ? 'dde' : 'page');
  }, []);

  useEffect(() => {
    void reload();
  }, [active, applicationId]);

  return (
    <div className="app_recycle_page panel_div">
      <Tabs
        activeKey={active}
        items={[
          { key: 'page', label: '页面' },
          { key: 'dde', label: '接口' },
        ]}
        onChange={(key) => {
          setActive(key as RecycleMode);
          setCache('appState', { modeTab: key });
        }}
      />
      <Form
        layout="inline"
        items={mode.formItems}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <Popconfirm
          key="operation"
          title={`确定${selected.length ? '删除选中项' : '清空回收站'}吗？`}
          onConfirm={() => void clear()}
        >
          <Button className="red">{selected.length ? '批量删除' : '清空回收站'}</Button>
        </Popconfirm>
      </Form>
      <Table
        ref={tableRef}
        query={mode.query}
        columns={mode.columns}
        selection={{
          type: 'checkbox',
          onChange: (_keys: Array<string | number>, rows: RecycleRow[]) => setSelected(rows),
        }}
      >
        <Published key="pageState" />
        <Published key="ddeState" />
        <TaskType key="taskType" map={taskType} />
        <LogLevel key="logLevel" map={logLevel} />
        <RecycleOperation key="operation" onRecover={recover} onRemove={remove} />
      </Table>
    </div>
  );
}

function Published({ row }: PublishedProps<RecycleRow>) {
  return row?.publishTime ? (
    <Tag variant="filled" color="blue">
      已发布
    </Tag>
  ) : null;
}

function TaskType({ value, map }: TaskTypeProps) {
  return <>{map[String(value ?? '')] ?? ''}</>;
}

function LogLevel({ value, map }: LogLevelProps) {
  const item = map[String(value ?? '')];
  return item ? (
    <Tag variant="filled" color={item.color || 'default'}>
      {item.dataValue ?? ''}
    </Tag>
  ) : null;
}

function RecycleOperation({ row, onRecover, onRemove }: RecycleOperationProps) {
  if (!row) return null;

  const name = String(row.pageName ?? row.optName ?? '');

  return (
    <Space size="small">
      <Tooltip title="还原" placement="left">
        <UndoOutlined className="orange" onClick={() => void onRecover(row)} />
      </Tooltip>
      <Popconfirm title={`删除（${name}）？`} onConfirm={() => void onRemove(row)}>
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
