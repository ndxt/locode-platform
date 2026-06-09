import { App, Button, Descriptions, Empty, Form, Input, Modal, Popconfirm, Spin, Switch, Table, Tag, Tooltip, Tree } from 'antd';
import type { TableColumnsType, TreeProps } from 'antd';
import { Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { AdminSplitPane } from './AdminSplitPane';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import { buildTree, findTreeNode, moveTreeNode, searchTree } from '../admin-tree-utils';
import type {
  AdminDeptUnitFormValues,
  AdminDeptUnitRow,
  AdminDeptUnitUserFormValues,
  AdminDeptUnitUserRow,
  AdminDeptUnitViewProps,
  AdminHostAction,
} from '../types';
import '../styles/admin-split-pane.css';
import '../styles/admin-dept-view.css';

const EMPTY_UNIT_FORM: AdminDeptUnitFormValues = {
  parentUnit: '',
  depNo: '',
  unitName: '',
  unitShortName: '',
  englishName: '',
  unitOrder: undefined,
  unitType: '',
  unitTag: '',
  unitStatus: true,
  unitDesc: '',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = payload[key];
    if (Array.isArray(rows)) return rows.filter(isRecord);
  }
  return [];
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function pickFirstString(record: Record<string, unknown> | undefined, keys: string[]): string {
  for (const key of keys) {
    const value = pickString(record, key).trim();
    if (value) return value;
  }
  return '';
}

function resolveUnitCode(record: Record<string, unknown> | undefined): string {
  return pickFirstString(record, ['unitCode', 'unitId', 'code', 'id', 'value']);
}

function resolveUserCode(record: Record<string, unknown> | undefined): string {
  return pickFirstString(record, ['userCode', 'userId', 'code', 'id', 'value']);
}

function pickNumber(
  record: Record<string, unknown> | undefined,
  key: string,
  fallback = 0,
): number {
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeUnitStatus(value: unknown): boolean {
  return value !== 'F' && value !== false;
}

function formatUnitStatus(value?: string): { text: string; color: string } {
  if (value === 'T') return { text: '启用', color: 'green' };
  if (value === 'F') return { text: '停用', color: 'red' };
  return { text: value || '未知', color: 'default' };
}

function normalizeUnitRow(value: unknown): AdminDeptUnitRow | undefined {
  if (!isRecord(value)) return undefined;
  const unitCode = resolveUnitCode(value);
  const unitName = pickString(value, 'unitName').trim();
  if (!unitCode) return undefined;
  const children = Array.isArray(value.children)
    ? value.children
        .map((child) => normalizeUnitRow(child))
        .filter((child): child is AdminDeptUnitRow => Boolean(child))
    : Array.isArray(value.subUnits)
      ? value.subUnits
          .map((child) => normalizeUnitRow(child))
          .filter((child): child is AdminDeptUnitRow => Boolean(child))
      : undefined;
  return {
    id: unitCode || unitName,
    key: unitCode || unitName,
    unitCode,
    unitName,
    parentUnit: pickString(value, 'parentUnit'),
    depNo: pickString(value, 'depNo'),
    unitShortName: pickString(value, 'unitShortName'),
    englishName: pickString(value, 'englishName'),
    unitOrder: pickNumber(value, 'unitOrder', 0) || undefined,
    unitType: pickString(value, 'unitType'),
    unitTag: pickString(value, 'unitTag'),
    unitStatus: pickString(value, 'unitStatus'),
    unitDesc: pickString(value, 'unitDesc'),
    raw: { ...value },
    ...(children && children.length ? { children } : {}),
  };
}

function normalizeUnitTree(value: unknown): AdminDeptUnitRow[] {
  const rows = extractRows(value)
    .map((row) => normalizeUnitRow(row))
    .filter((row): row is AdminDeptUnitRow => Boolean(row));
  const hasTreeChildren = rows.some((row) =>
    Array.isArray(row.children) && row.children.length > 0,
  );
  const tree = hasTreeChildren
    ? rows
    : (buildTree(rows, { key: 'unitCode', parentKey: 'parentUnit' }) as AdminDeptUnitRow[]);
  const sortNodes = (nodes: AdminDeptUnitRow[]): AdminDeptUnitRow[] =>
    nodes
      .map((node) => ({
        ...node,
        ...(Array.isArray(node.children) && node.children.length
          ? { children: sortNodes(node.children) }
          : {}),
      }))
      .sort((left, right) => {
        const leftOrder = Number(left.unitOrder ?? 0);
        const rightOrder = Number(right.unitOrder ?? 0);
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        return String(left.unitName ?? '').localeCompare(String(right.unitName ?? ''), 'zh-Hans-CN');
      });
  return sortNodes(tree);
}

function normalizeUnitDetail(value: unknown, fallback?: AdminDeptUnitRow | null): AdminDeptUnitRow | null {
  const row = normalizeUnitRow(unwrapPayload(value));
  if (!row) return fallback ?? null;
  return {
    ...(fallback ?? {}),
    ...row,
    raw: row.raw ?? fallback?.raw,
  };
}

function normalizeUnitUsers(value: unknown): AdminDeptUnitUserRow[] {
  return extractRows(value)
    .map((row): AdminDeptUnitUserRow | undefined => {
      const userUnitId = pickString(row, 'userUnitId').trim();
      const userCode = resolveUserCode(row);
      const userName = pickString(row, 'userName').trim();
      if (!userUnitId && !userCode && !userName) return undefined;
      if (!userCode) return undefined;
      return {
        id: userUnitId || userCode || userName,
        key: userUnitId || userCode || userName,
        userUnitId: userUnitId || undefined,
        userCode,
        userName,
        loginName: pickString(row, 'loginName'),
        userStationText: pickString(row, 'userStationText'),
        userRankText: pickString(row, 'userRankText'),
        userPostText: pickString(row, 'userPostText'),
        relTypeText: pickString(row, 'relTypeText'),
        userOrder: pickNumber(row, 'userOrder', 0) || undefined,
        rankMemo: pickString(row, 'rankMemo'),
        raw: { ...row },
      };
    })
    .filter((row): row is AdminDeptUnitUserRow => Boolean(row));
}

function buildUnitFormValues(unit?: AdminDeptUnitRow | null): AdminDeptUnitFormValues {
  return {
    parentUnit: unit?.parentUnit ?? '',
    depNo: unit?.depNo ?? '',
    unitName: unit?.unitName ?? '',
    unitShortName: unit?.unitShortName ?? '',
    englishName: unit?.englishName ?? '',
    unitOrder: unit?.unitOrder,
    unitType: unit?.unitType ?? '',
    unitTag: unit?.unitTag ?? '',
    unitStatus: normalizeUnitStatus(unit?.unitStatus),
    unitDesc: unit?.unitDesc ?? '',
  };
}

function buildUnitPayload(
  topUnit: string,
  values: AdminDeptUnitFormValues,
  base?: AdminDeptUnitRow | null,
): Record<string, unknown> {
  const unitStatus = values.unitStatus === false ? 'F' : 'T';
  return {
    ...(base?.raw ?? {}),
    ...(base ? { unitCode: base.unitCode } : {}),
    topUnit,
    parentUnit: values.parentUnit || topUnit,
    depNo: values.depNo || '',
    unitName: values.unitName.trim(),
    unitShortName: values.unitShortName || '',
    englishName: values.englishName || '',
    unitOrder: values.unitOrder,
    unitType: values.unitType || '',
    unitTag: values.unitTag || '',
    unitStatus,
    unitDesc: values.unitDesc || '',
  };
}

function buildUnitUserPayload(
  topUnit: string,
  selectedUnitCode: string,
  values: AdminDeptUnitUserFormValues,
  row?: AdminDeptUnitUserRow | null,
): Record<string, unknown> {
  return {
    ...(row?.raw ?? {}),
    ...(row?.userUnitId ? { userUnitId: row.userUnitId } : {}),
    topUnit,
    unitCode: selectedUnitCode,
    userCode: values.userCode,
    userStation: values.userStation || '',
    userRank: values.userRank || '',
    postRank: values.postRank || '',
    relType: values.relType || '',
    userOrder: values.userOrder,
    rankMemo: values.rankMemo || '',
  };
}

function collectUnitOrdering(nodes: AdminDeptUnitRow[], parentUnit = ''): Array<{
  unitCode: string;
  parentUnit: string;
  unitOrder: number;
  row: AdminDeptUnitRow;
}> {
  const result: Array<{
    unitCode: string;
    parentUnit: string;
    unitOrder: number;
    row: AdminDeptUnitRow;
  }> = [];
  nodes.forEach((node, index) => {
    if (!node.unitCode) {
      return;
    }
    result.push({
      unitCode: node.unitCode,
      parentUnit,
      unitOrder: index + 1,
      row: node,
    });
    if (Array.isArray(node.children) && node.children.length > 0) {
      result.push(...collectUnitOrdering(node.children, node.unitCode));
    }
  });
  return result;
}

function sortUnitTree(nodes: AdminDeptUnitRow[]): AdminDeptUnitRow[] {
  return [...nodes]
    .sort((left, right) => {
      const leftOrder = Number(left.unitOrder ?? 0);
      const rightOrder = Number(right.unitOrder ?? 0);
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return String(left.unitName ?? '').localeCompare(String(right.unitName ?? ''), 'zh-Hans-CN');
    })
    .map((node) => ({
      ...node,
      ...(Array.isArray(node.children) && node.children.length
        ? { children: sortUnitTree(node.children) }
        : {}),
    }));
}

function findUnitByCode(nodes: AdminDeptUnitRow[], unitCode: string): AdminDeptUnitRow | undefined {
  const found = findTreeNode(nodes, unitCode);
  return found?.node as AdminDeptUnitRow | undefined;
}

function findFirstUnitCode(nodes: AdminDeptUnitRow[]): string {
  for (const node of nodes) {
    if (node.unitCode) {
      return node.unitCode;
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childUnitCode = findFirstUnitCode(node.children);
      if (childUnitCode) {
        return childUnitCode;
      }
    }
  }
  return '';
}

function UnitTreeTitle({
  node,
  selected,
  hasChildren,
  onAddChild,
  onEdit,
  onRemove,
}: {
  node: AdminDeptUnitRow;
  selected: boolean;
  hasChildren: boolean;
  onAddChild: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const status = formatUnitStatus(node.unitStatus);
  return (
    <div className={`admin-dept-tree__title${selected ? ' admin-dept-tree__title--selected' : ''}`}>
      <div className="admin-dept-tree__title-main">
        <span className="admin-dept-tree__name" title={node.unitName || node.unitCode || '-'}>
          {node.unitName || node.unitCode || '-'}
        </span>
      </div>
      <span className="admin-dept-tree__code" title={node.unitCode || '-'}>
        {node.unitCode || '-'}
      </span>
      <span className="admin-dept-tree__status">
        <Tag color={status.color}>{status.text}</Tag>
      </span>
      <div className="admin-table__actions admin-dept-tree__actions" onClick={(event) => event.stopPropagation()}>
        <Tooltip title="新建子机构">
          <Button size="small" className="admin-icon-button" icon={<Plus size={14} />} onClick={onAddChild} />
        </Tooltip>
        <Tooltip title="修改机构">
          <Button size="small" className="admin-icon-button" icon={<Pencil size={14} />} onClick={onEdit} />
        </Tooltip>
        <Tooltip title={hasChildren ? '请先删除子机构' : '删除机构'}>
          <span>
            <Popconfirm
              title={`删除机构（${node.unitName || node.unitCode || '未命名机构'}）？`}
              disabled={hasChildren}
              onConfirm={onRemove}
            >
              <Button
                size="small"
                danger
                className="admin-icon-button admin-icon-button--danger"
                icon={<Trash2 size={14} />}
                disabled={hasChildren}
              />
            </Popconfirm>
          </span>
        </Tooltip>
      </div>
    </div>
  );
}

export function AdminDeptUnitView({ pageModule, pluginContext }: AdminDeptUnitViewProps) {
  const { message } = App.useApp();
  const [treeData, setTreeData] = useState<AdminDeptUnitRow[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeKeyword, setTreeKeyword] = useState('');
  const [selectedUnitCode, setSelectedUnitCode] = useState('');
  const [selectedUnit, setSelectedUnit] = useState<AdminDeptUnitRow | null>(null);
  const [unitUsers, setUnitUsers] = useState<AdminDeptUnitUserRow[]>([]);
  const [unitLoading, setUnitLoading] = useState(false);
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnitCode, setEditingUnitCode] = useState('');
  const [unitSaving, setUnitSaving] = useState(false);
  const [unitUserModalOpen, setUnitUserModalOpen] = useState(false);
  const [editingUnitUser, setEditingUnitUser] = useState<AdminDeptUnitUserRow | null>(null);
  const [unitUserSaving, setUnitUserSaving] = useState(false);
  const [unitForm] = Form.useForm<AdminDeptUnitFormValues>();
  const [unitUserForm] = Form.useForm<AdminDeptUnitUserFormValues>();
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const treeLoadInFlightKeyRef = useRef('');
  const treeLoadedKeyRef = useRef('');
  const unitUsersLoadInFlightKeyRef = useRef('');
  const unitUsersLoadedKeyRef = useRef('');
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const selectedUnitView = useMemo(
    () => selectedUnit ?? findUnitByCode(treeData, selectedUnitCode) ?? null,
    [selectedUnit, selectedUnitCode, treeData],
  );

  const currentTopUnit = useMemo(
    () => pickString(selectedUnitView?.raw, 'topUnit') || pickString(treeData[0]?.raw, 'topUnit') || '',
    [selectedUnitView, treeData],
  );

  const filteredTree = useMemo(
    () =>
      searchTree(treeData, treeKeyword, {
        keys: ['unitName', 'unitCode', 'depNo', 'unitShortName'],
      }) as AdminDeptUnitRow[],
    [treeData, treeKeyword],
  );

  const unitStatus = useMemo(
    () => formatUnitStatus(selectedUnitView?.unitStatus),
    [selectedUnitView?.unitStatus],
  );

  const loadUnitUsers = useCallback(
    async (unitCode: string) => {
      if (!unitCode) {
        setUnitUsers([]);
        return;
      }
      const requestKey = `${unitCode}`;
      if (
        unitUsersLoadInFlightKeyRef.current === requestKey ||
        unitUsersLoadedKeyRef.current === requestKey
      ) {
        return;
      }
      unitUsersLoadInFlightKeyRef.current = requestKey;
      setUnitLoading(true);
      try {
        const result = await invoke('list', {
          scope: 'unitUsers',
          unitCode,
        });
        if (!result.ok) {
          setUnitUsers([]);
          message.warning(result.reason ?? '机构用户读取失败。');
          return;
        }
        setUnitUsers(normalizeUnitUsers(result.data));
        unitUsersLoadedKeyRef.current = requestKey;
      } finally {
        if (unitUsersLoadInFlightKeyRef.current === requestKey) {
          unitUsersLoadInFlightKeyRef.current = '';
        }
        setUnitLoading(false);
      }
    },
    [invoke, message],
  );

  const loadTree = useCallback(
    async (preferredUnitCode?: string) => {
      const requestKey = JSON.stringify({
        viewId: pageModuleRef.current.viewId,
        keyword: treeKeyword,
      });
      if (
        treeLoadInFlightKeyRef.current === requestKey ||
        treeLoadedKeyRef.current === requestKey
      ) {
        return;
      }
      treeLoadInFlightKeyRef.current = requestKey;
      setTreeLoading(true);
      try {
        const result = await invoke('list', {
          page: { pageNo: 1, pageSize: -1 },
        });
        if (!result.ok) {
          message.warning(result.reason ?? '部门机构读取失败。');
          setTreeData([]);
          setSelectedUnitCode('');
          setSelectedUnit(null);
          setUnitUsers([]);
          return;
        }
        const normalizedTree = sortUnitTree(normalizeUnitTree(result.data));
        setTreeData(normalizedTree);
        treeLoadedKeyRef.current = requestKey;
        const preferredSelectedCode =
          preferredUnitCode && findUnitByCode(normalizedTree, preferredUnitCode)?.unitCode
            ? preferredUnitCode
            : '';
        const currentSelectedCode =
          selectedUnitCode && findUnitByCode(normalizedTree, selectedUnitCode)?.unitCode
            ? selectedUnitCode
            : '';
        const nextSelectedCode =
          preferredSelectedCode ||
          currentSelectedCode ||
          findFirstUnitCode(normalizedTree);
        if (nextSelectedCode) {
          void selectUnit(nextSelectedCode, normalizedTree);
        } else {
          setSelectedUnitCode('');
          setSelectedUnit(null);
          setUnitUsers([]);
        }
      } finally {
        if (treeLoadInFlightKeyRef.current === requestKey) {
          treeLoadInFlightKeyRef.current = '';
        }
        setTreeLoading(false);
      }
    },
    [invoke, message, selectedUnitCode, selectedUnitView?.raw?.topUnit, treeKeyword],
  );

  const loadUnitDetail = useCallback(
    async (unitCode: string, fallback?: AdminDeptUnitRow | undefined) => {
      if (!unitCode) {
        setSelectedUnit(null);
        return;
      }
      const result = await invoke('detail', {
        unitCode,
      });
      if (!result.ok) {
        message.warning(result.reason ?? '机构详情读取失败。');
        setSelectedUnit(fallback ?? findUnitByCode(treeData, unitCode) ?? null);
        return;
      }
      setSelectedUnit(normalizeUnitDetail(result.data, fallback ?? selectedUnitView));
    },
    [invoke, message, selectedUnitView, treeData],
  );

  const selectUnit = useCallback(
    async (unitCode: string, sourceTree = treeData) => {
      if (!unitCode) {
        setSelectedUnitCode('');
        setSelectedUnit(null);
        setUnitUsers([]);
        return;
      }
      const nextRow = findUnitByCode(sourceTree, unitCode) ?? null;
      setSelectedUnitCode(unitCode);
      setSelectedUnit(nextRow);
      await Promise.all([loadUnitDetail(unitCode, nextRow ?? undefined), loadUnitUsers(unitCode)]);
    },
    [loadUnitDetail, loadUnitUsers, treeData],
  );

  const openCreateUnit = useCallback(
    (parentUnit?: AdminDeptUnitRow) => {
      setEditingUnitCode('');
      unitForm.resetFields();
      unitForm.setFieldsValue({
        ...EMPTY_UNIT_FORM,
        parentUnit: parentUnit?.unitCode ?? selectedUnitCode ?? '',
        unitStatus: true,
      });
      setUnitModalOpen(true);
    },
    [selectedUnitCode, unitForm],
  );

  const openEditUnit = useCallback(
    (row: AdminDeptUnitRow) => {
      setEditingUnitCode(row.unitCode);
      unitForm.resetFields();
      unitForm.setFieldsValue(buildUnitFormValues(row));
      setUnitModalOpen(true);
    },
    [unitForm],
  );

  const closeUnitModal = useCallback(() => {
    setUnitModalOpen(false);
    setEditingUnitCode('');
    unitForm.resetFields();
  }, [unitForm]);

  const submitUnit = useCallback(async () => {
    setUnitSaving(true);
    try {
      const values = await unitForm.validateFields();
      const payload = buildUnitPayload(currentTopUnit, values, {
        ...(editingUnitCode
          ? {
              ...(selectedUnit ?? {}),
              unitCode: editingUnitCode,
            }
          : {}),
      } as AdminDeptUnitRow | null);
      const result = await invoke(editingUnitCode ? 'update' : 'create', {
        record: payload,
      });
      if (!result.ok) {
        message.warning(result.reason ?? '机构保存失败。');
        return;
      }
      message.success(result.reason ?? '机构保存成功。');
      closeUnitModal();
      await loadTree(editingUnitCode || selectedUnitCode);
    } finally {
      setUnitSaving(false);
    }
  }, [
    closeUnitModal,
    editingUnitCode,
    invoke,
    loadTree,
    message,
    selectedUnit,
    selectedUnitCode,
    currentTopUnit,
    unitForm,
  ]);

  const removeUnit = useCallback(
    async (row: AdminDeptUnitRow) => {
      if (!row.unitCode) return;
      const result = await invoke('delete', {
        record: { unitCode: row.unitCode },
      });
      if (!result.ok) {
        message.warning(result.reason ?? '机构删除失败。');
        return;
      }
      message.success(result.reason ?? '机构删除成功。');
      await loadTree(selectedUnitCode === row.unitCode ? '' : selectedUnitCode);
    },
    [invoke, loadTree, message, selectedUnitCode, selectedUnitView?.raw?.topUnit],
  );

  const openCreateUnitUser = useCallback(() => {
    setEditingUnitUser(null);
    unitUserForm.resetFields();
    unitUserForm.setFieldsValue({
      userCode: '',
      userStation: '',
      userRank: '',
      postRank: '',
      relType: '',
      userOrder: undefined,
      rankMemo: '',
    });
    setUnitUserModalOpen(true);
  }, [unitUserForm]);

  const openEditUnitUser = useCallback(
    (row: AdminDeptUnitUserRow) => {
      setEditingUnitUser(row);
      unitUserForm.resetFields();
      unitUserForm.setFieldsValue({
        userCode: row.userCode,
        userStation: row.raw ? pickString(row.raw, 'userStation') : '',
        userRank: row.raw ? pickString(row.raw, 'userRank') : '',
        postRank: row.raw ? pickString(row.raw, 'postRank') : '',
        relType: row.raw ? pickString(row.raw, 'relType') : '',
        userOrder: row.userOrder,
        rankMemo: row.rankMemo,
      });
      setUnitUserModalOpen(true);
    },
    [unitUserForm],
  );

  const closeUnitUserModal = useCallback(() => {
    setUnitUserModalOpen(false);
    setEditingUnitUser(null);
    unitUserForm.resetFields();
  }, [unitUserForm]);

  const submitUnitUser = useCallback(async () => {
    if (!selectedUnitCode) {
      message.warning('请先选择机构。');
      return;
    }
    setUnitUserSaving(true);
    try {
      const values = await unitUserForm.validateFields();
      const payload = buildUnitUserPayload(
        '',
        selectedUnitCode,
        values,
        editingUnitUser,
      );
      const result = await invoke(editingUnitUser ? 'update' : 'create', {
        scope: 'unitUsers',
        record: payload,
      });
      if (!result.ok) {
        message.warning(result.reason ?? '机构用户保存失败。');
        return;
      }
      message.success(result.reason ?? '机构用户保存成功。');
      closeUnitUserModal();
      await loadUnitUsers(selectedUnitCode);
    } finally {
      setUnitUserSaving(false);
    }
  }, [
    closeUnitUserModal,
    editingUnitUser,
    invoke,
    loadUnitUsers,
    message,
    selectedUnitCode,
    selectedUnitView?.raw?.topUnit,
    unitUserForm,
  ]);

  const removeUnitUser = useCallback(
    async (row: AdminDeptUnitUserRow) => {
      if (!row.userUnitId) return;
      const result = await invoke('delete', {
        scope: 'unitUsers',
        record: { userUnitId: row.userUnitId },
      });
      if (!result.ok) {
        message.warning(result.reason ?? '机构用户删除失败。');
        return;
      }
      message.success(result.reason ?? '机构用户删除成功。');
      await loadUnitUsers(selectedUnitCode);
    },
    [invoke, loadUnitUsers, message, selectedUnitCode],
  );

  type UnitTreeDropInfo = Parameters<NonNullable<TreeProps['onDrop']>>[0];

  const handleDrop = useCallback(
    async (info: UnitTreeDropInfo) => {
      if (treeKeyword.trim()) {
        return;
      }
      const dragKey = String((info.dragNode as { key?: string | number }).key ?? '');
      const dropKey = String((info.node as { key?: string | number }).key ?? '');
      if (!dragKey || !dropKey || dragKey === dropKey) {
        return;
      }
      const dropNode = findTreeNode(treeData, dropKey);
      if (!dropNode) {
        return;
      }
      const dropPos = String((info.node as { pos?: string }).pos ?? '').split('-');
      const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1] ?? 0);
      const position = info.dropToGap ? (dropPosition < 0 ? 'before' : 'after') : 'inside';
      const nextTree = moveTreeNode(treeData, dragKey, dropKey, position);
      if (nextTree === treeData) {
        return;
      }
      setTreeData(nextTree);
      const previousOrder = new Map(collectUnitOrdering(treeData).map((item) => [item.unitCode, item]));
      const nextOrder = collectUnitOrdering(nextTree);
      const changedRows = nextOrder.filter((item) => {
        const previous = previousOrder.get(item.unitCode);
        return (
          !previous ||
          previous.parentUnit !== item.parentUnit ||
          Number(previous.unitOrder) !== Number(item.unitOrder)
        );
      });
      if (changedRows.length === 0) {
        return;
      }
      try {
        await Promise.all(
          changedRows.map((item) =>
            invoke('update', {
              record: buildUnitPayload(
                currentTopUnit,
                {
                  ...buildUnitFormValues(item.row),
                  parentUnit: item.parentUnit,
                  unitOrder: item.unitOrder,
                },
                item.row,
              ),
            }),
          ),
        );
        message.success('排序已保存。');
      } catch {
        message.warning('排序保存失败，已保留本地顺序。');
        void loadTree(selectedUnitCode);
      }
    },
    [currentTopUnit, invoke, loadTree, message, selectedUnitCode, treeData, treeKeyword],
  );

  const loadTreeAndSelect = useCallback(async () => {
    await loadTree(selectedUnitCode);
  }, [loadTree, selectedUnitCode]);

  useEffect(() => {
    void loadTreeAndSelect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageModule.hostNamespace, pageModule.viewId]);

  const unitUserColumns = useMemo<TableColumnsType<AdminDeptUnitUserRow>>(
    () => [
      {
        title: '姓名',
        dataIndex: 'userName',
        key: 'userName',
        width: 160,
        ellipsis: true,
        render: (value: string | undefined, row) => (
          <span className="admin-list-code-cell">
            <span className="admin-list-code-text">{value || row.userCode || '-'}</span>
          </span>
        ),
      },
      {
        title: '登录名',
        dataIndex: 'loginName',
        key: 'loginName',
        width: 140,
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '岗位',
        dataIndex: 'userStationText',
        key: 'userStationText',
        width: 120,
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '职务',
        dataIndex: 'userRankText',
        key: 'userRankText',
        width: 120,
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '职级',
        dataIndex: 'userPostText',
        key: 'userPostText',
        width: 120,
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '关系',
        dataIndex: 'relTypeText',
        key: 'relTypeText',
        width: 100,
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: '排序',
        dataIndex: 'userOrder',
        key: 'userOrder',
        width: 80,
        align: 'center',
        render: (value: number | undefined) => value ?? '-',
      },
      {
        title: '操作',
        key: 'operation',
        width: 96,
        className: 'admin-table__actions-cell',
        render: (_, row) => (
          <span className="admin-table__actions">
            <Tooltip title="修改机构用户">
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Pencil size={14} />}
                onClick={() => openEditUnitUser(row)}
              />
            </Tooltip>
            <Tooltip title="删除机构用户">
              <Popconfirm
                title={`删除用户（${row.userName || row.userCode || ''}）的机构关系？`}
                onConfirm={() => void removeUnitUser(row)}
              >
                <Button
                  size="small"
                  danger
                  className="admin-icon-button admin-icon-button--danger"
                  icon={<Trash2 size={14} />}
                />
              </Popconfirm>
            </Tooltip>
          </span>
        ),
      },
    ],
    [openEditUnitUser, removeUnitUser],
  );

  const unitTreeHeaderColumns = useMemo<TableColumnsType<AdminDeptUnitRow>>(
    () => [
      {
        title: '机构名称',
        key: 'unitName',
      },
      {
        title: '编码',
        key: 'unitCode',
        width: 112,
      },
      {
        title: '状态',
        key: 'unitStatus',
        width: 72,
      },
      {
        title: '操作',
        key: 'actions',
        width: 116,
      },
    ],
    [],
  );

  return (
    <section className="admin-page admin-management-page admin-dept-unit-page">
      <AdminSplitPane defaultLeftWidth={360} className="admin-dept-unit-page__split">
        <div className="admin-catalog-list admin-dept-unit-page__tree">
          <div className="admin-section-title">
            <span>部门机构</span>
            <div className="admin-menu-tools">
              <Tooltip title="新建机构">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  onClick={() => openCreateUnit(selectedUnitView ?? undefined)}
                  disabled={treeLoading}
                />
              </Tooltip>
              <Tooltip title="刷新机构树">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  onClick={() => void loadTree(selectedUnitCode)}
                  disabled={treeLoading}
                />
              </Tooltip>
            </div>
          </div>
          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder="请输入机构名称或编码"
              value={treeKeyword}
              onChange={(event) => setTreeKeyword(event.target.value)}
              onPressEnter={() => void loadTree(selectedUnitCode)}
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={() => void loadTree(selectedUnitCode)}
                disabled={treeLoading}
              >
                搜索
              </Button>
              <Button
                size="small"
                icon={<RefreshCw size={14} />}
                onClick={() => {
                  setTreeKeyword('');
                  void loadTree(selectedUnitCode);
                }}
                disabled={treeLoading}
              >
                重置
              </Button>
            </div>
          </div>
          <Table<AdminDeptUnitRow>
            className="admin-table--compact"
            size="small"
            rowKey="unitCode"
            columns={unitTreeHeaderColumns}
            dataSource={[]}
            pagination={false}
            tableLayout="fixed"
          />
          {treeLoading ? (
            <div className="admin-dept-tree__loading">
              <Spin />
            </div>
          ) : filteredTree.length ? (
            <Tree
              blockNode
              defaultExpandAll
              draggable={!treeKeyword.trim()}
              treeData={(filteredTree as TreeProps['treeData']) ?? []}
              selectedKeys={selectedUnitCode ? [selectedUnitCode] : []}
              onDrop={(info) => void handleDrop(info)}
              onSelect={(_, info) =>
                void selectUnit(String(((info.node as unknown as AdminDeptUnitRow).unitCode ?? '')))
              }
              titleRender={(node) => {
                const row = node as unknown as AdminDeptUnitRow;
                const hasChildren = Array.isArray(row.children) && row.children.length > 0;
                return (
                  <UnitTreeTitle
                    node={row}
                    selected={row.unitCode === selectedUnitCode}
                    hasChildren={hasChildren}
                    onAddChild={() => openCreateUnit(row)}
                    onEdit={() => openEditUnit(row)}
                    onRemove={() => void removeUnit(row)}
                  />
                );
              }}
            />
          ) : (
            <Empty className="admin-dept-tree__empty" />
          )}
        </div>

        <section className="admin-detail-panel admin-dept-unit-page__detail">
          <div className="admin-detail-summary">
            {selectedUnitView ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__title">
                  {selectedUnitView.unitName || selectedUnitView.unitCode || '未命名机构'}
                </span>
                <Tag color={unitStatus.color}>{unitStatus.text}</Tag>
                <span className="admin-dept-unit-page__code">{selectedUnitView.unitCode || '-'}</span>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">请选择左侧机构。</span>
            )}
            <div className="admin-detail-summary__tools">
              <Tooltip title="新建子机构">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  disabled={!selectedUnitView}
                  onClick={() => openCreateUnit(selectedUnitView ?? undefined)}
                />
              </Tooltip>
              <Tooltip title="修改机构">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Pencil size={14} />}
                  disabled={!selectedUnitView}
                  onClick={() => selectedUnitView && openEditUnit(selectedUnitView)}
                />
              </Tooltip>
              <Tooltip title="刷新详情">
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<RefreshCw size={14} />}
                  disabled={!selectedUnitView}
                  onClick={() => void selectUnit(selectedUnitCode)}
                />
              </Tooltip>
            </div>
          </div>

          <div className="admin-detail-content admin-dept-unit-page__content">
            {selectedUnitView ? (
              <>
                <Descriptions
                  className="admin-dept-unit-page__descriptions"
                  size="small"
                  column={2}
                  items={[
                    { key: 'unitCode', label: '机构代码', children: selectedUnitView.unitCode || '-' },
                    { key: 'depNo', label: '编码', children: selectedUnitView.depNo || '-' },
                    {
                      key: 'parentUnit',
                      label: '父机构',
                      children: selectedUnitView.parentUnit || '-',
                    },
                    { key: 'unitName', label: '名称', children: selectedUnitView.unitName || '-' },
                    {
                      key: 'unitShortName',
                      label: '简称',
                      children: selectedUnitView.unitShortName || '-',
                    },
                    {
                      key: 'englishName',
                      label: '英文名',
                      children: selectedUnitView.englishName || '-',
                    },
                    {
                      key: 'unitOrder',
                      label: '排序',
                      children: selectedUnitView.unitOrder ?? '-',
                    },
                    {
                      key: 'unitType',
                      label: '类别',
                      children: selectedUnitView.unitType || '-',
                    },
                    { key: 'unitTag', label: '标签', children: selectedUnitView.unitTag || '-' },
                    {
                      key: 'unitDesc',
                      label: '描述',
                      children: selectedUnitView.unitDesc || '-',
                    },
                  ]}
                />

                <div className="admin-section-title admin-dept-unit-page__sub-title">
                  <span>机构用户</span>
                  <div className="admin-menu-tools">
                    <Tooltip title="新增机构用户">
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Plus size={14} />}
                        onClick={openCreateUnitUser}
                      />
                    </Tooltip>
                    <Tooltip title="刷新机构用户">
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<RefreshCw size={14} />}
                        onClick={() => void loadUnitUsers(selectedUnitCode)}
                      />
                    </Tooltip>
                  </div>
                </div>

                <Table<AdminDeptUnitUserRow>
                  className="admin-table--compact"
                  size="small"
                  rowKey="key"
                  columns={unitUserColumns}
                  dataSource={unitUsers}
                  loading={unitLoading}
                  pagination={false}
                  tableLayout="fixed"
                  scroll={{ y: '100%' }}
                  locale={{
                    emptyText: unitLoading ? '正在加载...' : '当前机构还没有用户。',
                  }}
                />
              </>
            ) : (
              <Empty className="admin-empty admin-empty--large" />
            )}
          </div>
        </section>
      </AdminSplitPane>

      <Modal
        title={`${editingUnitCode ? '修改' : '新建'}机构`}
        open={unitModalOpen}
        centered
        destroyOnHidden
        mask={{ closable: false }}
        confirmLoading={unitSaving}
        width={720}
        onOk={() => void submitUnit()}
        onCancel={closeUnitModal}
      >
        <Form<AdminDeptUnitFormValues>
          form={unitForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          className="admin-modal-form admin-modal-form--two-column"
        >
          <Form.Item
            name="parentUnit"
            label="父机构"
            rules={[{ required: true, message: '请选择父机构' }]}
          >
            <AdminUnitsBlock pluginContext={pluginContext} pageModule={pageModule} placeholder="请选择父机构" />
          </Form.Item>
          <Form.Item name="depNo" label="编码">
            <Input placeholder="请输入编码" />
          </Form.Item>
          <Form.Item
            name="unitName"
            label="名称"
            rules={[{ required: true, message: '请输入名称' }]}
          >
            <Input placeholder="请输入名称" />
          </Form.Item>
          <Form.Item name="unitShortName" label="简称">
            <Input placeholder="请输入简称" />
          </Form.Item>
          <Form.Item name="englishName" label="英文名">
            <Input placeholder="请输入英文名" />
          </Form.Item>
          <Form.Item name="unitOrder" label="排序">
            <Input type="number" placeholder="请输入排序" />
          </Form.Item>
          <Form.Item name="unitType" label="类别">
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="DT"
              placeholder="请选择类别"
            />
          </Form.Item>
          <Form.Item name="unitTag" label="标签">
            <Input placeholder="请输入标签" />
          </Form.Item>
          <Form.Item name="unitStatus" label="启用" valuePropName="checked">
            <Switch checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
          <Form.Item
            name="unitDesc"
            label="描述"
            className="admin-modal-form__textarea"
            style={{ gridColumn: '1 / -1' }}
          >
            <Input.TextArea rows={3} placeholder="请输入描述" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`${editingUnitUser ? '修改' : '新增'}机构用户`}
        open={unitUserModalOpen}
        centered
        destroyOnHidden
        mask={{ closable: false }}
        confirmLoading={unitUserSaving}
        width={720}
        onOk={() => void submitUnitUser()}
        onCancel={closeUnitUserModal}
      >
        <Form<AdminDeptUnitUserFormValues>
          form={unitUserForm}
          layout="horizontal"
          labelCol={{ span: 5 }}
          className="admin-modal-form admin-modal-form--two-column"
        >
          <Form.Item
            name="userCode"
            label="姓名"
            rules={[{ required: true, message: '请选择用户' }]}
          >
            <AdminUsersBlock
              pageModule={pageModule}
              pluginContext={pluginContext}
              allowClear={false}
              popupMatchSelectWidth={false}
              disabledValues={unitUsers
                .map((item) => item.userCode)
                .filter((item) => item && item !== editingUnitUser?.userCode)}
            />
          </Form.Item>
          <Form.Item name="userStation" label="岗位">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="ST" placeholder="请选择岗位" />
          </Form.Item>
          <Form.Item name="userRank" label="职务">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="RT" placeholder="请选择职务" />
          </Form.Item>
          <Form.Item name="postRank" label="职级">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="PR" placeholder="请选择职级" />
          </Form.Item>
          <Form.Item name="relType" label="关系">
            <AdminDictsBlock pluginContext={pluginContext} catalogCode="relType" placeholder="请选择关系" />
          </Form.Item>
          <Form.Item name="userOrder" label="排序">
            <Input type="number" placeholder="请输入排序" />
          </Form.Item>
          <Form.Item
            name="rankMemo"
            label="描述"
            style={{ gridColumn: '1 / -1' }}
          >
            <Input.TextArea rows={3} placeholder="请输入描述" />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
