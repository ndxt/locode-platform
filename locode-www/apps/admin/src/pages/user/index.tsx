import './style.less';
import { DeleteOutlined, FrownOutlined, UndoOutlined } from '@ant-design/icons';
import { Descriptions, Popconfirm, Space, Tabs, Tag, Tooltip, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { orgApi, powerApi, userApi } from '@/api';
import { Empty, Form, Table, type TableRef } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import {
  systemUserColumns,
  systemUserWaitColumns,
  userRoleColumns,
  userUnitColumns,
} from './columns';
import { reloadUserItems } from './form_items';
import CheckUser from './operation/CheckUser';
import SetPassword from './operation/SetPassword';
import SetUser from './operation/SetUser';
import SetUserRole from './operation/SetUserRole';
import SetUserUnit from './operation/SetUserUnit';
import type {
  RoleOperationProps,
  UnitNameProps,
  UnitOperationProps,
  UserListParams,
  UserOperationProps,
  UserRow,
  UserTab,
} from './types';

export default function UserPage() {
  const userTableRef = useRef<TableRef>(null);
  const checkTableRef = useRef<TableRef>(null);
  const unitTableRef = useRef<TableRef>(null);
  const roleTableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = useMemo(() => isSystemUser(info) || isAdminUser(info), [info.tenantRole, topUnit]);
  const [activeLeft, setActiveLeft] = useState<UserTab>('O');
  const [params, setParams] = useState<UserListParams>({ topUnit });
  const [selected, setSelected] = useState<UserRow>({});
  const [unitRows, setUnitRows] = useState<UserRow[]>([]);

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

  const detailItems = useMemo(() => {
    const items = [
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
    ];

    if (selected.userWord) {
      items.push({ key: 'userWord', label: 'LDAP标识', children: String(selected.userWord) });
    }

    return items;
  }, [selected, userStatus.color, userStatus.text, userType.color, userType.text]);

  const reloadUser = async (overrideParams?: UserListParams): Promise<void> => {
    setSelected({});
    const currentParams = overrideParams ?? params;
    await userTableRef.current?.reload({
      ...currentParams,
      topUnit,
      ...(currentParams.subUnit ? { unitCode: '', unitPath: currentParams.unitCode } : {}),
    });
  };

  const reloadWaitUser = async (overrideParams?: UserListParams): Promise<void> => {
    setSelected({});
    const currentParams = overrideParams ?? params;
    await checkTableRef.current?.reload({
      ...currentParams,
      topUnit,
      applyType: activeLeft,
      applyStates: activeLeft === 'U' ? ['A'] : ['A', 'R'],
    });
  };

  const reloadLeft = async (overrideParams?: UserListParams): Promise<void> => {
    if (activeLeft === 'O') {
      await reloadUser(overrideParams);
      return;
    }
    await reloadWaitUser(overrideParams);
  };

  const reloadUnit = async (): Promise<void> => {
    if (activeLeft !== 'O' || !selected.userCode) {
      setUnitRows([]);
      return;
    }

    const rows = await unitTableRef.current?.reload({
      topUnit,
      userCode: selected.userCode,
    });
    setUnitRows((rows ?? []) as UserRow[]);
  };

  const reloadRole = async (): Promise<void> => {
    if (activeLeft !== 'O' || !selected.userCode) return;
    await roleTableRef.current?.reload({
      topUnit,
      userCode: selected.userCode,
    });
  };

  const selectUser = async (row?: UserRow): Promise<void> => {
    const userCode = String(row?.userCode ?? '');
    const loginName = String(row?.loginName ?? '');
    if (!userCode && !loginName) return;

    const response =
      activeLeft === 'O'
        ? await userApi.get({ topUnit, userCode })
        : await userApi.exactQueryUser({ loginName });
    const payload = response?.data as { code?: number; data?: UserRow | UserRow[] } | undefined;
    if (payload?.code === 0 && payload.data) {
      setSelected(
        activeLeft === 'O' ? (payload.data as UserRow) : ((payload.data as UserRow[])[0] ?? {}),
      );
    }
  };

  const removeUser = async (row: UserRow): Promise<void> => {
    const userCode = String(row.userCode ?? '');
    if (!userCode || !topUnit) return;

    const response = await userApi.remove({ topUnit, userCode });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadUser();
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
      message.success(payload.message || '已撤销');
      await reloadWaitUser();
    } else {
      message.error(payload?.message || '撤销失败');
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
    setParams((prev) => ({ ...prev, topUnit }));
    void reloadLeft();
  }, [activeLeft, topUnit]);

  useEffect(() => {
    void reloadUnit();
    void reloadRole();
  }, [selected.userCode, activeLeft]);

  return (
    <div className="user_page panel_div">
      <div className="left">
        {isSA ? (
          <Tabs
            activeKey={activeLeft}
            items={[
              { key: 'O', label: '已加入用户' },
              { key: 'U', label: '待审核用户' },
              { key: 'T', label: '待用户确认' },
            ]}
            onChange={(key) => setActiveLeft(key as UserTab)}
          />
        ) : null}
        <Form
          layout="inline"
          items={reloadUserItems({
            reloadLeft: (nextData) => void reloadLeft(nextData as UserListParams),
            banCheckbox: activeLeft !== 'O' || !params.unitCode,
          })}
          data={params}
          style={{ marginBottom: 10 }}
          onChange={setParams}
          onFinish={() => void reloadLeft()}
        >
          {isSA && activeLeft === 'O' ? (
            <SetUser key="operation" onOk={() => void reloadUser()} />
          ) : null}
        </Form>
        {activeLeft === 'O' ? (
          <Table
            ref={userTableRef}
            query={userApi.list}
            selection={{
              type: 'radio',
              onChange: (_keys: Array<string | number>, rows: UserRow[]) =>
                void selectUser(rows[0]),
            }}
            columns={systemUserColumns}
            banOperation={!isSA}
          >
            <UserOperation
              key="operation"
              activeLeft={activeLeft}
              isSA={isSA}
              onReload={reloadUser}
              onRemove={removeUser}
              onRevoke={revokeInvite}
            />
          </Table>
        ) : (
          <Table
            ref={checkTableRef}
            query={orgApi.applyList}
            selection={{
              type: 'radio',
              onChange: (_keys: Array<string | number>, rows: UserRow[]) =>
                void selectUser(rows[0]),
            }}
            columns={systemUserWaitColumns}
            banOperation={!isSA}
          >
            <UserOperation
              key="operation"
              activeLeft={activeLeft}
              isSA={isSA}
              onReload={reloadWaitUser}
              onRemove={removeUser}
              onRevoke={revokeInvite}
            />
          </Table>
        )}
      </div>
      <div className="right">
        <div className="title">基本信息</div>
        {Object.keys(selected).length ? (
          <Descriptions items={detailItems} />
        ) : (
          <Empty className="center" style={{ flex: 1 }} />
        )}
        {activeLeft === 'O' ? (
          <>
            <div className="title">
              用户机构
              {isSA && Object.keys(selected).length ? (
                <SetUserUnit
                  user={selected}
                  disabledUnit={unitRows}
                  onOk={() => void reloadUnit()}
                />
              ) : null}
            </div>
            <Table
              ref={unitTableRef}
              query={orgApi.listUserUnit}
              columns={userUnitColumns}
              banOperation={!isSA}
              style={{ flex: 1 }}
            >
              <UnitName key="unitName" />
              <UnitOperation
                key="operation"
                user={selected}
                unitCount={unitRows.length}
                onReload={reloadUnit}
                onRemove={removeUnit}
              />
            </Table>
            <div className="title">
              用户角色
              {isSA && Object.keys(selected).length ? (
                <SetUserRole user={selected} onOk={() => void reloadRole()} />
              ) : null}
            </div>
            <Table
              ref={roleTableRef}
              query={powerApi.listUserRole}
              columns={userRoleColumns}
              banOperation={!isSA}
              style={{ flex: 1 }}
            >
              <RoleOperation key="operation" user={selected} onRemove={removeRole} />
            </Table>
          </>
        ) : null}
      </div>
    </div>
  );
}

function UserOperation({
  row,
  activeLeft,
  isSA,
  onReload,
  onRemove,
  onRevoke,
}: UserOperationProps) {
  if (!row) return null;

  if (activeLeft === 'O') {
    return isSA ? (
      <Space size="small">
        <SetUser row={row} onOk={() => void onReload()} />
        <SetPassword row={row} />
        <Popconfirm
          title={`删除用户（${String(row.userName ?? '')}）？`}
          onConfirm={() => void onRemove(row)}
        >
          <DeleteOutlined className="red" />
        </Popconfirm>
      </Space>
    ) : null;
  }

  if (activeLeft === 'U') {
    return <CheckUser row={row} onOk={() => void onReload()} />;
  }

  return row.applyState === 'R' ? (
    <Tooltip title="已拒绝" placement="right">
      <FrownOutlined className="red" style={{ cursor: 'default' }} />
    </Tooltip>
  ) : (
    <Popconfirm
      title={`撤销邀请（${String(row.userName ?? '')}）加入？`}
      onConfirm={() => void onRevoke(row)}
    >
      <Tooltip title="撤销" placement="right">
        <UndoOutlined className="orange" />
      </Tooltip>
    </Popconfirm>
  );
}

function UnitName({ value, row }: UnitNameProps) {
  return (
    <Tooltip title={`${String(row?.unitPathName ?? '')}/${String(value ?? '')}`} placement="left">
      <span>{String(value ?? '')}</span>
    </Tooltip>
  );
}

function UnitOperation({ row, user, unitCount, onReload, onRemove }: UnitOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      <SetUserUnit row={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除用户（${String(user.userName ?? '')}）的机构（${String(row.unitName ?? '')}）中？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        {unitCount > 1 ? <DeleteOutlined className="red" /> : null}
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
