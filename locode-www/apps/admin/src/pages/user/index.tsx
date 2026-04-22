import { DeleteOutlined, FrownOutlined, UndoOutlined } from '@ant-design/icons';
import { Button, Descriptions, Empty, Input, Popconfirm, Space, Tabs, Tag, Tooltip, message } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { orgApi, userApi } from '@/api';
import { Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import type { UserListParams, UserRow, UserTab } from './types';

const defaultSearch: UserListParams = {
  userName: '',
  phoneNumber: '',
};

export default function UserPage() {
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = useMemo(() => isSystemUser(info) || isAdminUser(info), [info.tenantRole, topUnit]);

  const [activeLeft, setActiveLeft] = useState<UserTab>('O');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState<UserListParams>(defaultSearch);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [selected, setSelected] = useState<UserRow>({});

  const userType = useMemo(() => {
    const userTypeValue = String(selected.userType ?? '');
    if (userTypeValue === 'R') return { text: '自行注册', color: 'green' };
    if (userTypeValue === 'M') return { text: '系统创建', color: 'blue' };
    return { text: '未知', color: 'default' };
  }, [selected.userType]);

  const userStatus = useMemo(() => {
    const userStatusValue = String(selected.userStatus ?? '');
    if (userStatusValue === 'T') return { text: '在职', color: 'green' };
    if (userStatusValue === 'F') return { text: '离职', color: 'red' };
    if (userStatusValue === 'W') return { text: '未加入', color: 'orange' };
    return { text: '未知', color: 'default' };
  }, [selected.userStatus]);

  const detailItems = useMemo(
    () => [
      { key: 'userCode', label: '用户ID', children: String(selected.userCode ?? '') },
      { key: 'userName', label: '姓名', children: String(selected.userName ?? '') },
      { key: 'loginName', label: '登录名', children: String(selected.loginName ?? '') },
      { key: 'userType', label: '类型', children: <Tag color={userType.color}>{userType.text}</Tag> },
      { key: 'userStatus', label: '状态', children: <Tag color={userStatus.color}>{userStatus.text}</Tag> },
      { key: 'jobNumber', label: '工号', children: String(selected.jobNumber ?? '') },
      { key: 'phoneNumber', label: '手机', children: String(selected.phoneNumber ?? '') },
      { key: 'emailId', label: '邮箱', children: String(selected.emailId ?? '') },
      { key: 'userOrder', label: '排序', children: String(selected.userOrder ?? '') },
      { key: 'userTag', label: '标签', children: String(selected.userTag ?? '') },
      { key: 'userWord', label: 'LDAP标识', children: String(selected.userWord ?? '') },
    ],
    [selected, userStatus.color, userStatus.text, userType.color, userType.text],
  );

  const systemUserColumns = [
    { title: '姓名', dataIndex: 'userName' },
    { title: '登录名', dataIndex: 'loginName' },
    { title: '手机', dataIndex: 'phoneNumber' },
    { title: '邮箱', dataIndex: 'emailId' },
    {
      title: '操作',
      dataIndex: 'operation',
      width: 120,
      render: (_: unknown, row: UserRow) => (
        <>
          <Button type="link" size="small" onClick={() => void onSelectRow(row)}>
            查看
          </Button>
          {isSA ? (
            <Popconfirm title={`删除用户（${String(row.userName ?? '')}）？`} onConfirm={() => void removeUser(row)}>
              <DeleteOutlined className="red" />
            </Popconfirm>
          ) : null}
        </>
      ),
    },
  ];

  const systemUserWaitColumns = [
    { title: '用户ID', dataIndex: 'userCode' },
    { title: '姓名', dataIndex: 'userName' },
    { title: '登录名', dataIndex: 'loginName' },
    { title: '部门', dataIndex: 'unitName' },
    {
      title: '操作',
      dataIndex: 'operation',
      width: 110,
      render: (_: unknown, row: UserRow) => (
        <>
          <Button type="link" size="small" onClick={() => void onSelectRow(row)}>
            查看
          </Button>
          {activeLeft === 'T' ? (
            row.applyState === 'R' ? (
              <Tooltip title="已拒绝" placement="left">
                <FrownOutlined className="red" style={{ cursor: 'default' }} />
              </Tooltip>
            ) : (
              <Popconfirm title={`撤销邀请（${String(row.userName ?? '')}）加入？`} onConfirm={() => void revokeInvite(row)}>
                <Tooltip title="撤销" placement="left">
                  <UndoOutlined className="orange" />
                </Tooltip>
              </Popconfirm>
            )
          ) : null}
        </>
      ),
    },
  ];

  const loadSystemUser = async (): Promise<void> => {
    if (!topUnit) {
      setRows([]);
      return;
    }
    setLoading(true);
    const response = await userApi.list({
      topUnit,
      ...search,
    });
    const payload = response?.data as
      | {
        code?: number;
        data?: { objList?: UserRow[] } | UserRow[];
      }
      | undefined;

    if (payload?.code === 0) {
      const list = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray((payload.data as any)?.objList)
          ? (payload.data as any).objList
          : [];
      setRows(
        (list as UserRow[]).map((item, index) => ({
          ...item,
          key: String(item.userCode ?? index),
        })),
      );
    } else {
      setRows([]);
    }
    setSelected({});
    setLoading(false);
  };

  const loadWaitUser = async (): Promise<void> => {
    if (!topUnit) {
      setRows([]);
      return;
    }
    setLoading(true);
    const response = await orgApi.applyList({
      topUnit,
      applyType: activeLeft,
      applyStates: activeLeft === 'U' ? ['A'] : ['A', 'R'],
      ...search,
    });
    const payload = response?.data as
      | {
        code?: number;
        data?: { objList?: UserRow[] } | UserRow[];
      }
      | undefined;

    if (payload?.code === 0) {
      const list = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray((payload.data as any)?.objList)
          ? (payload.data as any).objList
          : [];
      setRows(
        (list as UserRow[]).map((item, index) => ({
          ...item,
          key: String(item.userCode ?? index),
        })),
      );
    } else {
      setRows([]);
    }
    setSelected({});
    setLoading(false);
  };

  const reloadLeft = async (): Promise<void> => {
    if (activeLeft === 'O') {
      await loadSystemUser();
      return;
    }
    await loadWaitUser();
  };

  const onSelectRow = async (row: UserRow): Promise<void> => {
    const userCode = String(row.userCode ?? '');
    if (!userCode) return;

    if (activeLeft === 'O') {
      const response = await userApi.get({ topUnit, userCode });
      const payload = response?.data as { code?: number; data?: UserRow } | undefined;
      if (payload?.code === 0 && payload.data) {
        setSelected(payload.data);
      }
      return;
    }

    const response = await userApi.exactQueryUser({ loginName: String(row.loginName ?? '') });
    const payload = response?.data as { code?: number; data?: UserRow[] } | undefined;
    if (payload?.code === 0 && Array.isArray(payload.data) && payload.data[0]) {
      setSelected(payload.data[0]);
    }
  };

  const removeUser = async (row: UserRow): Promise<void> => {
    const userCode = String(row.userCode ?? '');
    if (!userCode || !topUnit) return;
    const response = await userApi.remove({ topUnit, userCode });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await loadSystemUser();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const revokeInvite = async (row: UserRow): Promise<void> => {
    const userCode = String(row.userCode ?? '');
    if (!userCode || !topUnit) return;
    const response = await orgApi.cancelInvite({ topUnit, userCode });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload?.message || '已撤销');
      await loadWaitUser();
    } else {
      message.error(payload?.message || '撤销失败');
    }
  };

  useEffect(() => {
    void reloadLeft();
  }, [activeLeft, topUnit]);

  return (
    <div className="panel_div" style={{ display: 'flex', gap: 16, minHeight: 600 }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {isSA ? (
          <Tabs
            activeKey={activeLeft}
            onChange={(key) => setActiveLeft(key as UserTab)}
            items={[
              { key: 'O', label: '已加入用户' },
              { key: 'U', label: '待审核用户' },
              { key: 'T', label: '待用户确认' },
            ]}
          />
        ) : null}

        <Space style={{ marginBottom: 12 }}>
          <Input
            allowClear
            value={search.userName}
            placeholder="姓名"
            style={{ width: 150 }}
            onChange={(event) => setSearch((prev) => ({ ...prev, userName: event.target.value }))}
          />
          <Input
            allowClear
            value={search.phoneNumber}
            placeholder="手机"
            style={{ width: 150 }}
            onChange={(event) => setSearch((prev) => ({ ...prev, phoneNumber: event.target.value }))}
          />
          <Button onClick={() => void reloadLeft()}>查询</Button>
        </Space>

        <Table
          useOrder={false}
          size="small"
          loading={loading}
          data={rows}
          pagination={false}
          columns={activeLeft === 'O' ? systemUserColumns : systemUserWaitColumns}
        />
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div style={{ marginBottom: 10 }}>基本信息</div>
        {Object.keys(selected).length ? <Descriptions column={1} size="small" items={detailItems} /> : <Empty style={{ marginTop: 24 }} />}
      </div>
    </div>
  );
}
