import { DeleteOutlined } from '@ant-design/icons';
import {
  Checkbox,
  Descriptions,
  Menu,
  Popconfirm,
  Space,
  Spin,
  Tabs,
  Tree,
  message,
  type TreeProps,
} from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { appApi, ddeApi, powerApi } from '@/api';
import { Empty, Form, Table, type TableRef } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { roleUserColumns } from './columns';
import { reloadRoleUserItems } from './form_items';
import SetRole from './operation/SetRole';
import SetRoleUser from './operation/SetRoleUser';
import './style.less';
import type {
  RoleMenuLabelProps,
  RolePowerNode,
  RoleRow,
  RoleUserOperationProps,
  RoleUserRow,
} from './types';

const roleTypes: Record<string, string> = {
  F: '系统内置的',
  G: '全局的',
  D: '租户（机构）角色',
  S: '业务系统角色',
  A: '虚拟的，代表全部，用于查询',
};

type RolePowerTreeProps = TreeProps;
type RolePowerCheckInfo = Parameters<NonNullable<TreeProps['onCheck']>>[1];

function readTreeKey(value: unknown, fallback: string): string {
  const key = String(value ?? '').trim();
  return key || fallback;
}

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
  const [menuOpenKeys, setMenuOpenKeys] = useState<string[]>([]);
  const [roleUserParams, setRoleUserParams] = useState<Record<string, unknown>>({ topUnit });
  const [appMap, setAppMap] = useState<Map<string, string>>(new Map());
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

  const reloadRoles = async (nextHasRole = hasRole): Promise<void> => {
    if (!topUnit) return;
    setLoading(true);
    setSelected({});
    setCheckedKeys([]);
    const response = await powerApi.listRole({ topUnit, hasRole: nextHasRole });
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
    const walk = (nodes: RolePowerNode[] = [], parentKey = 'power'): RolePowerNode[] =>
      nodes.map((node, index) => {
        const { children: rawChildren, modules, optApis, ...nodeProps } = node;
        const children = modules ?? optApis ?? rawChildren;
        const key = readTreeKey(
          node.optApiId ?? node.moduleId ?? node.applicationId ?? node.key,
          `${parentKey}-${index}`,
        );
        const nextNode: RolePowerNode = {
          ...nodeProps,
          checkable: !!node.optApiId,
          key,
          title: String(node.optName ?? node.moduleName ?? node.appName ?? ''),
        };
        if (children?.length) nextNode.children = walk(children, key);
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

  const checkPower = async (_keys: unknown, info: RolePowerCheckInfo): Promise<void> => {
    const node = info?.node as unknown as RolePowerNode;
    const optApiId = node.optApiId;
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

  const loadApps = async (): Promise<void> => {
    const response = await appApi.list({ topUnit });
    const payload = response?.data as
      | { code?: number; data?: unknown }
      | undefined;
    if (payload?.code === 0) {
      const body = payload.data;
      const list = Array.isArray(body)
        ? body
        : Array.isArray((body as Record<string, unknown>)?.objList)
          ? ((body as Record<string, unknown>).objList as Array<Record<string, unknown>>)
          : [];
      setAppMap(new Map(list.map((item) => [String(item.applicationId ?? ''), String(item.appName ?? '')])));
    }
  };

  useEffect(() => {
    setRoleUserParams((prev) => ({ ...prev, topUnit }));
    void reloadRoles();
    void initPower();
    void loadApps();
  }, [topUnit]);

  useEffect(() => {
    void reloadRight();
  }, [selected.roleCode, active]);

  const menuItems = useMemo(() => {
    const toChildren = (list: RoleRow[]) =>
      list.map((row) => ({
        key: String(row.roleCode ?? ''),
        label: <RoleMenuLabel row={row} onReload={reloadRoles} onRemove={removeRole} />,
      }));

    const items: Array<{ key: string; label: string; children: ReturnType<typeof toChildren> }> = [];

    const fRoles = roles.filter((r) => r.roleType === 'F');
    if (fRoles.length) items.push({ key: 'F', label: '平台内置角色', children: toChildren(fRoles) });

    const dRoles = roles.filter((r) => r.roleType === 'D');
    if (dRoles.length) items.push({ key: 'D', label: '租户角色', children: toChildren(dRoles) });

    const sMap = new Map<string, RoleRow[]>();
    roles
      .filter((r) => r.roleType === 'S')
      .forEach((r) => {
        const appId = String(r.applicationId ?? '');
        if (!sMap.has(appId)) sMap.set(appId, []);
        sMap.get(appId)!.push(r);
      });
    sMap.forEach((appRoles, appId) => {
      items.push({
        key: appId,
        label: appMap.get(appId) || appId,
        children: toChildren(appRoles),
      });
    });

    return items;
  }, [roles, appMap]);

  return (
    <div className="role_page panel_div">
      <div className="left">
        <div className="search">
          <Checkbox
            checked={hasRole}
            onChange={(event) => {
              const nextHasRole = event.target.checked;
              setHasRole(nextHasRole);
              void reloadRoles(nextHasRole);
            }}
          >
            仅显示有角色的应用
          </Checkbox>
          <SetRole onOk={() => void reloadRoles()} />
        </div>
        {loading ? (
          <Spin className="center" />
        ) : roles.length ? (
          <Menu
            mode="inline"
            openKeys={menuOpenKeys}
            selectedKeys={[String(selected.roleCode ?? '')]}
            items={menuItems}
            onOpenChange={setMenuOpenKeys}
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
              <Descriptions
                items={[
                  { key: 'roleCode', label: '编码', children: String(selected.roleCode ?? '') },
                  { key: 'roleName', label: '名称', children: String(selected.roleName ?? '') },
                  {
                    key: 'roleType',
                    label: '类型',
                    children: roleTypes[String(selected.roleType ?? '')] ?? '',
                  },
                  { key: 'roleDesc', label: '描述', children: String(selected.roleDesc ?? '') },
                ]}
              />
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
                treeData={(power as unknown as RolePowerTreeProps['treeData']) ?? []}
                titleRender={(node) => {
                  const item = node as unknown as RolePowerNode;
                  return (
                    <span className={item.optApiId ? 'orange' : item.isBlue ? 'blue' : ''}>
                      {item.title}
                    </span>
                  );
                }}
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

function RoleMenuLabel({ row, onReload, onRemove }: RoleMenuLabelProps) {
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

function RoleUserOperation({ row, role, onRemove }: RoleUserOperationProps) {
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
