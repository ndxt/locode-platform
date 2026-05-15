import { DeleteOutlined, DownOutlined, HddOutlined } from '@ant-design/icons';
import { Button, Dropdown, Popconfirm, Space, Tag, Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { tableApi } from '@/api';
import { type TableRef, Form, Modal, Table } from '@/components';
import { tableColumns } from '../columns';
import { reloadTableItems } from '../form_items';
import DelTableField from './DelTableField';
import EditTable from './EditTable';
import PublishTable from './PublishTable';
import SetFieldInfo from './SetFieldInfo';
import SetRollback from './SetRollback';
import SetTable from './SetTable';
import SetTableAttr from './SetTableAttr';
import SetTableField from './SetTableField';
import type {
  DatabaseRow,
  GetTableProps,
  PublishStatusProps,
  TableOperationProps,
  TableRow,
  TableTypeProps,
} from '../types';

const tableType: Record<string, string> = {
  T: '表',
  V: '视图',
};

const tableStatus: Record<string, { text: string; color: string }> = {
  N: { text: '新建', color: 'green' },
  W: { text: '待发布', color: 'orange' },
  S: { text: '已发布', color: 'blue' },
};

export default function GetTable({ database }: GetTableProps) {
  const tableRef = useRef<TableRef>(null);
  const [params, setParams] = useState<Record<string, unknown>>({
    databaseId: database.serviceId,
  });
  const [tables, setTables] = useState<TableRow[]>([]);

  const reload = async (overrideParams?: Record<string, unknown>): Promise<void> => {
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({ ...currentParams, databaseId: database.serviceId });
  };

  const publishDatabase = async (): Promise<void> => {
    const response = await tableApi.publishDatabase({ databaseId: database.serviceId });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload.message || '发布成功');
      await reload();
    }
  };

  const remove = async (row: TableRow): Promise<void> => {
    const response = await tableApi.remove(String(row.tableId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const afterOpen = (read: () => void): void => {
    read();
  };

  const handleOpenChange = (open: boolean): void => {
    if (open) void reload();
  };

  return (
    <Modal
      title={`数据库（${String(database.serviceName ?? '')}）元数据`}
      wrapClassName="full-modal"
      footer={false}
      after={afterOpen}
      afterOpenChange={handleOpenChange}
      styles={{ body: { display: 'flex', flexDirection: 'column', height: 'calc(100vh - 120px)' } }}
    >
      <Tooltip key="trigger" title="元数据">
        <HddOutlined className="orange" />
      </Tooltip>
      <Form
        layout="inline"
        items={reloadTableItems((nextData) => void reload(nextData))}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <Space key="operation" size="small">
          <SetTable serviceId={String(database.serviceId ?? '')} onOk={() => void reload()} />
          <Dropdown
            menu={{
              items: [
                !tables.length
                  ? {
                      key: 'publish',
                      label: (
                        <Popconfirm
                          title="批量发布全部表？"
                          onConfirm={() => void publishDatabase()}
                        >
                          <div className="database_modal__menu_action">发布表</div>
                        </Popconfirm>
                      ),
                    }
                  : null,
                {
                  key: 'attr',
                  label: (
                    <SetTableAttr database={database} tables={tables} onOk={() => void reload()} />
                  ),
                },
                {
                  key: 'fieldInfo',
                  label: (
                    <SetFieldInfo
                      useBatch
                      parent={{ serviceId: String(database.serviceId ?? '') }}
                      tables={tables}
                      onOk={() => void reload()}
                    />
                  ),
                },
                {
                  key: 'field',
                  label: (
                    <SetTableField
                      useBatch
                      database={database}
                      tables={tables}
                      onOk={() => void reload()}
                    />
                  ),
                },
                {
                  key: 'deleteField',
                  label: (
                    <DelTableField database={database} tables={tables} onOk={() => void reload()} />
                  ),
                },
              ].filter(Boolean) as any[],
            }}
          >
            <Button>
              批量
              <DownOutlined />
            </Button>
          </Dropdown>
          <a download href={`/apis/res/service/${String(database.serviceId ?? '')}`}>
            <Button>导出</Button>
          </a>
          <SetRollback database={database} onOk={() => void reload()} />
        </Space>
      </Form>
      <div className="database_modal__table">
        <Table
          ref={tableRef}
          query={tableApi.list}
          columns={tableColumns}
          selection={{
            type: 'checkbox',
            onChange: (_keys: Array<string | number>, rows: Record<string, unknown>[]) =>
              setTables(rows as TableRow[]),
          }}
        >
          <TableType key="tableType" />
          <PublishStatus key="publishStatus" />
          <TableOperation database={database} key="operation" onReload={reload} onRemove={remove} />
        </Table>
      </div>
    </Modal>
  );
}

function TableType({ value }: TableTypeProps) {
  return <>{tableType[String(value ?? '')] ?? ''}</>;
}

function PublishStatus({ value }: PublishStatusProps) {
  const item = tableStatus[String(value ?? '')];
  return item ? (
    <Tag variant="filled" color={item.color}>
      {item.text}
    </Tag>
  ) : null;
}

function TableOperation({ row, database, onReload, onRemove }: TableOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      {row.publishStatus !== 'N' ? <EditTable row={row} onOk={() => void onReload()} /> : null}
      {row.tableType === 'T' ? <SetTable row={row} onOk={() => void onReload()} /> : null}
      {['N', 'W'].includes(String(row.publishStatus ?? '')) ? (
        <PublishTable database={database} row={row} onOk={() => void onReload()} />
      ) : null}
      {row.publishStatus === 'N' ? (
        <Popconfirm
          title={`删除表（${String(row.tableLabelName ?? '')}）？`}
          onConfirm={() => void onRemove(row)}
        >
          <DeleteOutlined className="red" />
        </Popconfirm>
      ) : null}
    </Space>
  );
}
