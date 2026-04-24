import { DeleteOutlined } from '@ant-design/icons';
import { Checkbox, Descriptions, Menu, Popconfirm, Space, Tabs, Tree, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ddeApi, powerApi } from '@/api';
import { Empty, Form, Table, type TableRef } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { roleUserColumns } from './columns';
import { reloadRoleUserItems } from './form_items';
import SetRole from './operation/SetRole';
import SetRoleUser from './operation/SetRoleUser';
import './style.less';
import type { RolePowerNode, RoleRow, RoleUserRow } from './types';

const roleTypes: Record<string, string> = {
  F: '系统内置的',
  G: '全局的',
  D: '租户（机构）角色',
  S: '业务系统角色',
  A: '虚拟的，代表全部，用于查询',
};

export default function RolePage() {
  const userTableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [hasRole, setHasRole] = useState(false);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [selected, setSelected] = useState<RoleRow>({});
  const [active, setActive] = useState('1');
  const [roleUserParams, setRoleUserParams] = useState<Record<string, unknown>>({ topUnit });
  const [roleUsers, setRoleUsers] = useState<RoleUserRow[]>([]);
  const [power, setPower] = useState<RolePowerNode[]>([]);
  const [checkedKeys, setCheckedKeys] = useState<React.Key[]>([]);

  const isDefaultRole = selected.roleType === 'F';

  const roleMap = useMemo(() => {
    const map = new Map<string, RoleRow>();
    roles.forEach((item) => {
      if (item.roleCode) map.set(String(item.roleCode), item);
    });
    return map;
  }, [roles]);

  const reloadRoleUser = async (): Promise<void> => {
    if (!selected.roleCode) return;
    const rows = await userTableRef.current?.reload({
      ...roleUserParams,
      topUnit,
      roleCode: selected.roleCode,
    });
    setRoleUsers((rows ?? []) as RoleUserRow[]);
  };

  const markParentBlue = (nodes: RolePowerNode[], selectedIds: Set<string>): RolePowerNode[] =>
    nodes.map((node) => {
      const children = node.children?.length ? markParentBlue(node.children, selectedIds) : [];
      const hasSelectedChild = children.some(
        (child) => child.isBlue || selectedIds.has(String(child.optApiId ?? child.key ?? '')),
      );
      const nextNode: RolePowerNode = {
        ...node,
        isBlue: !node.optApiId && hasSelectedChild,
      };
      if (children.length) nextNode.children = children;
      return nextNode;
    });

  const loadRolePower = async (): Promise<void> => {
    if (!selected.roleCode) return;
    const response = await powerApi.listRolePower({ topUnit, roleCode: selected.roleCode });
    const payload = response?.data as
      | { code?: number; data?: Array<{ optApiId?: string }> }
      | undefined;
    const ids =
      payload?.code === 0 ? (payload.data ?? []).map((item) => String(item.optApiId)) : [];
    setCheckedKeys(ids);
    setPower((prev) => markParentBlue(prev, new Set(ids)));
  };

  const reloadRight = async (nextActive = active): Promise<void> => {
    if (nextActive === '1') {
      if (!isDefaultRole) await reloadRoleUser();
      return;
    }
    await loadRolePower();
  };

  const selectRole = async (roleCode: string): Promise<void> => {
    if (!roleCode || roleCode === 'GD') return;
    const response = await powerApi.getRole({ topUnit, roleCode });
    const payload = response?.data as { code?: number; data?: RoleRow } | undefined;
    const nextSelected =
      payload?.code === 0 && payload.data ? payload.data : (roleMap.get(roleCode) ?? {});
    setSelected(nextSelected);
  };

  const reloadRoles = async (): Promise<void> => {
    if (!topUnit) return;
    setLoading(true);
    setSelected({});
    setCheckedKeys([]);
    const response = await powerApi.listRole({ topUnit, hasRole });
    const payload = response?.data as { code?: number; data?: RoleRow[] } | undefined;
    const list = payload?.code === 0 ? (payload.data ?? []) : [];
    setRoles(list);
    if (list[0]?.roleCode) {
      await selectRole(String(list[0].roleCode));
    }
    setLoading(false);
  };

  const initPower = async (): Promise<void> => {
    if (!topUnit) return;
    const response = await ddeApi.apiTree(topUnit);
    const payload = response?.data as { code?: number; data?: RolePowerNode[] } | undefined;
    const walk = (nodes: RolePowerNode[] = []): RolePowerNode[] =>
      nodes.map((node) => {
        const children =
          (node.modules as RolePowerNode[] | undefined) ??
          (node.optApis as RolePowerNode[] | undefined);
        const nextNode: RolePowerNode = {
          ...node,
          checkable: !!node.optApiId,
          key: String(node.optApiId ?? node.moduleId ?? node.applicationId ?? ''),
          title: String(node.optName ?? node.moduleName ?? node.appName ?? ''),
        };
        if (children?.length) nextNode.children = walk(children);
        return nextNode;
      });
    setPower(payload?.code === 0 ? walk(payload.data ?? []) : []);
  };

  const removeRole = async (row: RoleRow): Promise<void> => {
    const response = await powerApi.removeRole(String(row.roleCode ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadRoles();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const removeRoleUser = async (row: RoleUserRow): Promise<void> => {
    const response = await powerApi.removeUserRole(
      String(row.userCode ?? ''),
      String(selected.roleCode ?? ''),
    );
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadRoleUser();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const checkPower = async (_keys: unknown, info: any): Promise<void> => {
    const optApiId = info?.node?.optApiId;
    if (!optApiId || !selected.roleCode) return;
    const response = info.checked
      ? await powerApi.addRolePower({ topUnit, roleCode: selected.roleCode, optApiId })
      : await powerApi.removeRolePower(String(selected.roleCode), String(optApiId));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('设置成功');
      await loadRolePower();
    } else {
      message.error(payload?.message || '设置失败');
    }
  };

  useEffect(() => {
    setRoleUserParams((prev) => ({ ...prev, topUnit }));
    void reloadRoles();
    void initPower();
  }, [topUnit]);

  useEffect(() => {
    void reloadRight();
  }, [selected.roleCode, active]);

  const menuItems = useMemo(
    () => [
      {
        key: 'GD',
        label: '租户角色',
        children: roles.map((row) => ({
          key: String(row.roleCode ?? ''),
          label: <RoleMenuLabel row={row} onReload={reloadRoles} onRemove={removeRole} />,
        })),
      },
    ],
    [roles],
  );

  return (
    <div className="role_page panel_div">
      <div className="left">
        <div className="search">
          <Checkbox checked={hasRole} onChange={(event) => setHasRole(event.target.checked)}>
            仅显示有角色的应用
          </Checkbox>
          <SetRole onOk={() => void reloadRoles()} />
        </div>
        {loading ? (
          <div className="center">加载中...</div>
        ) : roles.length ? (
          <Menu
            mode="inline"
            openKeys={['GD']}
            selectedKeys={[String(selected.roleCode ?? '')]}
            items={menuItems}
            onSelect={({ key }) => void selectRole(String(key))}
          />
        ) : (
          <Empty className="center" />
        )}
      </div>
      <div className="right">
        <Tabs
          activeKey={active}
          size="small"
          items={[
            { key: '1', label: '基本信息/角色用户' },
            { key: '2', label: '业务权限' },
          ]}
          onChange={setActive}
        />
        {active === '1' ? (
          <>
            {Object.keys(selected).length ? (
              <Descriptions>
                <Descriptions.Item label="编码">
                  {String(selected.roleCode ?? '')}
                </Descriptions.Item>
                <Descriptions.Item label="名称">
                  {String(selected.roleName ?? '')}
                </Descriptions.Item>
                <Descriptions.Item label="类型">
                  {roleTypes[String(selected.roleType ?? '')] ?? ''}
                </Descriptions.Item>
                <Descriptions.Item label="描述">
                  {String(selected.roleDesc ?? '')}
                </Descriptions.Item>
              </Descriptions>
            ) : (
              <Empty />
            )}
            {!isDefaultRole ? (
              <>
                <Form
                  layout="inline"
                  items={reloadRoleUserItems}
                  data={roleUserParams}
                  style={{ marginBottom: 10 }}
                  onChange={setRoleUserParams}
                  onFinish={() => void reloadRoleUser()}
                >
                  {selected.roleCode ? (
                    <SetRoleUser
                      key="operation"
                      role={selected}
                      disabledUser={roleUsers}
                      onOk={() => void reloadRoleUser()}
                    />
                  ) : null}
                </Form>
                <Table ref={userTableRef} query={powerApi.listRoleUser} columns={roleUserColumns}>
                  <RoleUserOperation key="operation" role={selected} onRemove={removeRoleUser} />
                </Table>
              </>
            ) : null}
          </>
        ) : (
          <>
            {Object.keys(selected).length ? (
              <Tree
                blockNode
                checkable
                autoExpandParent
                selectable={false}
                checkedKeys={checkedKeys}
                treeData={power as any[]}
                titleRender={(node: any) => (
                  <span className={node.optApiId ? 'orange' : node.isBlue ? 'blue' : ''}>
                    {node.title}
                  </span>
                )}
                onCheck={(keys, info) => void checkPower(keys, info)}
              />
            ) : (
              <Empty className="center" />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function RoleMenuLabel({
  row,
  onReload,
  onRemove,
}: {
  row: RoleRow;
  onReload: () => Promise<void>;
  onRemove: (row: RoleRow) => Promise<void>;
}) {
  const removable = !['F', 'G'].includes(String(row.roleType ?? ''));

  if (!removable) return <span>{String(row.roleName ?? '')}</span>;

  return (
    <div className="role_menu_label">
      <span>{String(row.roleName ?? '')}</span>
      <Space size="small" onClick={(event) => event.stopPropagation()}>
        <SetRole row={row} onOk={() => void onReload()} />
        <Popconfirm
          title={`删除角色（${String(row.roleName ?? '')}）？`}
          onConfirm={() => void onRemove(row)}
        >
          <DeleteOutlined className="red" />
        </Popconfirm>
      </Space>
    </div>
  );
}

function RoleUserOperation({
  row,
  role,
  onRemove,
}: {
  row?: RoleUserRow;
  role: RoleRow;
  onRemove: (row: RoleUserRow) => Promise<void>;
}) {
  if (!row) return null;

  return (
    <Popconfirm
      title={`从角色（${String(role.roleName ?? '')}）中删除用户（${String(row.userName ?? '')}）？`}
      placement="topRight"
      onConfirm={() => void onRemove(row)}
    >
      <DeleteOutlined className="red" />
    </Popconfirm>
  );
}
