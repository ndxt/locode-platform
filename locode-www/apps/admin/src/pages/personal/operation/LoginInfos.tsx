import { Button, Popconfirm, Tag, message } from 'antd';
import { useEffect, useRef } from 'react';
import { personalApi } from '@/api';
import { type TableRef, Table } from '@/components';
import { loginInfoColumns } from '../columns';
import type { AutoLoginProps, LoginOperationProps, PersonalRow } from '../types';

export default function LoginInfos() {
  const tableRef = useRef<TableRef>(null);

  const reload = async (): Promise<void> => {
    await tableRef.current?.reload();
  };

  const deleteLoginInfo = async (row: PersonalRow): Promise<void> => {
    const response = await personalApi.deleteLoginInfo(String(row.loginSource ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  const cancelAutoLogin = async (row: PersonalRow): Promise<void> => {
    const response = await personalApi.cancelAutoLogin(row);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('关闭成功');
      await reload();
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  return (
    <Table
      ref={tableRef}
      query={() => personalApi.loginInfos()}
      columns={loginInfoColumns}
      pagination={false}
      useOrder={false}
    >
      <AutoLogin key="autoLogin" />
      <LoginOperation
        key="operation"
        onCancelAutoLogin={cancelAutoLogin}
        onDelete={deleteLoginInfo}
      />
    </Table>
  );
}

function AutoLogin({ value }: AutoLoginProps) {
  return <Tag color={value ? 'green' : 'default'}>{value ? '是' : '否'}</Tag>;
}

function LoginOperation({ row, onCancelAutoLogin, onDelete }: LoginOperationProps) {
  if (!row) return null;

  return (
    <>
      {row.autoLogin ? (
        <Popconfirm title="关闭自动登录？" onConfirm={() => void onCancelAutoLogin(row)}>
          <Button type="link" size="small">
            关闭
          </Button>
        </Popconfirm>
      ) : null}
      <Popconfirm title="删除登录记录？" onConfirm={() => void onDelete(row)}>
        <Button type="link" danger size="small">
          删除
        </Button>
      </Popconfirm>
    </>
  );
}
