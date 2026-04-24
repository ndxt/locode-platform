import { DeleteOutlined } from '@ant-design/icons';
import { Popconfirm, Space, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { serviceApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { databaseColumns } from './columns';
import { reloadDatabaseItems, serviceTypeOptions } from './form_items';
import GetTable from './operation/GetTable';
import SetDatabase from './operation/SetDatabase';
import './style.less';
import type { DatabaseRow, DatabaseSearch } from './types';

export default function DatabasePage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = isSystemUser(info) || isAdminUser(info);
  const [params, setParams] = useState<DatabaseSearch>({});

  const serviceTypeText = useMemo(
    () =>
      serviceTypeOptions.reduce<Record<string, string>>((map, item) => {
        map[item.value] = item.label;
        return map;
      }, {}),
    [],
  );

  const reload = async (): Promise<void> => {
    const { serviceName, serviceType, applicationId } = params;
    await tableRef.current?.reload({
      topUnit,
      serviceType,
      applicationId,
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
        items={reloadDatabaseItems(() => void reload())}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        {isSA ? <SetDatabase key="operation" onOk={() => void reload()} /> : null}
      </Form>
      <Table ref={tableRef} query={serviceApi.list} columns={databaseColumns} banOperation={!isSA}>
        <ServiceType key="serviceType" map={serviceTypeText} />
        <DatabaseOperation key="operation" isSA={isSA} onReload={reload} onRemove={remove} />
      </Table>
    </div>
  );
}

function ServiceType({ value, map }: { value?: unknown; map: Record<string, string> }) {
  return <>{map[String(value ?? '')] ?? String(value ?? '')}</>;
}

function DatabaseOperation({
  row,
  isSA,
  onReload,
  onRemove,
}: {
  row?: DatabaseRow;
  isSA: boolean;
  onReload: () => Promise<void>;
  onRemove: (row: DatabaseRow) => Promise<void>;
}) {
  if (!row || !isSA) return null;

  return (
    <Space size="small">
      <SetDatabase row={row} onOk={() => void onReload()} />
      {row.serviceType === 'D' ? <GetTable database={row} /> : null}
      <Popconfirm
        title={`删除资源库（${String(row.serviceName ?? '')}）？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
