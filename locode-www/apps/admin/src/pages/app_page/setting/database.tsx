import { Button, Space, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { appApi, serviceApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { settingDatabaseColumns } from '../columns';
import { settingItems } from '../form_items';
import GetTable from '@/pages/database/operation/GetTable';
import SetDatabase from '@/pages/database/operation/SetDatabase';
import type { DatabaseOperationProps, DatabaseSettingProps, ServiceTypeProps } from '../types';

export default function DatabaseSetting({ onDispense }: DatabaseSettingProps) {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const appInfo = useStore((state) => state.appInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const applicationId = String(appInfo.applicationId ?? '');
  const [params, setParams] = useState<Record<string, unknown>>({});

  const serviceTypeMap = useMemo(
    () => ({ D: '数据库', H: 'HTTP服务', S: 'SOAP服务' }) as Record<string, string>,
    [],
  );

  const reload = async (overrideParams?: Record<string, unknown>): Promise<void> => {
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({
      topUnit,
      applicationId,
      pageSize: -1,
      '(like)serviceName_lk': currentParams.serviceName,
      serviceType: currentParams.serviceType,
    });
  };

  const create = async (): Promise<void> => {
    const response = await serviceApi.create({ applicationId });
    const payload = response?.data as
      | { code?: number; data?: { id?: string; serviceId?: string }; message?: string }
      | undefined;
    if (payload?.code === 0) {
      onDispense({
        resourceId: payload.data?.serviceId ?? payload.data?.id,
        resourceType: '1',
        reload,
      });
      return;
    }
    message.error(payload?.message || '生成失败');
  };

  useEffect(() => {
    void reload();
  }, [topUnit, applicationId]);

  return (
    <>
      <Form
        layout="inline"
        items={settingItems.reloadDatabaseItems((nextData) => void reload(nextData))}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <Space key="operation" size="small">
          <Button className="orange" onClick={() => void create()}>
            一键生成文件数据库
          </Button>
          <SetDatabase
            onOk={(row) =>
              onDispense({
                resourceId: row?.serviceId,
                resourceType: '1',
                reload,
              })
            }
          />
        </Space>
      </Form>
      <Table ref={tableRef} query={appApi.listServices} columns={settingDatabaseColumns}>
        <ServiceType key="serviceType" map={serviceTypeMap} />
        <DatabaseOperation key="operation" onReload={reload} />
      </Table>
    </>
  );
}

function ServiceType({ value, map }: ServiceTypeProps) {
  return <>{map[String(value ?? '')] ?? String(value ?? '')}</>;
}

function DatabaseOperation({ row, onReload }: DatabaseOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      <SetDatabase row={row} onOk={() => void onReload()} />
      {row.serviceType === 'D' ? <GetTable database={row} /> : null}
    </Space>
  );
}
