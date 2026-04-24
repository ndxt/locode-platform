import { DeleteOutlined, FrownOutlined, UndoOutlined } from '@ant-design/icons';
import {
  Button,
  Descriptions,
  Empty,
  Input,
  Popconfirm,
  Space,
  Spin,
  Tabs,
  Tag,
  Tooltip,
  message,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { orgApi } from '@/api';
import { Table } from '@/components';
import { resolveUserInfo, useStore, isSystemUser, isAdminUser } from '@/store';
import { buildTree, searchTree } from '@/utils';
import { unitUserColumns, userWaitColumns } from './columns';
import QueryUser from './operation/QueryUser';
import SetUnit from './operation/SetUnit';
import SetUnitUser from './operation/SetUnitUser';
import SyncLdap from './operation/SyncLdap';
import type { TreeNodeProps, UnitRow, UnitUserRow, UserWaitRow } from './types';

export default function UnitPage() {
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = useMemo(() => isSystemUser(info) || isAdminUser(info), [info.tenantRole, topUnit]);

  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [treeData, setTreeData] = useState<UnitRow[]>([]);
  const [selected, setSelected] = useState<UnitRow>({});
  const [active, setActive] = useState('1');

  const [unitUserLoading, setUnitUserLoading] = useState(false);
  const [unitUserKeyword, setUnitUserKeyword] = useState('');
  const [unitUserList, setUnitUserList] = useState<UnitUserRow[]>([]);
  const [userWaitLoading, setUserWaitLoading] = useState(false);
  const [userWaitKeyword, setUserWaitKeyword] = useState('');
  const [userWaitList, setUserWaitList] = useState<UserWaitRow[]>([]);

  const filteredTree = useMemo(
    () => searchTree(treeData as any[], keyword, { keys: ['unitName', 'unitCode'] }) as UnitRow[],
    [keyword, treeData],
  );

  const disabledUserCodes = useMemo(
    () => unitUserList.map((row) => String(row.userCode ?? '')).filter(Boolean),
    [unitUserList],
  );

  const loadUnits = async (): Promise<void> => {
    if (!topUnit) return;
    setLoading(true);
    const response = await orgApi.listUnit({ topUnit, pageSize: -1 });
    const payload = response?.data as { code?: number; data?: { objList?: UnitRow[] } } | undefined;
    if (payload?.code === 0 && payload.data?.objList?.length) {
      const source = payload.data.objList.map((item) => ({ ...item }));
      const tree = buildTree(source as any[], {
        key: 'unitCode',
        parentKey: 'parentUnit',
      }) as UnitRow[];
      setTreeData(tree);
      const first = tree[0];
      if (first?.unitCode) {
        await selectUnit(String(first.unitCode));
      }
    } else {
      setTreeData([]);
      setSelected({});
    }
    setLoading(false);
  };

  const loadUnitUsers = async (params?: { userName?: string }): Promise<void> => {
    const unitCode = String(selected.unitCode ?? '');
    if (!topUnit || !unitCode) {
      setUnitUserList([]);
      return;
    }

    setUnitUserLoading(true);
    const response = await orgApi.listUnitUser({
      topUnit,
      unitCode,
      ...(params ?? {}),
    });
    const payload = response?.data as
      | {
          code?: number;
          data?: { objList?: UnitUserRow[] } | UnitUserRow[];
        }
      | undefined;

    if (payload?.code === 0) {
      const list = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray((payload.data as any)?.objList)
          ? (payload.data as any).objList
          : [];
      setUnitUserList(
        (list as UnitUserRow[]).map((item, index) => ({
          ...item,
          key: String(item.userUnitId ?? item.userCode ?? index),
        })),
      );
    } else {
      setUnitUserList([]);
    }
    setUnitUserLoading(false);
  };

  const selectUnit = async (unitCode: string): Promise<void> => {
    if (!unitCode) return;
    const response = await orgApi.getUnit({ topUnit, unitCode });
    const payload = response?.data as { code?: number; data?: UnitRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      setSelected(payload.data);
      if (active === '2') {
        await loadUnitUsers({ userName: unitUserKeyword });
      }
    }
  };

  const loadUserWait = async (params?: { userName?: string }): Promise<void> => {
    if (!topUnit) {
      setUserWaitList([]);
      return;
    }
    setUserWaitLoading(true);
    const response = await orgApi.applyList({
      topUnit,
      applyType: 'T',
      applyStates: ['A', 'R'],
      ...(params ?? {}),
    });
    const payload = response?.data as
      | {
          code?: number;
          data?: { objList?: UserWaitRow[] } | UserWaitRow[];
        }
      | undefined;

    if (payload?.code === 0) {
      const list = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray((payload.data as any)?.objList)
          ? (payload.data as any).objList
          : [];
      setUserWaitList(
        (list as UserWaitRow[]).map((item, index) => ({
          ...item,
          key: String(item.userCode ?? index),
        })),
      );
    } else {
      setUserWaitList([]);
    }
    setUserWaitLoading(false);
  };

  const removeUnit = async (unitCode: string): Promise<void> => {
    const response = await orgApi.removeUnit(unitCode);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await loadUnits();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const removeUnitUser = async (userUnitId: string): Promise<void> => {
    const response = await orgApi.removeUserUnit(userUnitId);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await loadUnitUsers({ userName: unitUserKeyword });
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const revokeInvite = async (userCode: string): Promise<void> => {
    const response = await orgApi.cancelInvite({ topUnit, userCode });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload.message || '撤销成功');
      await loadUserWait({ userName: userWaitKeyword });
    } else {
      message.error(payload?.message || '撤销失败');
    }
  };

  useEffect(() => {
    void loadUnits();
  }, [topUnit]);

  useEffect(() => {
    if (active === '2') {
      void loadUnitUsers({ userName: unitUserKeyword });
    }
    if (active === '3') {
      void loadUserWait({ userName: userWaitKeyword });
    }
  }, [active, selected.unitCode]);

  const status = useMemo(() => {
    const unitStatus = String(selected.unitStatus ?? '');
    if (unitStatus === 'T') return { text: '生效中', color: 'green' };
    if (unitStatus === 'F') return { text: '已失效', color: 'red' };
    return { text: '未知', color: 'default' };
  }, [selected.unitStatus]);

  const basicInfoItems = useMemo(
    () => [
      { key: 'unitCode', label: '代码', children: String(selected.unitCode ?? '') },
      { key: 'depNo', label: '编码', children: String(selected.depNo ?? '') },
      { key: 'parentUnit', label: '父机构', children: String(selected.parentUnit ?? '') },
      { key: 'unitName', label: '名称', children: String(selected.unitName ?? '') },
      { key: 'unitShortName', label: '简称', children: String(selected.unitShortName ?? '') },
      { key: 'englishName', label: '英文名', children: String(selected.englishName ?? '') },
      { key: 'unitOrder', label: '排序', children: String(selected.unitOrder ?? '') },
      { key: 'unitTag', label: '标签', children: String(selected.unitTag ?? '') },
      { key: 'unitStatus', label: '状态', children: <Tag color={status.color}>{status.text}</Tag> },
      { key: 'unitDesc', label: '描述', children: String(selected.unitDesc ?? '') },
    ],
    [selected, status.color, status.text],
  );

  return (
    <div className="panel_div" style={{ display: 'flex', gap: 16, minHeight: 600 }}>
      <div className="left" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <Input
            allowClear
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="请输入名称或代码"
          />
          {isSA ? (
            <>
              <SetUnit topUnit={topUnit} parent={selected} onOk={() => void loadUnits()} />
              <SyncLdap topUnit={topUnit} />
            </>
          ) : null}
        </div>

        {loading ? (
          <Spin style={{ marginTop: 24 }} />
        ) : filteredTree.length ? (
          <div style={{ marginTop: 12, overflow: 'auto', border: '1px solid #f0f0f0', padding: 8 }}>
            {(filteredTree as UnitRow[]).map((node) => (
              <TreeNode
                key={String(node.unitCode)}
                node={node}
                selectedCode={String(selected.unitCode ?? '')}
                onSelect={(code) => void selectUnit(code)}
                onRemove={(code) => void removeUnit(code)}
                isSA={isSA}
                onReload={() => void loadUnits()}
                topUnit={topUnit}
              />
            ))}
          </div>
        ) : (
          <Empty style={{ marginTop: 24 }} />
        )}
      </div>

      <div className="right" style={{ flex: 2, overflow: 'hidden' }}>
        <Tabs
          activeKey={active}
          onChange={setActive}
          items={[
            { key: '1', label: '基本信息' },
            { key: '2', label: '机构用户' },
            ...(isSA ? [{ key: '3', label: '待用户确认' }] : []),
          ]}
        />

        {active === '1' ? (
          Object.keys(selected).length ? (
            <Descriptions column={3} size="small" items={basicInfoItems} />
          ) : (
            <Empty />
          )
        ) : null}

        {active === '2' ? (
          <div>
            <Space style={{ marginBottom: 12 }}>
              <Input
                allowClear
                value={unitUserKeyword}
                onChange={(event) => setUnitUserKeyword(event.target.value)}
                placeholder="按姓名搜索"
                style={{ width: 220 }}
              />
              <Button onClick={() => void loadUnitUsers({ userName: unitUserKeyword })}>
                查询
              </Button>
              {isSA && selected.unitCode ? (
                <>
                  <SetUnitUser
                    topUnit={topUnit}
                    unit={selected}
                    disabledUserCodes={disabledUserCodes}
                    onOk={() => void loadUnitUsers({ userName: unitUserKeyword })}
                  />
                  <QueryUser
                    topUnit={topUnit}
                    unitCode={String(selected.unitCode ?? '')}
                    unitName={String(selected.unitName ?? '')}
                  />
                </>
              ) : null}
            </Space>

            <Table
              useOrder={false}
              loading={unitUserLoading}
              data={unitUserList}
              pagination={false}
              columns={unitUserColumns}
            >
              <UnitUserOperation
                key="operation"
                topUnit={topUnit}
                unit={selected}
                disabledUserCodes={disabledUserCodes}
                isSA={isSA}
                onReload={() => loadUnitUsers({ userName: unitUserKeyword })}
                onRemove={removeUnitUser}
              />
            </Table>
          </div>
        ) : null}

        {active === '3' ? (
          <div>
            <Space style={{ marginBottom: 12 }}>
              <Input
                allowClear
                value={userWaitKeyword}
                onChange={(event) => setUserWaitKeyword(event.target.value)}
                placeholder="按姓名搜索"
                style={{ width: 220 }}
              />
              <Button onClick={() => void loadUserWait({ userName: userWaitKeyword })}>查询</Button>
            </Space>

            <Table
              useOrder={false}
              loading={userWaitLoading}
              data={userWaitList}
              pagination={false}
              columns={userWaitColumns}
            >
              <UserWaitOperation key="operation" onRevoke={revokeInvite} />
            </Table>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function UnitUserOperation({
  row,
  topUnit,
  unit,
  disabledUserCodes,
  isSA,
  onReload,
  onRemove,
}: {
  row?: UnitUserRow;
  topUnit: string;
  unit: UnitRow;
  disabledUserCodes: string[];
  isSA: boolean;
  onReload: () => Promise<void>;
  onRemove: (userUnitId: string) => Promise<void>;
}) {
  if (!row) return null;

  return (
    <>
      <SetUnitUser
        topUnit={topUnit}
        unit={unit}
        row={row}
        disabledUserCodes={disabledUserCodes}
        onOk={() => void onReload()}
      />
      {isSA && row.userUnitId ? (
        <Popconfirm
          title={`删除用户（${String(row.userName ?? '')}）？`}
          onConfirm={() => void onRemove(String(row.userUnitId))}
        >
          <DeleteOutlined className="red" />
        </Popconfirm>
      ) : null}
    </>
  );
}

function UserWaitOperation({
  row,
  onRevoke,
}: {
  row?: UserWaitRow;
  onRevoke: (userCode: string) => Promise<void>;
}) {
  if (!row) return null;

  return row.applyState === 'R' ? (
    <Tooltip title="已拒绝" placement="left">
      <FrownOutlined className="red" style={{ cursor: 'default' }} />
    </Tooltip>
  ) : (
    <Popconfirm
      title={`撤销邀请（${String(row.userName ?? '')}）？`}
      onConfirm={() => void onRevoke(String(row.userCode ?? ''))}
    >
      <Tooltip title="撤销" placement="left">
        <UndoOutlined className="orange" />
      </Tooltip>
    </Popconfirm>
  );
}

function TreeNode({
  node,
  selectedCode,
  onSelect,
  onRemove,
  onReload,
  isSA,
  topUnit,
}: TreeNodeProps) {
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const isSelected = selectedCode === String(node.unitCode ?? '');

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '6px 8px',
          borderRadius: 4,
          background: isSelected ? '#e6f4ff' : undefined,
        }}
      >
        <span style={{ cursor: 'pointer' }} onClick={() => onSelect(String(node.unitCode ?? ''))}>
          {String(node.unitName ?? node.unitCode ?? '')}
        </span>
        {isSA ? (
          <span>
            <SetUnit topUnit={topUnit} row={node} onOk={onReload} />
            {!hasChildren ? (
              <Popconfirm
                title={`删除机构（${String(node.unitName ?? '')}）？`}
                onConfirm={() => onRemove(String(node.unitCode ?? ''))}
              >
                <DeleteOutlined className="red" style={{ marginLeft: 8 }} />
              </Popconfirm>
            ) : null}
          </span>
        ) : null}
      </div>
      {hasChildren ? (
        <div style={{ marginLeft: 12 }}>
          {(node.children as any[]).map((child) => (
            <TreeNode
              key={String(child.unitCode)}
              node={child}
              selectedCode={selectedCode}
              onSelect={onSelect}
              onRemove={onRemove}
              onReload={onReload}
              isSA={isSA}
              topUnit={topUnit}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
