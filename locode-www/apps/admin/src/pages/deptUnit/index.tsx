import { DeleteOutlined } from '@ant-design/icons';
import { Descriptions, Input, Popconfirm, Space, Spin, Tabs, Tag, Tree, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { orgApi } from '@/api';
import { DictSelect, Empty, Form, Table, type TableRef } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { buildTree, searchTree } from '@/utils';
import SetUnit from '@/pages/unit/operation/SetUnit';
import SetUnitUser from '@/pages/unit/operation/SetUnitUser';
import { unitUserColumns } from './columns';
import { reloadUnitUserItems } from './form_items';
import './style.less';
import type { UnitRow, UnitTitleProps, UnitUserOperationProps, UnitUserRow } from './types';

function hasSubUnits(list: UnitRow[]): boolean {
  return list.some(
    (item) =>
      (Array.isArray(item.subUnits) && item.subUnits.length > 0) ||
      (Array.isArray(item.children) && item.children.length > 0),
  );
}

function normalizeUnitTree(list: UnitRow[]): UnitRow[] {
  return list
    .filter((item) => item.unitCode)
    .map((item) => {
      const childSource = Array.isArray(item.subUnits)
        ? item.subUnits
        : Array.isArray(item.children)
          ? item.children
          : [];
      const children = normalizeUnitTree(childSource);

      const node = {
        ...item,
        key: String(item.unitCode),
        title: String(item.unitName ?? ''),
      };

      return children.length ? { ...node, children } : node;
    });
}

export default function DeptUnitPage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [active, setActive] = useState('1');
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [treeData, setTreeData] = useState<UnitRow[]>([]);
  const [selected, setSelected] = useState<UnitRow>({});
  const [userParams, setUserParams] = useState<Record<string, unknown>>({ topUnit });
  const [unitUsers, setUnitUsers] = useState<UnitUserRow[]>([]);

  const filteredTree = useMemo(
    () =>
      searchTree(treeData as any[], keyword, {
        keys: ['unitName', 'unitCode'],
      }) as UnitRow[],
    [keyword, treeData],
  );

  const disabledUserCodes = useMemo(
    () => unitUsers.map((item) => String(item.userCode ?? '')).filter(Boolean),
    [unitUsers],
  );

  const unitStatus = useMemo(() => {
    if (selected.unitStatus === 'T') return { text: '生效中', color: 'green' };
    if (selected.unitStatus === 'F') return { text: '已失效', color: 'red' };
    return { text: '未知', color: 'default' };
  }, [selected.unitStatus]);

  const reloadRight = async (nextActive = active): Promise<void> => {
    if (nextActive === '2') {
      await reloadUnitUser();
    }
  };

  const selectUnit = async (unitCode: string): Promise<void> => {
    if (!unitCode || !topUnit) return;
    const response = await orgApi.getUnit({ topUnit, unitCode });
    const payload = response?.data as { code?: number; data?: UnitRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      setSelected(payload.data);
    }
  };

  const reload = async (): Promise<void> => {
    if (!topUnit) return;
    setLoading(true);
    setTreeData([]);
    setSelected({});
    const response = await orgApi.listManagedUnit({ topUnit, pageSize: -1 });
    const payload = response?.data as
      | { code?: number; data?: { objList?: UnitRow[] } | UnitRow[] }
      | undefined;
    const list =
      payload?.code === 0
        ? Array.isArray(payload.data)
          ? payload.data
          : (payload.data?.objList ?? [])
        : [];
    const tree = hasSubUnits(list)
      ? normalizeUnitTree(list)
      : (buildTree(normalizeUnitTree(list) as any[], {
          key: 'unitCode',
          parentKey: 'parentUnit',
        }) as UnitRow[]);
    setTreeData(tree);
    if (tree[0]?.unitCode) {
      await selectUnit(String(tree[0].unitCode));
    }
    setLoading(false);
  };

  const reloadUnitUser = async (): Promise<void> => {
    if (!selected.unitCode) {
      setUnitUsers([]);
      return;
    }
    const rows = await tableRef.current?.reload({
      ...userParams,
      topUnit,
      unitCode: selected.unitCode,
    });
    setUnitUsers((rows ?? []) as UnitUserRow[]);
  };

  const queryUnitUsers = (params: Record<string, unknown>) =>
    orgApi.listUnitUser({
      ...params,
      topUnit: String(params.topUnit ?? topUnit),
      unitCode: String(params.unitCode ?? selected.unitCode ?? ''),
    });

  const removeUnit = async (row: UnitRow): Promise<void> => {
    const response = await orgApi.removeUnit(String(row.unitCode ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const removeUnitUser = async (row: UnitUserRow): Promise<void> => {
    const response = await orgApi.removeUserUnit(String(row.userUnitId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadUnitUser();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    setUserParams((prev) => ({ ...prev, topUnit }));
    void reload();
  }, [topUnit]);

  useEffect(() => {
    void reloadRight();
  }, [active, selected.unitCode]);

  return (
    <div className="dept_unit_page panel_div">
      <div className="left">
        <div className="search">
          <Input
            allowClear
            value={keyword}
            placeholder="请输入名称或代码"
            onChange={(event) => setKeyword(event.target.value)}
          />
          {Object.keys(selected).length ? (
            <SetUnit topUnit={topUnit} parent={selected} onOk={() => void reload()} />
          ) : null}
        </div>
        {loading ? (
          <Spin className="center" />
        ) : filteredTree.length ? (
          <Tree
            blockNode
            defaultExpandAll
            treeData={filteredTree as any[]}
            selectedKeys={[String(selected.unitCode ?? '')]}
            fieldNames={{ key: 'unitCode', title: 'unitName' }}
            titleRender={(node) => (
              <UnitTitle
                node={node as UnitRow}
                topUnit={topUnit}
                onReload={reload}
                onRemove={removeUnit}
              />
            )}
            onSelect={(_, info) => void selectUnit(String((info.node as any).unitCode ?? ''))}
          />
        ) : (
          <Empty className="center" />
        )}
      </div>
      <div className="right">
        <Tabs
          activeKey={active}
          items={[
            { key: '1', label: '机构信息' },
            { key: '2', label: '机构用户' },
          ]}
          onChange={setActive}
        />
        {active === '1' ? (
          Object.keys(selected).length ? (
            <Descriptions
              items={[
                { key: 'unitCode', label: '代码', children: String(selected.unitCode ?? '') },
                { key: 'depNo', label: '编码', children: String(selected.depNo ?? '') },
                { key: 'parentUnit', label: '父机构', children: String(selected.parentUnit ?? '') },
                { key: 'unitName', label: '名称', children: String(selected.unitName ?? '') },
                {
                  key: 'unitShortName',
                  label: '简称',
                  children: String(selected.unitShortName ?? ''),
                },
                {
                  key: 'englishName',
                  label: '英文名',
                  children: String(selected.englishName ?? ''),
                },
                { key: 'unitOrder', label: '排序', children: String(selected.unitOrder ?? '') },
                {
                  key: 'unitType',
                  label: '类别',
                  children: (
                    <DictSelect value={String(selected.unitType ?? '')} readonly catalogCode="DT" />
                  ),
                },
                { key: 'unitTag', label: '标签', children: String(selected.unitTag ?? '') },
                {
                  key: 'unitStatus',
                  label: '状态',
                  children: (
                    <Tag variant="filled" color={unitStatus.color}>
                      {unitStatus.text}
                    </Tag>
                  ),
                },
                { key: 'unitDesc', label: '描述', children: String(selected.unitDesc ?? '') },
              ]}
            />
          ) : (
            <Empty className="center" />
          )
        ) : null}
        {active === '2' ? (
          <>
            <Form
              layout="inline"
              items={reloadUnitUserItems}
              data={userParams}
              style={{ marginBottom: 10 }}
              onChange={setUserParams}
              onFinish={() => void reloadUnitUser()}
            >
              <SetUnitUser
                key="operation"
                topUnit={topUnit}
                unit={selected}
                disabledUserCodes={disabledUserCodes}
                onOk={() => void reloadUnitUser()}
              />
            </Form>
            <Table ref={tableRef} query={queryUnitUsers} columns={unitUserColumns}>
              <UnitUserOperation
                key="operation"
                topUnit={topUnit}
                unit={selected}
                disabledUserCodes={disabledUserCodes}
                onReload={reloadUnitUser}
                onRemove={removeUnitUser}
              />
            </Table>
          </>
        ) : null}
      </div>
    </div>
  );
}

function UnitTitle({ node, topUnit, onReload, onRemove }: UnitTitleProps) {
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;

  return (
    <>
      <span className="text">{String(node.unitName ?? '')}</span>
      <span className="tree_operation" onClick={(event) => event.stopPropagation()}>
        <SetUnit topUnit={topUnit} row={node} onOk={() => void onReload()} />
        {!hasChildren ? (
          <Popconfirm
            title={`删除机构（${String(node.unitName ?? '')}）？`}
            onConfirm={() => void onRemove(node)}
          >
            <DeleteOutlined className="red" />
          </Popconfirm>
        ) : null}
      </span>
    </>
  );
}

function UnitUserOperation({
  row,
  topUnit,
  unit,
  disabledUserCodes,
  onReload,
  onRemove,
}: UnitUserOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      <SetUnitUser
        topUnit={topUnit}
        unit={unit}
        row={row}
        disabledUserCodes={disabledUserCodes}
        onOk={() => void onReload()}
      />
      <Popconfirm
        title={`从机构（${String(unit.unitName ?? '')}）中删除用户（${String(row.userName ?? '')}）？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
