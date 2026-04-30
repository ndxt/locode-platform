import { CloseCircleOutlined, DeleteOutlined } from '@ant-design/icons';
import { Popconfirm, Space, Tag, Tooltip, message } from 'antd';
import { useEffect, useRef } from 'react';
import { personalApi } from '@/api';
import { type TableRef, Table } from '@/components';
import { loginInfoColumns } from '../columns';
import type { AutoLoginProps, LoginOperationProps, PersonalRow } from '../types';

const loginTypeMap: Record<string, string> = {
  A: '自动登录',
  P: '密码',
  T: '第三方认证',
  E: '企业认证',
  K: 'USB_KEY',
  B: '生物认证',
};

export default function LoginInfos() {
  const tableRef = useRef<TableRef>(null);

  const reload = async (): Promise<void> => {
    await tableRef.current?.reload();
  };

  const deleteLoginInfo = async (row: PersonalRow): Promise<void> => {
    const response = await personalApi.deleteLoginInfo(String(row.loginSource ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('已删除');
      await reload();
    }
  };

  const cancelAutoLogin = async (row: PersonalRow): Promise<void> => {
    const response = await personalApi.cancelAutoLogin({
      accessToken: row.accessToken,
      userCode: row.userCode,
      loginSource: row.loginSource,
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('已关闭自动登录');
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
      scroll={false}
      useOrder={false}
    >
      <LoginType key="loginType" />
      <AutoLogin key="autoLogin" />
      <LoginOperation
        key="operation"
        onCancelAutoLogin={cancelAutoLogin}
        onDelete={deleteLoginInfo}
      />
    </Table>
  );
}

function LoginType({ value }: AutoLoginProps) {
  return <>{loginTypeMap[String(value ?? '')] || String(value ?? '-')}</>;
}

function AutoLogin({ value }: AutoLoginProps) {
  return <Tag color={value ? 'green' : 'default'}>{value ? '已开启' : '未开启'}</Tag>;
}

function LoginOperation({ row, onCancelAutoLogin, onDelete }: LoginOperationProps) {
  if (!row) return null;

  return (
    <Space className="login_info__operation" size="small">
      {row.autoLogin ? (
        <Popconfirm title="关闭自动登录？" placement="right"  onConfirm={() => void onCancelAutoLogin(row)}>
          <Tooltip title="关闭自动登录">
            <CloseCircleOutlined className="blue" />
          </Tooltip>
        </Popconfirm>
      ) : null}
      <Popconfirm title="删除该登录信息？" placement="right" onConfirm={() => void onDelete(row)}>
        <Tooltip title="删除登录记录">
          <DeleteOutlined className="red" />
        </Tooltip>
      </Popconfirm>
    </Space>
  );
}
