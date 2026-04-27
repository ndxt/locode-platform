import { DeleteOutlined } from '@ant-design/icons';
import { Descriptions, Input, Popconfirm, Space, Spin, Tag, Tooltip, Tree, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { orgApi, powerApi, userApi } from '@/api';
import { Empty, Table, type TableRef } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { buildTree, flatTree, searchTree } from '@/utils';
import { userRoleColumns, userUnitColumns } from '@/pages/user/columns';
import SetPassword from '@/pages/user/operation/SetPassword';
import SetUser from '@/pages/user/operation/SetUser';
import SetUserRole from '@/pages/user/operation/SetUserRole';
import SetUserUnit from '@/pages/user/operation/SetUserUnit';
import './style.less';
import type {
  RoleOperationProps,
  UnitNameProps,
  UnitOperationProps,
  UserRow,
  UserTitleProps,
  UserTreeRow,
} from './types';

function getUserTreeKey(item: UserTreeRow, index: number): string {
  return String(
    item.userCode ?? item.userUnitId ?? item.loginName ?? item.userName ?? `unknown-user-${index}`,
  );
}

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
        node.key = String(node.unitCode ?? node.unitName ?? 'unknown-unit');
        node.title = node.unitName;
        node.children = unitUsers.map((item: UserTreeRow, index: number) => ({
          ...item,
          key: getUserTreeKey(item, index),
          title: `${String(item.userName ?? '')}（${String(item.loginName ?? '')}）`,
        }));
        node.disabled = true;
        delete node.unitUsers;
      },
    }).filter((item) => item.unitCode) as UserTreeRow[];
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
          <Descriptions
            items={[
              { key: 'userCode', label: '用户ID', children: String(selected.userCode ?? '') },
              { key: 'userName', label: '姓名', children: String(selected.userName ?? '') },
              { key: 'loginName', label: '登录名', children: String(selected.loginName ?? '') },
              {
                key: 'userType',
                label: '类型',
                children: (
                  <Tag variant="filled" color={userType.color}>
                    {userType.text}
                  </Tag>
                ),
              },
              {
                key: 'userStatus',
                label: '状态',
                children: (
                  <Tag variant="filled" color={userStatus.color}>
                    {userStatus.text}
                  </Tag>
                ),
              },
              { key: 'jobNumber', label: '工号', children: String(selected.jobNumber ?? '') },
              { key: 'phoneNumber', label: '手机', children: String(selected.phoneNumber ?? '') },
              { key: 'emailId', label: '邮箱', children: String(selected.emailId ?? '') },
              { key: 'userOrder', label: '排序', children: String(selected.userOrder ?? '') },
              { key: 'userTag', label: '标签', children: String(selected.userTag ?? '') },
            ]}
          />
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
          <UnitOperation
            key="operation"
            user={selected}
            onReload={reloadUnit}
            onRemove={removeUnit}
          />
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

function UserTitle({ node, onReload, onRemove }: UserTitleProps) {
  return (
    <>
      <span className="text">{String(node.title ?? '')}</span>
      {node.userCode ? (
        <span className="tree_operation" onClick={(event) => event.stopPropagation()}>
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

function UnitName({ value, row }: UnitNameProps) {
  return (
    <Tooltip title={`${String(row?.unitPathName ?? '')}/${String(value ?? '')}`} placement="left">
      <span>{String(value ?? '')}</span>
    </Tooltip>
  );
}

function UnitOperation({ row, user, onReload, onRemove }: UnitOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      <SetUserUnit row={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除用户（${String(user.userName ?? '')}）的机构（${String(row.unitName ?? '')}）中？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}

function RoleOperation({ row, user, onRemove }: RoleOperationProps) {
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
