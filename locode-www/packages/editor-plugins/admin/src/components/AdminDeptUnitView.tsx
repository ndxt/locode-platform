import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Switch,
  Table,
  Tag,
  Tooltip,
} from 'antd';
import type { TableColumnsType, TreeProps } from 'antd';
import { Check, Copy, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import {
  buildTree,
  copyAdminText,
  findTreeNode,
  getAdminCopyTooltip,
  getAdminInputEventValue,
  moveTreeNode,
  searchTree,
} from '../admin-utils';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { AdminTreeBlock } from '../block/AdminTreeBlock';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import type {
  AdminDeptUnitFormValues,
  AdminDeptUnitEditingDraft,
  AdminDeptUnitEditableUserRow,
  AdminDeptUnitRelationTabKey as RelationTabKey,
  AdminDeptUnitRow,
  AdminDeptUnitUserFormValues,
  AdminDeptUnitUserRow,
  AdminDeptUnitViewProps,
  AdminHostAction,
  AdminListPaginationState,
} from '../types';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';

const EMPTY_TREE_FILTER = '';
const EMPTY_RELATION_FILTERS = {
  userName: '',
};
const RELATION_PAGE_SIZE = 10;
const INITIAL_RELATION_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: RELATION_PAGE_SIZE,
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

function extractTotal(value: unknown, fallback: number): number {
  const payload = unwrapPayload(value);
  if (!isRecord(payload)) return fallback;
  if (typeof payload.total === 'number' && Number.isFinite(payload.total)) {
    return payload.total;
  }
  const pageDesc = isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
  const candidates = [
    payload.totalRows,
    payload.rowCount,
    pageDesc?.totalRows,
    pageDesc?.total,
    pageDesc?.rowCount,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  return fallback;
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

function serializeUnitStatus(value: boolean | undefined): 'T' | 'F' {
  return value === false ? 'F' : 'T';
}

function formatUnitStatus(value?: string): { text: string; color: string } {
  if (value === 'T') return { text: adminText('enabled'), color: 'green' };
  if (value === 'F') return { text: adminText('disabled'), color: 'red' };
  return { text: value || adminText('unknown'), color: 'default' };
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
    ...(children && children.length > 0 ? { children } : {}),
  };
}

function normalizeUnitTree(value: unknown): AdminDeptUnitRow[] {
  const rows = extractRows(value)
    .map((row) => normalizeUnitRow(row))
    .filter((row): row is AdminDeptUnitRow => Boolean(row));
  const hasTreeChildren = rows.some(
    (row) => Array.isArray(row.children) && row.children.length > 0,
  );
  return hasTreeChildren
    ? rows
    : (buildTree(rows, { key: 'unitCode', parentKey: 'parentUnit' }) as AdminDeptUnitRow[]);
}

function normalizeUnitDetail(
  value: unknown,
  fallback?: AdminDeptUnitRow | AdminDeptUnitEditingDraft | null,
): AdminDeptUnitRow | null {
  const row = normalizeUnitRow(unwrapPayload(value));
  if (!row) return fallback ?? null;
  return {
    ...(fallback ?? {}),
    ...row,
    raw: row.raw ?? fallback?.raw,
  };
}

function normalizeUnitUsers(value: unknown): AdminDeptUnitEditableUserRow[] {
  return extractRows(value)
    .map((row): AdminDeptUnitEditableUserRow | undefined => {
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
        userStation: pickString(row, 'userStation'),
        userStationText: pickString(row, 'userStationText'),
        userRank: pickString(row, 'userRank'),
        userRankText: pickString(row, 'userRankText'),
        postRank: pickString(row, 'postRank'),
        userPostText: pickString(row, 'userPostText'),
        relType: pickString(row, 'relType'),
        relTypeText: pickString(row, 'relTypeText'),
        userOrder: pickNumber(row, 'userOrder', 0) || undefined,
        rankMemo: pickString(row, 'rankMemo'),
        raw: { ...row },
      };
    })
    .filter((row): row is AdminDeptUnitEditableUserRow => Boolean(row));
}

function buildUnitFormValues(
  unit?: AdminDeptUnitRow | AdminDeptUnitEditingDraft | null,
  currentTopUnit = '',
): AdminDeptUnitFormValues {
  return {
    parentUnit: unit?.parentUnit || currentTopUnit,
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
  base?: AdminDeptUnitRow | AdminDeptUnitEditingDraft | null,
): Record<string, unknown> {
  return {
    ...(base?.raw ?? {}),
    ...(base?.unitCode ? { unitCode: base.unitCode } : {}),
    topUnit,
    parentUnit: values.parentUnit || topUnit,
    depNo: values.depNo || '',
    unitName: values.unitName.trim(),
    unitShortName: values.unitShortName || '',
    englishName: values.englishName || '',
    unitOrder: values.unitOrder,
    unitType: values.unitType || '',
    unitTag: values.unitTag || '',
    unitStatus: serializeUnitStatus(values.unitStatus),
    unitDesc: values.unitDesc || '',
  };
}

function mergeUnitDraftFromForm(
  draft: AdminDeptUnitEditingDraft,
  values: AdminDeptUnitFormValues,
): AdminDeptUnitEditingDraft {
  return {
    ...draft,
    parentUnit: values.parentUnit || '',
    depNo: values.depNo || '',
    unitName: values.unitName || '',
    unitShortName: values.unitShortName || '',
    englishName: values.englishName || '',
    unitOrder: values.unitOrder,
    unitType: values.unitType || '',
    unitTag: values.unitTag || '',
    unitStatus: serializeUnitStatus(values.unitStatus),
    unitDesc: values.unitDesc || '',
  };
}

function buildUnitUserPayload(
  topUnit: string,
  unitCode: string,
  values: AdminDeptUnitUserFormValues,
  row?: AdminDeptUnitEditableUserRow | null,
): Record<string, unknown> {
  return {
    ...(row?.raw ?? {}),
    ...(row?.userUnitId ? { userUnitId: row.userUnitId } : {}),
    topUnit,
    unitCode,
    userCode: values.userCode,
    userStation: values.userStation || '',
    userRank: values.userRank || '',
    postRank: values.postRank || '',
    relType: values.relType || '',
    userOrder: values.userOrder,
    rankMemo: values.rankMemo || '',
  };
}

function createUnitDraft(
  currentTopUnit: string,
  parent?: AdminDeptUnitRow | null,
): AdminDeptUnitEditingDraft {
  const suffix = Date.now().toString(36);
  return {
    draftId: `dept-unit-draft-new-${suffix}`,
    isNew: true,
    id: `dept-unit-new-${suffix}`,
    key: `dept-unit-new-${suffix}`,
    unitCode: '',
    unitName: '',
    parentUnit: parent?.unitCode || currentTopUnit,
    depNo: '',
    unitShortName: '',
    englishName: '',
    unitOrder: undefined,
    unitType: '',
    unitTag: '',
    unitStatus: 'T',
    unitDesc: '',
    raw: {},
  };
}

function cloneUnitForEdit(unit: AdminDeptUnitRow): AdminDeptUnitEditingDraft {
  return {
    ...unit,
    draftId: `dept-unit-draft-edit-${unit.id}`,
    isNew: false,
  };
}

function buildDraftUnitUser(
  currentRows: AdminDeptUnitEditableUserRow[],
): AdminDeptUnitEditableUserRow {
  const suffix = Date.now().toString(36);
  return {
    id: `dept-unit-user-new-${suffix}`,
    key: `dept-unit-user-new-${suffix}`,
    userCode: '',
    userName: '',
    userStation: '',
    userRank: '',
    postRank: '',
    relType: '',
    userOrder: currentRows.length + 1,
    rankMemo: '',
    raw: {},
  };
}

function collectUnitOrdering(
  nodes: AdminDeptUnitRow[],
  parentUnit = '',
): Array<{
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
    if (!node.unitCode) return;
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
      ...(Array.isArray(node.children) && node.children.length > 0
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
    if (node.unitCode) return node.unitCode;
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childUnitCode = findFirstUnitCode(node.children);
      if (childUnitCode) return childUnitCode;
    }
  }
  return '';
}

function UnitTreeTitle({
  node,
  selected,
  hasChildren,
  onAddChild,
  onRemove,
  onCopyCode,
}: {
  node: AdminDeptUnitRow;
  selected: boolean;
  hasChildren: boolean;
  onAddChild: () => void;
  onRemove: () => void;
  onCopyCode: (unitCode: string) => void;
}) {
  const locale = useAdminLocale();
  const status = formatUnitStatus(node.unitStatus);
  return (
    <div className={`admin-tree__title${selected ? ' admin-tree__title--selected' : ''}`}>
      <div className="admin-tree__title-main">
        <span className="admin-tree__name" title={node.unitName || node.unitCode || '-'}>
          {node.unitName || node.unitCode || '-'}
        </span>
      </div>
      <span className="admin-tree__code">
        <span className="admin-list-code-cell">
          <span className="admin-list-code-text" title={node.unitCode || '-'}>
            {node.unitCode || '-'}
          </span>
          {node.unitCode ? (
            <Tooltip title={getAdminCopyTooltip(adminText('code'))}>
              <Button
                size="small"
                className="admin-icon-button"
                icon={<Copy size={14} />}
                onClick={(event) => {
                  event.stopPropagation();
                  onCopyCode(node.unitCode);
                }}
              />
            </Tooltip>
          ) : null}
        </span>
      </span>
      <span className="admin-tree__status">
        <Tag color={status.color}>{status.text}</Tag>
      </span>
      <div
        className="admin-table__actions admin-tree__actions"
        onClick={(event) => event.stopPropagation()}
      >
        <Tooltip title={adminText('newChildOrganization')}>
          <Button
            size="small"
            className="admin-icon-button"
            icon={<Plus size={14} />}
            onClick={onAddChild}
          />
        </Tooltip>
        <Tooltip
          title={
            hasChildren
              ? adminText('deleteChildOrganizationsFirst')
              : adminText('deleteOrganization')
          }
        >
          <span>
            <Popconfirm
              title={adminText('deleteOrganizationConfirm', {
                name: node.unitName || node.unitCode || adminText('unnamedOrganization'),
              })}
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
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [treeData, setTreeData] = useState<AdminDeptUnitRow[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeKeyword, setTreeKeyword] = useState(EMPTY_TREE_FILTER);
  const [selectedUnitCode, setSelectedUnitCode] = useState('');
  const [selectedUnit, setSelectedUnit] = useState<AdminDeptUnitRow | null>(null);
  const [unitDraft, setUnitDraft] = useState<AdminDeptUnitEditingDraft | null>(null);
  const [unitSaving, setUnitSaving] = useState(false);
  const [relationTab, setRelationTab] = useState<RelationTabKey>('basicInfo');
  const [unitUsers, setUnitUsers] = useState<AdminDeptUnitEditableUserRow[]>([]);
  const [unitUsersLoading, setUnitUsersLoading] = useState(false);
  const [unitUsersTotal, setUnitUsersTotal] = useState(0);
  const [unitUserFiltersDraft, setUnitUserFiltersDraft] = useState(EMPTY_RELATION_FILTERS);
  const [unitUserFilters, setUnitUserFilters] = useState(EMPTY_RELATION_FILTERS);
  const [unitUserPagination, setUnitUserPagination] = useState(INITIAL_RELATION_PAGINATION);
  const [unitUserDrafts, setUnitUserDrafts] = useState<
    Record<string, AdminDeptUnitEditableUserRow>
  >({});
  const [unitForm] = Form.useForm<AdminDeptUnitFormValues>();
  useLocaleFormErrors(unitForm);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const treeLoadInFlightKeyRef = useRef('');
  const treeLoadedKeyRef = useRef('');
  const unitUsersLoadInFlightKeyRef = useRef('');
  const unitUsersLoadedKeyRef = useRef('');
  const mountedRef = useRef(false);
  const loadTreeRef = useRef<
    ((preferredUnitCode?: string, force?: boolean) => Promise<void>) | null
  >(null);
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

  const copyUnitCode = useCallback(async (unitCode: string) => {
    await copyAdminText({ value: unitCode });
  }, []);

  const selectedUnitView = useMemo(
    () => selectedUnit ?? findUnitByCode(treeData, selectedUnitCode) ?? null,
    [locale, selectedUnit, selectedUnitCode, treeData],
  );

  const activeUnit = unitDraft ?? selectedUnitView;
  const activeUnitStatus = useMemo(
    () => formatUnitStatus(activeUnit?.unitStatus),
    [locale, activeUnit?.unitStatus],
  );
  const currentTopUnit = useMemo(
    () => pickString(activeUnit?.raw, 'topUnit') || pickString(treeData[0]?.raw, 'topUnit') || '',
    [locale, activeUnit?.raw, treeData],
  );
  const activeUnitFormSourceKey = unitDraft?.draftId ?? selectedUnitView?.id ?? '';
  const activeUnitFormValues = useMemo(
    () => (activeUnit ? buildUnitFormValues(activeUnit, currentTopUnit) : undefined),
    [locale, activeUnit, currentTopUnit],
  );
  const filteredTree = useMemo(
    () =>
      searchTree(treeData, treeKeyword, {
        keys: ['unitName', 'unitCode', 'depNo', 'unitShortName'],
      }) as AdminDeptUnitRow[],
    [locale, treeData, treeKeyword],
  );
  const activeEditingUnitUserId = useMemo(
    () => Object.keys(unitUserDrafts)[0] ?? '',
    [locale, unitUserDrafts],
  );
  const hasTableDraft = Boolean(activeEditingUnitUserId);
  const hasUnsavedDraft = Boolean(unitDraft || hasTableDraft);
  const relationLocked = Boolean(unitDraft);
  const relationTabEditingUnit = relationTab === 'basicInfo' && Boolean(unitDraft);

  const unitUserTableRows = useMemo(() => {
    if (!activeEditingUnitUserId || unitUsers.some((row) => row.id === activeEditingUnitUserId)) {
      return unitUsers;
    }
    const draftRow = unitUserDrafts[activeEditingUnitUserId];
    return draftRow ? [draftRow, ...unitUsers] : unitUsers;
  }, [locale, activeEditingUnitUserId, unitUserDrafts, unitUsers]);

  const unitUserDisabledCodes = useMemo(
    () =>
      unitUsers
        .map((row) => row.userCode)
        .filter(
          (item) => item && item !== (unitUserDrafts[activeEditingUnitUserId]?.userCode ?? ''),
        ),
    [locale, activeEditingUnitUserId, unitUserDrafts, unitUsers],
  );

  const ensureNoPendingDraft = useCallback(
    (reason: string): boolean => {
      if (!hasUnsavedDraft) return true;
      void message.warning(reason);
      return false;
    },
    [hasUnsavedDraft, message],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadUnitDetail = useCallback(
    async (unitCode: string, fallback?: AdminDeptUnitRow | AdminDeptUnitEditingDraft | null) => {
      if (!unitCode) {
        setSelectedUnit(null);
        return;
      }
      const result = await invoke('detail', {
        record: { unitCode },
      });
      if (!mountedRef.current) return;
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToLoadOrganizationDetails'));
        setSelectedUnit(
          (fallback as AdminDeptUnitRow | null) ?? findUnitByCode(treeData, unitCode) ?? null,
        );
        return;
      }
      setSelectedUnit(normalizeUnitDetail(result.data, fallback ?? selectedUnitView));
    },
    [invoke, message, selectedUnitView, treeData],
  );

  const loadUnitUsers = useCallback(
    async (
      unitCode: string,
      nextFilters = unitUserFilters,
      nextPagination = unitUserPagination,
      force = false,
    ) => {
      if (!unitCode) {
        setUnitUsers([]);
        setUnitUsersTotal(0);
        return;
      }
      const requestKey = JSON.stringify({
        unitCode,
        filters: nextFilters,
        pagination: nextPagination,
      });
      if (
        !force &&
        (unitUsersLoadInFlightKeyRef.current === requestKey ||
          unitUsersLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      unitUsersLoadInFlightKeyRef.current = requestKey;
      setUnitUsersLoading(true);
      try {
        const result = await invoke('list', {
          scope: 'unitUsers',
          record: { unitCode },
          query: {
            ...(nextFilters.userName.trim() ? { userName: nextFilters.userName.trim() } : {}),
          },
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!mountedRef.current) return;
        if (!result.ok) {
          setUnitUsers([]);
          setUnitUsersTotal(0);
          void message.warning(result.reason ?? adminText('failedToLoadOrganizationMembers'));
          return;
        }
        const rows = normalizeUnitUsers(result.data);
        setUnitUsers(rows);
        setUnitUsersTotal(extractTotal(result.data, rows.length));
        unitUsersLoadedKeyRef.current = requestKey;
      } finally {
        if (unitUsersLoadInFlightKeyRef.current === requestKey) {
          unitUsersLoadInFlightKeyRef.current = '';
        }
        if (mountedRef.current) {
          setUnitUsersLoading(false);
        }
      }
    },
    [invoke, message, unitUserFilters, unitUserPagination],
  );

  const selectUnit = useCallback(
    async (
      unitCode: string,
      sourceTree = treeData,
      options?: { ignoreDirty?: boolean | undefined; forceReload?: boolean | undefined },
    ) => {
      if (!unitCode) {
        setSelectedUnitCode('');
        setSelectedUnit(null);
        setUnitUsers([]);
        setUnitUsersTotal(0);
        return;
      }
      if (
        !options?.ignoreDirty &&
        !ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeSwitchingOrganizations'))
      ) {
        return;
      }
      const nextRow = findUnitByCode(sourceTree, unitCode) ?? null;
      setSelectedUnitCode(unitCode);
      setSelectedUnit(nextRow);
      setUnitDraft(null);
      setUnitUserDrafts({});
      await Promise.all([
        loadUnitDetail(unitCode, nextRow ?? undefined),
        !relationTabEditingUnit
          ? loadUnitUsers(unitCode, unitUserFilters, unitUserPagination, options?.forceReload)
          : Promise.resolve(),
      ]);
    },
    [
      ensureNoPendingDraft,
      loadUnitDetail,
      loadUnitUsers,
      relationTabEditingUnit,
      treeData,
      unitUserFilters,
      unitUserPagination,
    ],
  );

  const loadTree = useCallback(
    async (preferredUnitCode?: string, force = false) => {
      const requestKey = JSON.stringify({
        hostNamespace: pageModuleRef.current.hostNamespace,
      });
      if (
        !force &&
        (treeLoadInFlightKeyRef.current === requestKey || treeLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      treeLoadInFlightKeyRef.current = requestKey;
      setTreeLoading(true);
      try {
        const result = await invoke('list', {
          page: { pageNo: 1, pageSize: -1 },
        });
        if (!mountedRef.current) return;
        if (!result.ok) {
          void message.warning(result.reason ?? adminText('failedToLoadDepartmentOrganizations'));
          setTreeData([]);
          setSelectedUnitCode('');
          setSelectedUnit(null);
          setUnitUsers([]);
          setUnitUsersTotal(0);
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
          preferredSelectedCode || currentSelectedCode || findFirstUnitCode(normalizedTree);
        if (nextSelectedCode) {
          await selectUnit(nextSelectedCode, normalizedTree, {
            ignoreDirty: true,
            forceReload: force,
          });
        } else {
          setSelectedUnitCode('');
          setSelectedUnit(null);
          setUnitUsers([]);
          setUnitUsersTotal(0);
        }
      } finally {
        if (treeLoadInFlightKeyRef.current === requestKey) {
          treeLoadInFlightKeyRef.current = '';
        }
        if (mountedRef.current) {
          setTreeLoading(false);
        }
      }
    },
    [invoke, message, selectUnit, selectedUnitCode],
  );

  loadTreeRef.current = loadTree;

  const reloadTree = useCallback(async () => {
    if (
      !ensureNoPendingDraft(
        adminText('saveOrCancelTheCurrentEditBeforeRefreshingTheOrganizationTree'),
      )
    ) {
      return;
    }
    await loadTree(selectedUnitCode, true);
  }, [ensureNoPendingDraft, loadTree, selectedUnitCode]);

  const openCreateUnit = useCallback(
    (parent?: AdminDeptUnitRow | null) => {
      if (
        !ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeCreatingAnOrganization'))
      ) {
        return;
      }
      setRelationTab('basicInfo');
      setUnitUserDrafts({});
      setUnitDraft(createUnitDraft(currentTopUnit, parent));
      unitForm.resetFields();
    },
    [currentTopUnit, ensureNoPendingDraft, unitForm],
  );

  const openEditUnit = useCallback(
    (unit: AdminDeptUnitRow) => {
      if (
        !ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeEditingAnOrganization'))
      ) {
        return;
      }
      setRelationTab('basicInfo');
      setUnitUserDrafts({});
      setUnitDraft(cloneUnitForEdit(unit));
    },
    [ensureNoPendingDraft],
  );

  const cancelUnitDraft = useCallback(() => {
    setUnitDraft(null);
    if (selectedUnitView) {
      unitForm.setFieldsValue(buildUnitFormValues(selectedUnitView, currentTopUnit));
    } else {
      unitForm.resetFields();
    }
  }, [currentTopUnit, selectedUnitView, unitForm]);

  const saveUnitDraft = useCallback(async () => {
    if (!unitDraft || unitSaving) return;
    const values = await unitForm.validateFields();
    if (!currentTopUnit) {
      void message.warning(adminText('topunitIsMissingTheOrganizationCannotBeSaved'));
      return;
    }
    setUnitSaving(true);
    try {
      const payload = buildUnitPayload(currentTopUnit, values, unitDraft);
      const result = await invoke(unitDraft.isNew ? 'create' : 'update', {
        record: payload,
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToSaveTheOrganization'));
        return;
      }
      const nextSelectedCode =
        pickString(isRecord(result.data) ? result.data : undefined, 'unitCode') ||
        unitDraft.unitCode ||
        selectedUnitCode;
      setUnitDraft(null);
      void message.success(
        result.reason ??
          (unitDraft.isNew ? adminText('organizationAdded') : adminText('organizationUpdated')),
      );
      await loadTree(nextSelectedCode, true);
    } finally {
      setUnitSaving(false);
    }
  }, [
    currentTopUnit,
    invoke,
    loadTree,
    message,
    selectedUnitCode,
    unitDraft,
    unitForm,
    unitSaving,
  ]);

  const removeUnit = useCallback(
    async (unit: AdminDeptUnitRow) => {
      if (!unit.unitCode) return;
      if (
        !ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeDeletingAnOrganization'))
      ) {
        return;
      }
      const result = await invoke('delete', {
        record: { unitCode: unit.unitCode },
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToDeleteTheOrganization'));
        return;
      }
      void message.success(result.reason ?? adminText('organizationDeleted'));
      if (selectedUnitCode === unit.unitCode) {
        setSelectedUnitCode('');
        setSelectedUnit(null);
        setUnitUsers([]);
        setUnitUsersTotal(0);
      }
      await loadTree(selectedUnitCode === unit.unitCode ? '' : selectedUnitCode, true);
    },
    [ensureNoPendingDraft, invoke, loadTree, message, selectedUnitCode],
  );

  const handleDrop = useCallback(
    async (info: Parameters<NonNullable<TreeProps<any>['onDrop']>>[0]) => {
      if (hasUnsavedDraft) {
        void message.warning(adminText('saveOrCancelTheCurrentEditBeforeChangingTheOrder'));
        return;
      }
      if (treeKeyword.trim()) {
        return;
      }
      const dragKey = String((info.dragNode as { key?: string }).key ?? '');
      const dropKey = String((info.node as { key?: string }).key ?? '');
      if (!dragKey || !dropKey || dragKey === dropKey || !currentTopUnit) {
        return;
      }
      const dropNode = findTreeNode(treeData, dropKey);
      if (!dropNode) return;
      const dropPos = String((info.node as { pos?: string }).pos ?? '').split('-');
      const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1] ?? 0);
      const position = info.dropToGap ? (dropPosition < 0 ? 'before' : 'after') : 'inside';
      const nextTree = moveTreeNode(treeData, dragKey, dropKey, position);
      if (nextTree === treeData) return;
      setTreeData(nextTree);
      const previousOrder = new Map(
        collectUnitOrdering(treeData).map((item) => [item.unitCode, item]),
      );
      const nextOrder = collectUnitOrdering(nextTree);
      const changedRows = nextOrder.filter((item) => {
        const previous = previousOrder.get(item.unitCode);
        return (
          !previous ||
          previous.parentUnit !== item.parentUnit ||
          Number(previous.unitOrder) !== Number(item.unitOrder)
        );
      });
      if (changedRows.length === 0) return;
      try {
        await Promise.all(
          changedRows.map((item) =>
            invoke('update', {
              record: buildUnitPayload(
                currentTopUnit,
                {
                  ...buildUnitFormValues(item.row, currentTopUnit),
                  parentUnit: item.parentUnit || currentTopUnit,
                  unitOrder: item.unitOrder,
                },
                item.row,
              ),
            }),
          ),
        );
        void message.success(adminText('orderSaved'));
      } catch {
        void message.warning(adminText('failedToSaveTheOrderRemoteDataHasBeenRestored'));
        await loadTree(selectedUnitCode, true);
      }
    },
    [
      currentTopUnit,
      hasUnsavedDraft,
      invoke,
      loadTree,
      message,
      selectedUnitCode,
      treeData,
      treeKeyword,
    ],
  );

  const applyUnitUserFilters = useCallback(() => {
    const nextFilters = unitUserFiltersDraft;
    const nextPagination = {
      ...INITIAL_RELATION_PAGINATION,
      pageSize: unitUserPagination.pageSize,
    };
    setUnitUserFilters(nextFilters);
    setUnitUserPagination(nextPagination);
    if (selectedUnitCode) {
      void loadUnitUsers(selectedUnitCode, nextFilters, nextPagination, true);
    }
  }, [loadUnitUsers, selectedUnitCode, unitUserFiltersDraft, unitUserPagination.pageSize]);

  const resetUnitUserFilters = useCallback(() => {
    setUnitUserFiltersDraft(EMPTY_RELATION_FILTERS);
    setUnitUserFilters(EMPTY_RELATION_FILTERS);
    setUnitUserPagination(INITIAL_RELATION_PAGINATION);
    if (selectedUnitCode) {
      void loadUnitUsers(
        selectedUnitCode,
        EMPTY_RELATION_FILTERS,
        INITIAL_RELATION_PAGINATION,
        true,
      );
    }
  }, [loadUnitUsers, selectedUnitCode]);

  const openCreateUnitUser = useCallback(() => {
    if (!selectedUnitView?.unitCode) {
      void message.warning(adminText('selectAnOrganization'));
      return;
    }
    if (
      !ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeAddingAnOrganizationMember'))
    ) {
      return;
    }
    setRelationTab('unitUsers');
    if (unitUserPagination.current !== 1) {
      setUnitUserPagination({
        ...INITIAL_RELATION_PAGINATION,
        pageSize: unitUserPagination.pageSize,
      });
    }
    const draft = buildDraftUnitUser(unitUsers);
    setUnitUserDrafts({ [draft.id]: draft });
  }, [
    ensureNoPendingDraft,
    message,
    selectedUnitView?.unitCode,
    unitUserPagination.current,
    unitUserPagination.pageSize,
    unitUsers,
  ]);

  const openEditUnitUser = useCallback(
    (row: AdminDeptUnitEditableUserRow) => {
      if (
        !ensureNoPendingDraft(
          adminText('saveOrCancelTheCurrentEditBeforeEditingAnOrganizationMember'),
        )
      ) {
        return;
      }
      setRelationTab('unitUsers');
      setUnitUserDrafts({
        [row.id]: {
          ...row,
          userStation: row.userStation || pickString(row.raw, 'userStation'),
          userRank: row.userRank || pickString(row.raw, 'userRank'),
          postRank: row.postRank || pickString(row.raw, 'postRank'),
          relType: row.relType || pickString(row.raw, 'relType'),
        },
      });
    },
    [ensureNoPendingDraft],
  );

  const updateUnitUserDraft = useCallback(
    (row: AdminDeptUnitEditableUserRow, patch: Partial<AdminDeptUnitEditableUserRow>) => {
      setUnitUserDrafts((previous) => ({
        ...previous,
        [row.id]: {
          ...(previous[row.id] ?? row),
          ...patch,
        },
      }));
    },
    [],
  );

  const cancelUnitUserDraft = useCallback((row: AdminDeptUnitEditableUserRow) => {
    setUnitUserDrafts((previous) => {
      const next = { ...previous };
      delete next[row.id];
      return next;
    });
  }, []);

  const saveUnitUser = useCallback(
    async (row: AdminDeptUnitEditableUserRow) => {
      if (!selectedUnitView?.unitCode) {
        void message.warning(adminText('selectAnOrganization'));
        return;
      }
      const draft = unitUserDrafts[row.id] ?? row;
      if (!draft.userCode.trim()) {
        void message.warning(adminText('selectUsers2'));
        return;
      }
      if (!String(draft.userStation ?? '').trim()) {
        void message.warning(adminText('selectAPosition'));
        return;
      }
      if (!String(draft.userRank ?? '').trim()) {
        void message.warning(adminText('selectAJobTitle'));
        return;
      }
      const payload = buildUnitUserPayload(
        currentTopUnit,
        selectedUnitView.unitCode,
        {
          userCode: draft.userCode,
          userStation: draft.userStation,
          userRank: draft.userRank,
          postRank: draft.postRank,
          relType: draft.relType,
          userOrder: draft.userOrder,
          rankMemo: draft.rankMemo,
        },
        draft.userUnitId ? draft : undefined,
      );
      const result = await invoke(draft.userUnitId ? 'update' : 'create', {
        scope: 'unitUsers',
        record: payload,
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToSaveTheOrganizationMember'));
        return;
      }
      setUnitUserDrafts({});
      void message.success(
        result.reason ??
          (draft.userUnitId
            ? adminText('organizationMemberUpdated')
            : adminText('organizationMemberAdded')),
      );
      await loadUnitUsers(selectedUnitView.unitCode, unitUserFilters, unitUserPagination, true);
    },
    [
      currentTopUnit,
      invoke,
      loadUnitUsers,
      message,
      selectedUnitView,
      unitUserDrafts,
      unitUserFilters,
      unitUserPagination,
    ],
  );

  const removeUnitUser = useCallback(
    async (row: AdminDeptUnitEditableUserRow) => {
      if (!row.userUnitId || !selectedUnitView?.unitCode) return;
      const result = await invoke('delete', {
        scope: 'unitUsers',
        record: { userUnitId: row.userUnitId },
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToRemoveTheOrganizationMember'));
        return;
      }
      void message.success(result.reason ?? adminText('organizationMemberRemoved'));
      await loadUnitUsers(selectedUnitView.unitCode, unitUserFilters, unitUserPagination, true);
    },
    [
      invoke,
      loadUnitUsers,
      message,
      selectedUnitView?.unitCode,
      unitUserFilters,
      unitUserPagination,
    ],
  );

  useEffect(() => {
    if (!activeUnitFormSourceKey || !activeUnitFormValues) {
      return;
    }
    unitForm.setFieldsValue(activeUnitFormValues);
  }, [activeUnitFormSourceKey, activeUnitFormValues, unitForm]);

  useEffect(() => {
    treeLoadInFlightKeyRef.current = '';
    treeLoadedKeyRef.current = '';
    unitUsersLoadInFlightKeyRef.current = '';
    unitUsersLoadedKeyRef.current = '';
    setTreeKeyword(EMPTY_TREE_FILTER);
    setRelationTab('basicInfo');
    setUnitDraft(null);
    setUnitUserDrafts({});
    setUnitUserFiltersDraft(EMPTY_RELATION_FILTERS);
    setUnitUserFilters(EMPTY_RELATION_FILTERS);
    setUnitUserPagination(INITIAL_RELATION_PAGINATION);
    void loadTreeRef.current?.();
  }, [pageModule.hostNamespace, pageModule.viewId]);

  useEffect(() => {
    if (relationTabEditingUnit) {
      return;
    }
    if (!selectedUnitCode) {
      setUnitUsers([]);
      setUnitUsersTotal(0);
      return;
    }
    void loadUnitUsers(selectedUnitCode, unitUserFilters, unitUserPagination);
  }, [
    loadUnitUsers,
    relationTabEditingUnit,
    selectedUnitCode,
    unitUserFilters,
    unitUserPagination,
  ]);

  const unitTreeHeaderColumns = useMemo<TableColumnsType<AdminDeptUnitRow>>(
    () => [
      { title: adminText('organizationName'), key: 'unitName' },
      { title: adminText('code'), key: 'unitCode', width: 100 },
      { title: adminText('status'), key: 'unitStatus', width: 70 },
      { title: adminText('operations'), key: 'actions', width: 70 },
    ],
    [locale],
  );

  const unitUserColumns = useMemo<TableColumnsType<AdminDeptUnitEditableUserRow>>(
    () => [
      {
        title: adminText('userName'),
        dataIndex: 'userName',
        key: 'userName',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          const isNew = !row.userUnitId && row.id.startsWith('dept-unit-user-new-');
          if (isEditing && isNew) {
            return (
              <AdminUsersBlock
                pageModule={pageModule}
                pluginContext={pluginContext}
                value={draft.userCode}
                disabledValues={unitUserDisabledCodes}
                allowClear={false}
                onChange={(value) => updateUnitUserDraft(row, { userCode: value })}
              />
            );
          }
          return (
            <span className="admin-list-code-cell">
              <span className="admin-list-code-text">
                {draft.userName || draft.loginName || draft.userCode || '-'}
              </span>
            </span>
          );
        },
      },
      {
        title: adminText('loginName'),
        dataIndex: 'loginName',
        key: 'loginName',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          return draft.loginName || '-';
        },
      },
      {
        title: adminText('station'),
        dataIndex: 'userStationText',
        key: 'userStationText',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          return isEditing ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="ST"
              value={draft.userStation}
              placeholder={adminText('selectAPosition2')}
              onChange={(value) => updateUnitUserDraft(row, { userStation: value })}
            />
          ) : (
            draft.userStationText || '-'
          );
        },
      },
      {
        title: adminText('jobTitle'),
        dataIndex: 'userRankText',
        key: 'userRankText',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          return isEditing ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RT"
              value={draft.userRank}
              placeholder={adminText('selectAJobTitle2')}
              onChange={(value) => updateUnitUserDraft(row, { userRank: value })}
            />
          ) : (
            draft.userRankText || '-'
          );
        },
      },
      {
        title: adminText('rank'),
        dataIndex: 'userPostText',
        key: 'userPostText',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          return isEditing ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="PR"
              value={draft.postRank}
              placeholder={adminText('selectARank')}
              onChange={(value) => updateUnitUserDraft(row, { postRank: value })}
            />
          ) : (
            draft.userPostText || '-'
          );
        },
      },
      {
        title: adminText('relation'),
        dataIndex: 'relTypeText',
        key: 'relTypeText',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          return isEditing ? (
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RL"
              value={draft.relType}
              placeholder={adminText('selectARelation')}
              onChange={(value) => updateUnitUserDraft(row, { relType: value })}
            />
          ) : (
            draft.relTypeText || '-'
          );
        },
      },
      {
        title: adminText('order'),
        dataIndex: 'userOrder',
        key: 'userOrder',
        align: 'center',
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          return isEditing ? (
            <InputNumber
              size="small"
              min={1}
              value={draft.userOrder ?? null}
              onChange={(value) =>
                updateUnitUserDraft(row, { userOrder: Number(value ?? 0) || undefined })
              }
            />
          ) : (
            (draft.userOrder ?? '-')
          );
        },
      },
      {
        title: adminText('description'),
        dataIndex: 'rankMemo',
        key: 'rankMemo',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          return isEditing ? (
            <Input
              size="small"
              value={draft.rankMemo}
              onChange={(event) =>
                updateUnitUserDraft(row, { rankMemo: getAdminInputEventValue(event) })
              }
            />
          ) : (
            draft.rankMemo || '-'
          );
        },
      },
      {
        title: adminText('operations'),
        key: 'actions',
        width: 70,
        className: 'admin-table__actions-cell',
        render: (_value, row) => {
          const isEditing = Boolean(unitUserDrafts[row.id]);
          const rowLocked = relationLocked || (Boolean(activeEditingUnitUserId) && !isEditing);
          return (
            <span className="admin-table__actions">
              {isEditing ? (
                <>
                  <Tooltip title={adminText('saveOrganizationMember')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Check size={14} />}
                      onClick={() => void saveUnitUser(row)}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('cancelEditing')}>
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<X size={14} />}
                      onClick={() => cancelUnitUserDraft(row)}
                    />
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip title={adminText('editOrganizationMember')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      disabled={rowLocked}
                      onClick={() => openEditUnitUser(row)}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('removeOrganizationMember')}>
                    <Popconfirm
                      title={adminText('deleteUserOrganizationLinkConfirm', {
                        name: row.userName || row.userCode || '',
                      })}
                      disabled={rowLocked}
                      onConfirm={() => void removeUnitUser(row)}
                    >
                      <Button
                        size="small"
                        danger
                        className="admin-icon-button admin-icon-button--danger"
                        icon={<Trash2 size={14} />}
                        disabled={rowLocked}
                      />
                    </Popconfirm>
                  </Tooltip>
                </>
              )}
            </span>
          );
        },
      },
    ],
    [
      locale,
      activeEditingUnitUserId,
      cancelUnitUserDraft,
      openEditUnitUser,
      pageModule,
      pluginContext,
      relationLocked,
      removeUnitUser,
      saveUnitUser,
      unitUserDisabledCodes,
      unitUserDrafts,
      updateUnitUserDraft,
    ],
  );

  const relationTabExtraContent = useMemo(() => {
    if (relationTabEditingUnit) {
      return null;
    }
    return (
      <div className="admin-menu-tools">
        <Tooltip title={adminText('addOrganizationMember')}>
          <Button
            size="small"
            className="admin-icon-button"
            icon={<Plus size={14} />}
            disabled={!selectedUnitView?.unitCode || hasUnsavedDraft}
            onClick={openCreateUnitUser}
          />
        </Tooltip>
      </div>
    );
  }, [
    locale,
    hasUnsavedDraft,
    openCreateUnitUser,
    relationTabEditingUnit,
    selectedUnitView?.unitCode,
  ]);

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('departmentUnit')}</span>
            <div className="admin-menu-tools">
              <Tooltip title={adminText('newOrganization')}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Plus size={14} />}
                  disabled={treeLoading}
                  onClick={() => openCreateUnit(selectedUnitView)}
                />
              </Tooltip>
            </div>
          </div>

          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder={adminText('enterOrganizationNameOrCode')}
              value={treeKeyword}
              onChange={(event) => setTreeKeyword(getAdminInputEventValue(event))}
              onPressEnter={() => void reloadTree()}
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                disabled={treeLoading}
                onClick={() => void reloadTree()}
              >
                {adminText('search')}
              </Button>
              <Button
                size="small"
                icon={<RotateCcw size={14} />}
                disabled={treeLoading}
                onClick={() => {
                  setTreeKeyword(EMPTY_TREE_FILTER);
                  void reloadTree();
                }}
              >
                {adminText('reset')}
              </Button>
            </div>
          </div>

          <AdminTreeBlock<AdminDeptUnitRow>
            columns={unitTreeHeaderColumns}
            rowKey="unitCode"
            loading={treeLoading}
            treeData={filteredTree}
            draggable={!treeKeyword.trim() && !hasUnsavedDraft}
            selectedKeys={selectedUnitCode ? [selectedUnitCode] : []}
            onDrop={(info) => void handleDrop(info)}
            onSelect={(_, info) =>
              void selectUnit(String((info.node as unknown as AdminDeptUnitRow).unitCode ?? ''))
            }
            titleRender={(node) => {
              const row = node as AdminDeptUnitRow;
              const hasChildren = Array.isArray(row.children) && row.children.length > 0;
              return (
                <UnitTreeTitle
                  node={row}
                  selected={row.unitCode === selectedUnitCode}
                  hasChildren={hasChildren}
                  onAddChild={() => openCreateUnit(row)}
                  onRemove={() => void removeUnit(row)}
                  onCopyCode={(unitCode) => void copyUnitCode(unitCode)}
                />
              );
            }}
          />
        </div>

        <section className="admin-detail-panel">
          <div className="admin-detail-summary">
            {activeUnit ? (
              <div className="admin-detail-summary__line">
                <span className="admin-detail-summary__title">
                  {activeUnit.unitName ||
                    (unitDraft?.isNew
                      ? adminText('newOrganization')
                      : activeUnit.unitCode || adminText('unnamedOrganization'))}
                </span>
              </div>
            ) : (
              <span className="admin-detail-summary__empty">
                {adminText('selectAnOrganizationOnTheLeft')}
              </span>
            )}

            <div className="admin-detail-summary__tools">
              {unitDraft ? (
                <>
                  <Tooltip title={adminText('saveOrganization')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Check size={14} />}
                      disabled={unitSaving}
                      onClick={() => void saveUnitDraft()}
                    />
                  </Tooltip>
                  <Tooltip title={adminText('cancelEditing')}>
                    <Button
                      size="small"
                      className="admin-icon-button admin-icon-button--danger"
                      icon={<X size={14} />}
                      disabled={unitSaving}
                      onClick={cancelUnitDraft}
                    />
                  </Tooltip>
                </>
              ) : (
                <Tooltip title={adminText('editOrganization')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<Pencil size={14} />}
                    disabled={!selectedUnitView}
                    onClick={() => (selectedUnitView ? openEditUnit(selectedUnitView) : undefined)}
                  />
                </Tooltip>
              )}
            </div>
          </div>

          {activeUnit ? (
            <div className="admin-detail-content">
              <Form
                form={unitForm}
                layout="vertical"
                className={`admin-form--compact${unitDraft ? '' : ' admin-form--readonly'}`}
                onValuesChange={(_changedValues, allValues: AdminDeptUnitFormValues) => {
                  if (!unitDraft) return;
                  setUnitDraft((previous) =>
                    previous ? mergeUnitDraftFromForm(previous, allValues) : previous,
                  );
                }}
              >
                <div className="admin-form__grid">
                  <div className="admin-form__grid__cols__3">
                    {unitDraft ? (
                      <Form.Item
                        name="parentUnit"
                        label={adminText('parentOrganization')}
                        rules={[
                          { required: true, message: adminText('selectAParentOrganization') },
                        ]}
                      >
                        <AdminUnitsBlock
                          pluginContext={pluginContext}
                          pageModule={pageModule}
                          placeholder={adminText('selectAParentOrganization')}
                          disabledValues={activeUnit.unitCode ? [activeUnit.unitCode] : []}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('parentOrganization')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUnit.parentUnit || currentTopUnit || '-'}
                          readOnly
                        />
                      </Form.Item>
                    )}
                    <Form.Item
                      name="unitName"
                      label={adminText('name')}
                      rules={[{ required: true, message: adminText('enterOrganizationName') }]}
                    >
                      <Input
                        size="small"
                        className={`admin-form__control admin-form__control--input${unitDraft ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterOrganizationName')}
                        readOnly={!unitDraft}
                      />
                    </Form.Item>
                    <Form.Item name="depNo" label={adminText('code')}>
                      <Input
                        size="small"
                        className={`admin-form__control admin-form__control--input${unitDraft ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterCode')}
                        readOnly={!unitDraft}
                      />
                    </Form.Item>
                    <Form.Item name="unitShortName" label={adminText('shortName')}>
                      <Input
                        size="small"
                        className={`admin-form__control admin-form__control--input${unitDraft ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterOrganizationShortName')}
                        readOnly={!unitDraft}
                      />
                    </Form.Item>
                    <Form.Item name="englishName" label={adminText('englishName')}>
                      <Input
                        size="small"
                        className={`admin-form__control admin-form__control--input${unitDraft ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterAnEnglishName')}
                        readOnly={!unitDraft}
                      />
                    </Form.Item>
                    <Form.Item name="unitOrder" label={adminText('order')}>
                      {unitDraft ? (
                        <InputNumber
                          size="small"
                          min={1}
                          className="admin-form__control admin-form__control--number"
                          placeholder={adminText('enterTheOrder')}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUnit.unitOrder ?? '-'}
                          readOnly
                        />
                      )}
                    </Form.Item>
                    {unitDraft ? (
                      <Form.Item name="unitType" label={adminText('category')}>
                        <AdminDictsBlock
                          size="small"
                          pluginContext={pluginContext}
                          catalogCode="DT"
                          className="admin-form__control admin-form__control--select"
                          placeholder={adminText('selectACategory')}
                        />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('category')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUnit.unitType || '-'}
                          readOnly
                        />
                      </Form.Item>
                    )}
                    <Form.Item name="unitTag" label={adminText('tags')}>
                      <Input
                        size="small"
                        className={`admin-form__control admin-form__control--input${unitDraft ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterTags')}
                        readOnly={!unitDraft}
                      />
                    </Form.Item>
                    <Form.Item name="unitDesc" label={adminText('description')}>
                      <Input.TextArea
                        rows={2}
                        className={`admin-form__control admin-form__control--textarea${unitDraft ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterADescription')}
                        readOnly={!unitDraft}
                      />
                    </Form.Item>
                    {unitDraft ? (
                      <Form.Item
                        name="unitStatus"
                        label={adminText('enabled')}
                        valuePropName="checked"
                      >
                        <Switch size="small" />
                      </Form.Item>
                    ) : (
                      <Form.Item label={adminText('enabled')}>
                        <Tag color={activeUnitStatus.color}>{activeUnitStatus.text}</Tag>
                      </Form.Item>
                    )}
                  </div>
                </div>
              </Form>

              <div style={{ flex: 'auto' }}>
                <div className="admin-section-title">
                  <span>{adminText('organizationMembers')}</span>
                  {relationTabExtraContent}
                </div>
                {relationTabEditingUnit ? (
                  <div className="admin-empty">
                    {adminText('saveOrCancelTheOrganizationEditBeforeManagingItsMembers')}
                  </div>
                ) : (
                  <>
                    <div className="admin-params-list">
                      <Input
                        allowClear
                        size="small"
                        placeholder={adminText('searchUserName')}
                        value={unitUserFiltersDraft.userName}
                        disabled={relationLocked || Boolean(activeEditingUnitUserId)}
                        onChange={(event) =>
                          setUnitUserFiltersDraft({ userName: getAdminInputEventValue(event) })
                        }
                        onPressEnter={() => applyUnitUserFilters()}
                      />
                      <div className="admin-params__actions">
                        <Button
                          size="small"
                          icon={<Search size={14} />}
                          disabled={relationLocked || Boolean(activeEditingUnitUserId)}
                          onClick={applyUnitUserFilters}
                        >
                          {adminText('search')}
                        </Button>
                        <Button
                          size="small"
                          icon={<RotateCcw size={14} />}
                          disabled={relationLocked || Boolean(activeEditingUnitUserId)}
                          onClick={resetUnitUserFilters}
                        >
                          {adminText('reset')}
                        </Button>
                      </div>
                    </div>
                    <AdminPaginatedBlock
                      paginationState={unitUserPagination}
                      total={unitUsersTotal}
                      onPageChange={(nextPagination) => {
                        setUnitUserPagination(nextPagination);
                        if (selectedUnitCode) {
                          void loadUnitUsers(
                            selectedUnitCode,
                            unitUserFilters,
                            nextPagination,
                            true,
                          );
                        }
                      }}
                    >
                      {(paginationConfig) => (
                        <Table<AdminDeptUnitEditableUserRow>
                          className="admin-table--compact"
                          size="small"
                          rowKey="id"
                          columns={unitUserColumns}
                          dataSource={unitUserTableRows}
                          loading={unitUsersLoading}
                          pagination={paginationConfig}
                          tableLayout="fixed"
                          scroll={{ y: '100%' }}
                          locale={{
                            emptyText: unitUsersLoading
                              ? adminText('loading')
                              : adminText('thisOrganizationHasNoMembers'),
                          }}
                        />
                      )}
                    </AdminPaginatedBlock>
                  </>
                )}
              </div>
            </div>
          ) : (
            <Empty className="admin-empty" />
          )}
        </section>
      </ResizableSplitPane>
    </section>
  );
}
