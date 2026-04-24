import { UnlockOutlined } from '@ant-design/icons';
import { Popconfirm, Space, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { powerApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import SetRole from '@/pages/role/operation/SetRole';
import { settingRoleColumns } from '../columns';
import { settingItems } from '../form_items';

export default function RoleSetting() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const appInfo = useStore((state) => state.appInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const applicationId = String(appInfo.applicationId ?? '');
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [list, setList] = useState<Record<string, unknown>[]>([]);

  const reload = async (): Promise<void> => {
    const response = await powerApi.listAppRole({
      topUnit,
      applicationId,
      '(like)roleName_lk': params.roleName,
    });
    const payload = response?.data as
      | { code?: number; data?: Record<string, unknown>[] }
      | undefined;
    setList(payload?.code === 0 ? (payload.data ?? []) : []);
  };

  const remove = async (row: Record<string, unknown>): Promise<void> => {
    const response = await powerApi.removeRole(String(row.roleCode ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  useEffect(() => {
    void reload();
  }, [topUnit, applicationId]);

  return (
    <>
      <Form
        layout="inline"
        items={settingItems.reloadRoleItems}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <SetRole key="operation" app={appInfo} onOk={() => void reload()} />
      </Form>
      <Table ref={tableRef} data={list} columns={settingRoleColumns}>
        <RoleOperation key="operation" app={appInfo} onReload={reload} onRemove={remove} />
      </Table>
    </>
  );
}

function RoleOperation({
  row,
  app,
  onReload,
  onRemove,
}: {
  row?: Record<string, unknown>;
  app: Record<string, unknown>;
  onReload: () => Promise<void>;
  onRemove: (row: Record<string, unknown>) => Promise<void>;
}) {
  if (!row) return null;

  return (
    <Space size="small">
      <SetRole app={app} row={row as any} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除角色（${String(row.roleName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
      >
        <UnlockOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
