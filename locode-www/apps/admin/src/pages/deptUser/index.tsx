import { DeleteOutlined } from '@ant-design/icons';
import {
  Descriptions,
  Empty,
  Input,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Tooltip,
  Tree,
  message,
} from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { orgApi, powerApi, userApi } from '@/api';
import { type TableRef, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { buildTree, flatTree, searchTree } from '@/utils';
import { userRoleColumns, userUnitColumns } from '@/pages/user/columns';
import SetPassword from '@/pages/user/operation/SetPassword';
import SetUser from '@/pages/user/operation/SetUser';
import SetUserRole from '@/pages/user/operation/SetUserRole';
import SetUserUnit from '@/pages/user/operation/SetUserUnit';
import './style.less';
import type { UserRow, UserTreeRow } from './types';

export default function DeptUserPage() {
  const unitTableRef = useRef<TableRef>(null);
  const roleTableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [treeData, setTreeData] = useState<UserTreeRow[]>([]);
  const [selected, setSelected] = useState<UserRow>({});
  const [userUnits, setUserUnits] = useState<UserRow[]>([]);

  const filteredTree = useMemo(
    () => searchTree(treeData as any[], keyword, { keys: ['title'] }) as UserTreeRow[],
    [keyword, treeData],
  );

  const userType = useMemo(() => {
    if (selected.userType === 'R') return { text: '自行注册', color: 'green' };
    if (selected.userType === 'M') return { text: '系统创建', color: 'blue' };
    return { text: '未知', color: 'default' };
  }, [selected.userType]);

  const userStatus = useMemo(() => {
    if (selected.userStatus === 'T') return { text: '在职', color: 'green' };
    if (selected.userStatus === 'F') return { text: '离职', color: 'red' };
    if (selected.userStatus === 'W') return { text: '未加入', color: 'orange' };
    return { text: '未知', color: 'default' };
  }, [selected.userStatus]);

  const reloadRight = async (): Promise<void> => {
    await Promise.all([reloadUnit(), reloadRole()]);
  };

  const reload = async (): Promise<void> => {
    if (!topUnit) return;
    setLoading(true);
    setTreeData([]);
    setSelected({});
    const response = await orgApi.listSubUnitUser({
      topUnit,
      parentUnitCodes: topUnit,
    });
    const payload = response?.data as { code?: number; data?: UserTreeRow[] } | undefined;
    const data = payload?.code === 0 && Array.isArray(payload.data) ? payload.data : [];
    const flattened = flatTree(data as any[], {
      subKey: 'subUnits',
      cb: (node) => {
        const unitUsers = Array.isArray(node.unitUsers) ? node.unitUsers : [];
        node.key = node.unitCode;
        node.title = node.unitName;
        node.children = unitUsers.map((item: UserTreeRow) => ({
          ...item,
          key: item.userCode,
          title: `${String(item.userName ?? '')}（${String(item.loginName ?? '')}）`,
        }));
        node.disabled = true;
        delete node.unitUsers;
      },
    }) as UserTreeRow[];
    setTreeData(
      buildTree(flattened as any[], {
        key: 'unitCode',
        parentKey: 'parentUnit',
      }) as UserTreeRow[],
    );
    setLoading(false);
  };

  const selectUser = async (userCode: string): Promise<void> => {
    if (!userCode) return;
    const response = await userApi.get({ topUnit, userCode });
    const payload = response?.data as { code?: number; data?: UserRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      setSelected(payload.data);
    }
  };

  const reloadUnit = async (): Promise<void> => {
    if (!selected.userCode) return;
    const rows = await unitTableRef.current?.reload({
      topUnit,
      userCode: selected.userCode,
    });
    setUserUnits((rows ?? []) as UserRow[]);
  };

  const reloadRole = async (): Promise<void> => {
    if (!selected.userCode) return;
    await roleTableRef.current?.reload({
      topUnit,
      userCode: selected.userCode,
    });
  };

  const removeUser = async (row: UserRow): Promise<void> => {
    const response = await userApi.remove({ topUnit, userCode: row.userCode });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const removeUnit = async (row: UserRow): Promise<void> => {
    const response = await orgApi.removeUserUnit(String(row.userUnitId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadUnit();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const removeRole = async (row: UserRow): Promise<void> => {
    const response = await powerApi.removeUserRole(
      String(selected.userCode ?? ''),
      String(row.roleCode ?? ''),
    );
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadRole();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload();
  }, [topUnit]);

  useEffect(() => {
    void reloadRight();
  }, [selected.userCode]);

  return (
    <div className="dept_user_page panel_div">
      <div className="left">
        <div className="search">
          <Input
            allowClear
            value={keyword}
            placeholder="请输入姓名或代码"
            onChange={(event) => setKeyword(event.target.value)}
          />
          <SetUser onOk={() => void reload()} />
        </div>
        {loading ? (
          <Spin className="center" />
        ) : filteredTree.length ? (
          <Tree
            blockNode
            defaultExpandAll
            treeData={filteredTree as any[]}
            selectedKeys={[String(selected.userCode ?? '')]}
            titleRender={(node) => (
              <UserTitle node={node as UserTreeRow} onReload={reload} onRemove={removeUser} />
            )}
            onSelect={(_, info) => void selectUser(String((info.node as any).userCode ?? ''))}
          />
        ) : (
          <Empty className="center" />
        )}
      </div>
      <div className="right">
        <div className="title">基本信息</div>
        {Object.keys(selected).length ? (
          <Descriptions>
            <Descriptions.Item label="用户ID">{String(selected.userCode ?? '')}</Descriptions.Item>
            <Descriptions.Item label="姓名">{String(selected.userName ?? '')}</Descriptions.Item>
            <Descriptions.Item label="登录名">{String(selected.loginName ?? '')}</Descriptions.Item>
            <Descriptions.Item label="类型">
              <Tag bordered={false} color={userType.color}>
                {userType.text}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="状态">
              <Tag bordered={false} color={userStatus.color}>
                {userStatus.text}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="工号">{String(selected.jobNumber ?? '')}</Descriptions.Item>
            <Descriptions.Item label="手机">{String(selected.phoneNumber ?? '')}</Descriptions.Item>
            <Descriptions.Item label="邮箱">{String(selected.emailId ?? '')}</Descriptions.Item>
            <Descriptions.Item label="排序">{String(selected.userOrder ?? '')}</Descriptions.Item>
            <Descriptions.Item label="标签">{String(selected.userTag ?? '')}</Descriptions.Item>
          </Descriptions>
        ) : (
          <Empty className="center" style={{ flex: 1 }} />
        )}
        <div className="title">
          用户机构
          {Object.keys(selected).length ? (
            <SetUserUnit user={selected} disabledUnit={userUnits} onOk={() => void reloadUnit()} />
          ) : null}
        </div>
        <Table
          ref={unitTableRef}
          query={orgApi.listUserUnit}
          columns={userUnitColumns}
          style={{ flex: 1 }}
        >
          <UnitName key="unitName" />
          <UnitOperation key="operation" onReload={reloadUnit} onRemove={removeUnit} />
        </Table>
        <div className="title">
          用户角色
          {Object.keys(selected).length ? (
            <SetUserRole user={selected} onOk={() => void reloadRole()} />
          ) : null}
        </div>
        <Table
          ref={roleTableRef}
          query={powerApi.listUserRole}
          columns={userRoleColumns}
          style={{ flex: 1 }}
        >
          <RoleOperation key="operation" user={selected} onRemove={removeRole} />
        </Table>
      </div>
    </div>
  );
}

function UserTitle({
  node,
  onReload,
  onRemove,
}: {
  node: UserTreeRow;
  onReload: () => Promise<void>;
  onRemove: (row: UserRow) => Promise<void>;
}) {
  return (
    <>
      <span className="text">{String(node.title ?? '')}</span>
      {node.userCode ? (
        <span onClick={(event) => event.stopPropagation()}>
          <SetUser row={node} onOk={() => void onReload()} />
          <SetPassword row={node} />
          <Popconfirm
            title={`删除用户（${String(node.userName ?? '')}）？`}
            onConfirm={() => void onRemove(node)}
          >
            <DeleteOutlined className="red" />
          </Popconfirm>
        </span>
      ) : null}
    </>
  );
}

function UnitName({ value, row }: { value?: unknown; row?: UserRow }) {
  return (
    <Tooltip title={`${String(row?.unitPathName ?? '')}/${String(value ?? '')}`} placement="left">
      <span>{String(value ?? '')}</span>
    </Tooltip>
  );
}

function UnitOperation({
  row,
  onReload,
  onRemove,
}: {
  row?: UserRow;
  onReload: () => Promise<void>;
  onRemove: (row: UserRow) => Promise<void>;
}) {
  if (!row) return null;

  return (
    <Space size="small">
      <SetUserUnit row={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除用户的机构（${String(row.unitName ?? '')}）中？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}

function RoleOperation({
  row,
  user,
  onRemove,
}: {
  row?: UserRow;
  user: UserRow;
  onRemove: (row: UserRow) => Promise<void>;
}) {
  if (!row) return null;

  return (
    <Popconfirm
      title={`删除用户（${String(user.userName ?? '')}）的角色（${String(row.roleName ?? '')}）？`}
      placement="topRight"
      onConfirm={() => void onRemove(row)}
    >
      <DeleteOutlined className="red" />
    </Popconfirm>
  );
}
