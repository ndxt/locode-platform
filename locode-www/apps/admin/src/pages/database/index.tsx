import { DeleteOutlined } from '@ant-design/icons';
import { Popconfirm, Space, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { serviceApi } from '@/api';
import { DictSelect, type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { databaseColumns } from './columns';
import { reloadDatabaseItems } from './form_items';
import GetTable from './operation/GetTable';
import SetDatabase from './operation/SetDatabase';
import './style.less';
import type {
  DatabaseOperationProps,
  DatabaseRow,
  DatabaseSearch,
  DatabaseServiceTypeProps,
} from './types';

export default function DatabasePage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = isSystemUser(info) || isAdminUser(info);
  const [params, setParams] = useState<DatabaseSearch>({});

  const reload = async (overrideParams?: DatabaseSearch): Promise<void> => {
    const currentParams = overrideParams ?? params;
    const { serviceName, serviceType } = currentParams;
    await tableRef.current?.reload({
      topUnit,
      serviceType,
      '(like)serviceName_lk': serviceName,
    });
  };

  const remove = async (row: DatabaseRow): Promise<void> => {
    const response = await serviceApi.remove(String(row.serviceId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload();
  }, [topUnit]);

  return (
    <div className="database_page panel_div">
      <Form
        layout="inline"
        items={reloadDatabaseItems((nextData) => void reload(nextData as DatabaseSearch))}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        {isSA ? <SetDatabase key="operation" onOk={() => void reload()} /> : null}
      </Form>
      <Table ref={tableRef} query={serviceApi.list} columns={databaseColumns} banOperation={!isSA}>
        <ServiceType key="serviceType" />
        <DatabaseOperation key="operation" isSA={isSA} onReload={reload} onRemove={remove} />
      </Table>
    </div>
  );
}

function ServiceType({ value }: DatabaseServiceTypeProps) {
  return <DictSelect value={value as string} readonly catalogCode="serviceType" />;
}

function DatabaseOperation({ row, isSA, onReload, onRemove }: DatabaseOperationProps) {
  if (!row || !isSA) return null;

  return (
    <div style={{ display: 'flex', gap: '5px' }}>
      <SetDatabase row={row} onOk={() => void onReload()} />
      {row.serviceType === 'D' ? <GetTable database={row} /> : null}
      <Popconfirm
        title={`删除资源库（${String(row.serviceName ?? '')}）？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </div>
  );
}
