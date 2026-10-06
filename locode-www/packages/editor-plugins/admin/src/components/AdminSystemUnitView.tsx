import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import type { TableColumnsType, TreeProps } from 'antd';
import {
  Check,
  Copy,
  Pencil,
  Plus,
  RefreshCw,
  CloudSync,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import { canEditAdminSystemResources } from '../admin-permissions';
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
import { AdminRolesBlock } from '../block/AdminRolesBlock';
import { AdminTreeBlock } from '../block/AdminTreeBlock';
import { AdminUnitsBlock } from '../block/AdminUnitsBlock';
import { AdminUsersBlock } from '../block/AdminUsersBlock';
import type {
  AdminHostAction,
  AdminHostInvokeResult,
  AdminListPaginationState,
  AdminPageModule,
  AdminSystemUnitBootstrapCacheEntry,
  AdminSystemUnitEditingDraft,
  AdminSystemUnitLdapDirectoryFormValues,
  AdminSystemUnitLdapDirectoryRow,
  AdminSystemUnitFormValues,
  AdminSystemUnitInviteFormValues,
  AdminSystemUnitInviteQueryRow,
  AdminSystemUnitPendingRow,
  AdminSystemUnitRow,
  AdminSystemUnitRelationTabKey as RelationTabKey,
  AdminSystemUnitUserFormValues,
  AdminSystemUnitUserRow,
  AdminSystemUnitViewProps,
} from '../types';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';
import { ResizableSplitPane } from '@shenbi/editor-ui';

const EMPTY_TREE_FILTER = '';
const EMPTY_RELATION_FILTERS = {
  userName: '',
};
const EMPTY_INVITE_QUERY_FILTERS = {
  userName: '',
  loginName: '',
  phoneNumber: '',
  emailId: '',
};
const RELATION_PAGE_SIZE = 10;
const INITIAL_RELATION_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: RELATION_PAGE_SIZE,
};
const STRICT_MODE_LIST_CACHE_TTL_MS = 1200;

const systemUnitBootstrapInvokeCache = new Map<string, AdminSystemUnitBootstrapCacheEntry>();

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

function readSystemUnitBootstrapInvokeCache(
  key: string,
  loader: () => Promise<AdminHostInvokeResult>,
  enabled = true,
): Promise<AdminHostInvokeResult> {
  if (!enabled) {
    return loader();
  }
  const now = Date.now();
  const cached = systemUnitBootstrapInvokeCache.get(key);
  if (cached) {
    if (cached.result && cached.expiresAt > now) {
      return Promise.resolve(cached.result);
    }
    if (cached.promise) {
      return cached.promise;
    }
    systemUnitBootstrapInvokeCache.delete(key);
  }
  const promise = loader();
  systemUnitBootstrapInvokeCache.set(key, {
    expiresAt: now + STRICT_MODE_LIST_CACHE_TTL_MS,
    promise,
  });
  return promise
    .then((result) => {
      systemUnitBootstrapInvokeCache.set(key, {
        expiresAt: Date.now() + STRICT_MODE_LIST_CACHE_TTL_MS,
        result,
      });
      return result;
    })
    .catch((error) => {
      systemUnitBootstrapInvokeCache.delete(key);
      throw error;
    });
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

function resolveUnitCode(record: Record<string, unknown> | undefined): string {
  return pickFirstString(record, ['unitCode', 'unitId', 'code', 'id', 'value']);
}

function resolveUserCode(record: Record<string, unknown> | undefined): string {
  return pickFirstString(record, ['userCode', 'userId', 'code', 'id', 'value']);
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

function formatApplyState(value?: string): { text: string; color: string } {
  if (value === 'A') return { text: adminText('pendingConfirmation'), color: 'processing' };
  if (value === 'R') return { text: adminText('rejected2'), color: 'red' };
  if (value === 'T') return { text: adminText('confirmed'), color: 'green' };
  return { text: value || adminText('unknown'), color: 'default' };
}

function normalizeUnitRow(value: unknown): AdminSystemUnitRow | undefined {
  if (!isRecord(value)) return undefined;
  const unitCode = resolveUnitCode(value);
  const unitName = pickString(value, 'unitName').trim();
  if (!unitCode) return undefined;
  const children = Array.isArray(value.children)
    ? value.children
        .map((child) => normalizeUnitRow(child))
        .filter((child): child is AdminSystemUnitRow => Boolean(child))
    : Array.isArray(value.subUnits)
      ? value.subUnits
          .map((child) => normalizeUnitRow(child))
          .filter((child): child is AdminSystemUnitRow => Boolean(child))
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
    unitWord: pickString(value, 'unitWord'),
    raw: { ...value },
    ...(children && children.length > 0 ? { children } : {}),
  };
}

function normalizeUnitTree(value: unknown): AdminSystemUnitRow[] {
  const rows = extractRows(value)
    .map((row) => normalizeUnitRow(row))
    .filter((row): row is AdminSystemUnitRow => Boolean(row));
  const hasTreeChildren = rows.some(
    (row) => Array.isArray(row.children) && row.children.length > 0,
  );
  return hasTreeChildren
    ? rows
    : (buildTree(rows, { key: 'unitCode', parentKey: 'parentUnit' }) as AdminSystemUnitRow[]);
}

function normalizeUnitDetail(
  value: unknown,
  fallback?: AdminSystemUnitRow | AdminSystemUnitEditingDraft | null,
): AdminSystemUnitRow | null {
  const row = normalizeUnitRow(unwrapPayload(value));
  if (!row) return fallback ?? null;
  return {
    ...(fallback ?? {}),
    ...row,
    raw: row.raw ?? fallback?.raw,
  };
}

function normalizeUnitUsers(value: unknown): AdminSystemUnitUserRow[] {
  return extractRows(value)
    .map((row): AdminSystemUnitUserRow | undefined => {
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
    .filter((row): row is AdminSystemUnitUserRow => Boolean(row));
}

function normalizePendingUsers(value: unknown): AdminSystemUnitPendingRow[] {
  return extractRows(value)
    .map((row): AdminSystemUnitPendingRow | undefined => {
      const userCode = resolveUserCode(row);
      const userName = pickString(row, 'userName').trim();
      if (!userCode && !userName) return undefined;
      return {
        id: pickString(row, 'applyId').trim() || userCode || userName,
        key: pickString(row, 'applyId').trim() || userCode || userName,
        userCode,
        userName,
        loginName: pickString(row, 'loginName'),
        unitCode: pickString(row, 'unitCode'),
        unitName: pickString(row, 'unitName'),
        userStation: pickString(row, 'userStation'),
        userStationText: pickString(row, 'userStationText'),
        userRank: pickString(row, 'userRank'),
        userRankText: pickString(row, 'userRankText'),
        applyState: pickString(row, 'applyState'),
        raw: { ...row },
      };
    })
    .filter((row): row is AdminSystemUnitPendingRow => Boolean(row));
}

function normalizeInviteQueryUsers(value: unknown): AdminSystemUnitInviteQueryRow[] {
  return extractRows(value)
    .map((row): AdminSystemUnitInviteQueryRow | undefined => {
      const userCode = pickString(row, 'userCode').trim();
      if (!userCode) return undefined;
      return {
        id: userCode,
        key: userCode,
        userCode,
        userName: pickString(row, 'userName').trim() || userCode,
        loginName: pickString(row, 'loginName').trim(),
        phoneNumber: pickString(row, 'phoneNumber').trim(),
        emailId: pickString(row, 'emailId').trim(),
        raw: { ...row },
      };
    })
    .filter((row): row is AdminSystemUnitInviteQueryRow => Boolean(row));
}

function normalizeLdapDirectories(value: unknown): AdminSystemUnitLdapDirectoryRow[] {
  return extractRows(value)
    .map((row, index): AdminSystemUnitLdapDirectoryRow | undefined => {
      const directoryId = pickString(row, 'directoryId').trim() || pickString(row, 'id').trim();
      const directoryName = pickString(row, 'directoryName').trim();
      if (!directoryId && !directoryName) return undefined;
      const key = directoryId || directoryName || String(index);
      return {
        id: key,
        key,
        directoryId: directoryId || undefined,
        directoryName,
        directoryType: pickString(row, 'directoryType').trim() || 'LDAP',
        directoryUrl: pickString(row, 'directoryUrl'),
        userName: pickString(row, 'userName'),
        userPwd: pickString(row, 'userPwd'),
        defaultStation: pickString(row, 'defaultStation'),
        defaultRank: pickString(row, 'defaultRank'),
        defaultUserRole: pickString(row, 'defaultUserRole'),
        canLogin: row.canLogin as boolean | string | undefined,
        extProps: row.extProps,
        raw: { ...row },
      };
    })
    .filter((row): row is AdminSystemUnitLdapDirectoryRow => Boolean(row));
}

function stringifyLdapExtProps(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function normalizeLdapCanLogin(value: unknown): boolean {
  return value !== false && value !== 'F' && value !== 'false';
}

function sortUnitTree(nodes: AdminSystemUnitRow[]): AdminSystemUnitRow[] {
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

function findUnitByCode(
  nodes: AdminSystemUnitRow[],
  unitCode: string,
): AdminSystemUnitRow | undefined {
  const found = findTreeNode(nodes, unitCode);
  return found?.node as AdminSystemUnitRow | undefined;
}

function findFirstUnitCode(nodes: AdminSystemUnitRow[]): string {
  for (const node of nodes) {
    if (node.unitCode) return node.unitCode;
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childUnitCode = findFirstUnitCode(node.children);
      if (childUnitCode) return childUnitCode;
    }
  }
  return '';
}

function buildUnitFormValues(
  unit?: AdminSystemUnitRow | AdminSystemUnitEditingDraft | null,
  currentTopUnit = '',
): AdminSystemUnitFormValues {
  return {
    unitCode: unit?.unitCode ?? '',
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
    unitWord: unit?.unitWord ?? '',
  };
}

function buildUnitPayload(
  topUnit: string,
  values: AdminSystemUnitFormValues,
  base?: AdminSystemUnitRow | AdminSystemUnitEditingDraft | null,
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

function buildUnitUserPayload(
  topUnit: string,
  unitCode: string,
  values: AdminSystemUnitUserFormValues,
  row?: AdminSystemUnitUserRow | null,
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

function buildPendingInvitePayload(
  topUnit: string,
  unit: AdminSystemUnitRow | AdminSystemUnitEditingDraft,
  values: AdminSystemUnitInviteFormValues,
): Record<string, unknown> {
  return {
    applyType: 'T',
    topUnit,
    unitCode: unit.unitCode,
    unitName: unit.unitName,
    userCode: values.userCode,
    userStation: values.userStation || '',
    userRank: values.userRank || '',
  };
}

function mergeUnitDraftFromForm(
  draft: AdminSystemUnitEditingDraft,
  values: AdminSystemUnitFormValues,
): AdminSystemUnitEditingDraft {
  return {
    ...draft,
    unitCode: values.unitCode ?? draft.unitCode,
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
    unitWord: values.unitWord || '',
  };
}

function createUnitDraft(
  currentTopUnit: string,
  parent?: AdminSystemUnitRow | null,
): AdminSystemUnitEditingDraft {
  const suffix = Date.now().toString(36);
  return {
    draftId: `system-unit-draft-new-${suffix}`,
    isNew: true,
    id: `system-unit-new-${suffix}`,
    key: `system-unit-new-${suffix}`,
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
    unitWord: '',
    raw: {},
  };
}

function cloneUnitForEdit(unit: AdminSystemUnitRow): AdminSystemUnitEditingDraft {
  return {
    ...unit,
    draftId: `system-unit-draft-edit-${unit.id}`,
    isNew: false,
  };
}

function collectUnitOrdering(
  nodes: AdminSystemUnitRow[],
  parentUnit = '',
): Array<{
  unitCode: string;
  parentUnit: string;
  unitOrder: number;
  row: AdminSystemUnitRow;
}> {
  const result: Array<{
    unitCode: string;
    parentUnit: string;
    unitOrder: number;
    row: AdminSystemUnitRow;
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

function buildDraftUnitUser(currentRows: AdminSystemUnitUserRow[]): AdminSystemUnitUserRow {
  const suffix = Date.now().toString(36);
  return {
    id: `system-unit-user-new-${suffix}`,
    key: `system-unit-user-new-${suffix}`,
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

function UnitTreeTitle({
  node,
  selected,
  hasChildren,
  readOnly,
  onAddChild,
  onRemove,
  onCopyCode,
}: {
  node: AdminSystemUnitRow;
  selected: boolean;
  hasChildren: boolean;
  readOnly: boolean;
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
      {readOnly ? null : (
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
      )}
    </div>
  );
}

export function AdminSystemUnitView({
  pageModule,
  pluginContext,
  runtimeContext,
}: AdminSystemUnitViewProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [treeData, setTreeData] = useState<AdminSystemUnitRow[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeKeyword, setTreeKeyword] = useState(EMPTY_TREE_FILTER);
  const [selectedUnitCode, setSelectedUnitCode] = useState('');
  const [selectedUnit, setSelectedUnit] = useState<AdminSystemUnitRow | null>(null);
  const [unitDraft, setUnitDraft] = useState<AdminSystemUnitEditingDraft | null>(null);
  const [unitSaving, setUnitSaving] = useState(false);
  const [relationTab, setRelationTab] = useState<RelationTabKey>('basicInfo');
  const [unitUsers, setUnitUsers] = useState<AdminSystemUnitUserRow[]>([]);
  const [unitUsersLoading, setUnitUsersLoading] = useState(false);
  const [unitUsersTotal, setUnitUsersTotal] = useState(0);
  const [unitUserFiltersDraft, setUnitUserFiltersDraft] = useState(EMPTY_RELATION_FILTERS);
  const [unitUserFilters, setUnitUserFilters] = useState(EMPTY_RELATION_FILTERS);
  const [unitUserPagination, setUnitUserPagination] = useState(INITIAL_RELATION_PAGINATION);
  const [unitUserDrafts, setUnitUserDrafts] = useState<Record<string, AdminSystemUnitUserRow>>({});
  const [pendingRows, setPendingRows] = useState<AdminSystemUnitPendingRow[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [pendingFiltersDraft, setPendingFiltersDraft] = useState(EMPTY_RELATION_FILTERS);
  const [pendingFilters, setPendingFilters] = useState(EMPTY_RELATION_FILTERS);
  const [pendingPagination, setPendingPagination] = useState(INITIAL_RELATION_PAGINATION);
  const [inviteQueryModalOpen, setInviteQueryModalOpen] = useState(false);
  const [inviteQueryLoading, setInviteQueryLoading] = useState(false);
  const [inviteQueryUsers, setInviteQueryUsers] = useState<AdminSystemUnitInviteQueryRow[]>([]);
  const [inviteQueryFiltersDraft, setInviteQueryFiltersDraft] = useState(
    EMPTY_INVITE_QUERY_FILTERS,
  );
  const [inviteQueryFilters, setInviteQueryFilters] = useState(EMPTY_INVITE_QUERY_FILTERS);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteTargetUser, setInviteTargetUser] = useState<AdminSystemUnitInviteQueryRow | null>(
    null,
  );
  const [ldapModalOpen, setLdapModalOpen] = useState(false);
  const [ldapRows, setLdapRows] = useState<AdminSystemUnitLdapDirectoryRow[]>([]);
  const [ldapLoading, setLdapLoading] = useState(false);
  const [ldapDirectoryModalOpen, setLdapDirectoryModalOpen] = useState(false);
  const [ldapDirectorySaving, setLdapDirectorySaving] = useState(false);
  const [ldapEditingRow, setLdapEditingRow] = useState<AdminSystemUnitLdapDirectoryRow | null>(
    null,
  );
  const [ldapSyncingId, setLdapSyncingId] = useState('');
  const [unitForm] = Form.useForm<AdminSystemUnitFormValues>();
  useLocaleFormErrors(unitForm);
  const [inviteForm] = Form.useForm<AdminSystemUnitInviteFormValues>();
  useLocaleFormErrors(inviteForm);
  const [ldapForm] = Form.useForm<AdminSystemUnitLdapDirectoryFormValues>();
  useLocaleFormErrors(ldapForm);
  const inviteQueryPageModule = useMemo(
    () => getAdminPageModule('admin.system.user') as AdminPageModule | undefined,
    [locale],
  );
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const treeLoadInFlightKeyRef = useRef('');
  const treeLoadedKeyRef = useRef('');
  const unitUsersLoadInFlightKeyRef = useRef('');
  const unitUsersLoadedKeyRef = useRef('');
  const pendingLoadInFlightKeyRef = useRef('');
  const pendingLoadedKeyRef = useRef('');
  const mountedRef = useRef(false);
  const loadTreeRef = useRef<
    | ((preferredUnitCode?: string, force?: boolean, keywordOverride?: string) => Promise<void>)
    | null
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
    await copyAdminText({
      value: unitCode,
    });
  }, []);

  const selectedUnitView = useMemo(
    () => selectedUnit ?? findUnitByCode(treeData, selectedUnitCode) ?? null,
    [locale, selectedUnit, selectedUnitCode, treeData],
  );

  const activeUnit = unitDraft ?? selectedUnitView;
  const isReadOnly = !canEditAdminSystemResources(runtimeContext?.tenantRole);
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
      }) as AdminSystemUnitRow[],
    [locale, treeData, treeKeyword],
  );
  const activeEditingUnitUserId = useMemo(
    () => Object.keys(unitUserDrafts)[0] ?? '',
    [locale, unitUserDrafts],
  );
  const hasTableDraft = Boolean(activeEditingUnitUserId);
  const hasUnsavedDraft = Boolean(unitDraft || hasTableDraft);
  const relationLocked = Boolean(unitDraft);
  const effectiveRelationTab = relationTab === 'pendingUsers' ? 'pendingUsers' : 'unitUsers';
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

  const pendingInviteDisabledCodes = useMemo(() => {
    const codes = new Set<string>();
    unitUsers.forEach((row) => {
      if (row.userCode) codes.add(row.userCode);
    });
    pendingRows.forEach((row) => {
      if (row.userCode) codes.add(row.userCode);
    });
    return Array.from(codes);
  }, [locale, pendingRows, unitUsers]);

  const hasInviteQueryFilters = useMemo(
    () => Object.values(inviteQueryFilters).some((item) => item.trim()),
    [locale, inviteQueryFilters],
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
    async (
      unitCode: string,
      fallback?: AdminSystemUnitRow | AdminSystemUnitEditingDraft | null,
      force = false,
    ) => {
      if (!unitCode) {
        setSelectedUnit(null);
        return;
      }
      const result = await readSystemUnitBootstrapInvokeCache(
        `${pageModuleRef.current.hostNamespace}::detail::${currentTopUnit}::${unitCode}`,
        () => invoke('detail', { record: { unitCode } }),
        !force,
      );
      if (!mountedRef.current) {
        return;
      }
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToLoadOrganizationDetails'));
        setSelectedUnit(
          (fallback as AdminSystemUnitRow | null) ?? findUnitByCode(treeData, unitCode) ?? null,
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
        const result = await readSystemUnitBootstrapInvokeCache(
          `${pageModuleRef.current.hostNamespace}::unitUsers::${currentTopUnit}::${requestKey}`,
          () =>
            invoke('list', {
              scope: 'unitUsers',
              record: { unitCode },
              query: {
                ...(nextFilters.userName.trim() ? { userName: nextFilters.userName.trim() } : {}),
              },
              page: {
                pageNo: nextPagination.current,
                pageSize: nextPagination.pageSize,
              },
            }),
          !force,
        );
        if (!mountedRef.current) {
          return;
        }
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
    [currentTopUnit, invoke, message, unitUserFilters, unitUserPagination],
  );

  const loadPendingUsers = useCallback(
    async (nextFilters = pendingFilters, nextPagination = pendingPagination, force = false) => {
      if (isReadOnly) {
        setPendingRows([]);
        setPendingTotal(0);
        return;
      }
      const requestKey = JSON.stringify({
        topUnit: currentTopUnit,
        unitCode: selectedUnitCode,
        filters: nextFilters,
        pagination: nextPagination,
      });
      if (
        !force &&
        (pendingLoadInFlightKeyRef.current === requestKey ||
          pendingLoadedKeyRef.current === requestKey)
      ) {
        return;
      }
      pendingLoadInFlightKeyRef.current = requestKey;
      setPendingLoading(true);
      try {
        const result = await invoke('list', {
          scope: 'pendingUsers',
          query: {
            ...(nextFilters.userName.trim() ? { userName: nextFilters.userName.trim() } : {}),
            ...(selectedUnitCode ? { unitCode: selectedUnitCode } : {}),
          },
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!mountedRef.current) {
          return;
        }
        if (!result.ok) {
          setPendingRows([]);
          setPendingTotal(0);
          void message.warning(result.reason ?? adminText('failedToLoadUnconfirmedUsers'));
          return;
        }
        const rows = normalizePendingUsers(result.data);
        setPendingRows(rows);
        setPendingTotal(extractTotal(result.data, rows.length));
        pendingLoadedKeyRef.current = requestKey;
      } finally {
        if (pendingLoadInFlightKeyRef.current === requestKey) {
          pendingLoadInFlightKeyRef.current = '';
        }
        setPendingLoading(false);
      }
    },
    [
      currentTopUnit,
      invoke,
      isReadOnly,
      message,
      pendingFilters,
      pendingPagination,
      selectedUnitCode,
    ],
  );

  const loadInviteQueryUsers = useCallback(
    async (nextFilters: typeof inviteQueryFilters = inviteQueryFilters) => {
      if (!selectedUnitView?.unitCode) {
        setInviteQueryUsers([]);
        return;
      }
      setInviteQueryLoading(true);
      try {
        if (!inviteQueryPageModule) {
          setInviteQueryUsers([]);
          void message.warning(adminText('userSearchIsUnavailable'));
          return;
        }
        const result = await invokeAdminHostAction(
          pluginContext,
          inviteQueryPageModule,
          'exactQueryUser',
          {
            query: nextFilters,
            page: { pageSize: -1 },
          },
        );
        if (!result.ok) {
          setInviteQueryUsers([]);
          void message.warning(result.reason ?? adminText('userSearchFailed'));
          return;
        }
        const rows = normalizeInviteQueryUsers(result.data);
        setInviteQueryUsers(rows);
      } finally {
        setInviteQueryLoading(false);
      }
    },
    [inviteQueryFilters, inviteQueryPageModule, message, pluginContext, selectedUnitView?.unitCode],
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
        loadUnitDetail(unitCode, nextRow ?? undefined, options?.forceReload),
        effectiveRelationTab === 'unitUsers' && !relationTabEditingUnit
          ? loadUnitUsers(unitCode, unitUserFilters, unitUserPagination, options?.forceReload)
          : Promise.resolve(),
      ]);
    },
    [
      effectiveRelationTab,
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
    async (preferredUnitCode?: string, force = false, keywordOverride?: string) => {
      const effectiveKeyword = keywordOverride ?? treeKeyword;
      const requestKey = JSON.stringify({
        hostNamespace: pageModuleRef.current.hostNamespace,
        keyword: effectiveKeyword.trim(),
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
        const result = await readSystemUnitBootstrapInvokeCache(
          `${requestKey}::tree`,
          () =>
            invoke('list', {
              page: { pageNo: 1, pageSize: -1 },
            }),
          !force,
        );
        if (!mountedRef.current) {
          return;
        }
        if (!result.ok) {
          void message.warning(result.reason ?? adminText('failedToLoadTheOrganizationTree'));
          setTreeData([]);
          setSelectedUnitCode('');
          setSelectedUnit(null);
          setUnitUsers([]);
          setUnitUsersTotal(0);
          setPendingRows([]);
          setPendingTotal(0);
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
          setPendingRows([]);
          setPendingTotal(0);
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
    [invoke, message, selectUnit, selectedUnitCode, treeKeyword],
  );

  loadTreeRef.current = loadTree;

  const reloadTree = useCallback(
    async (nextKeyword = treeKeyword, force = true) => {
      if (
        !ensureNoPendingDraft(
          adminText('saveOrCancelTheCurrentEditBeforeRefreshingTheOrganizationTree'),
        )
      ) {
        return;
      }
      await loadTree(selectedUnitCode, force, nextKeyword);
    },
    [ensureNoPendingDraft, loadTree, selectedUnitCode, treeKeyword],
  );

  const loadLdapDirectories = useCallback(async () => {
    if (isReadOnly) {
      setLdapRows([]);
      return;
    }
    if (!currentTopUnit) {
      void message.warning(adminText('topunitIsMissingSynchronizationDirectoriesCannotBeLoaded'));
      return;
    }
    setLdapLoading(true);
    try {
      const result = await invoke('listLdapDirectories', {
        record: { topUnit: currentTopUnit },
      });
      if (!result.ok) {
        setLdapRows([]);
        void message.warning(result.reason ?? adminText('failedToLoadSynchronizationDirectories'));
        return;
      }
      setLdapRows(normalizeLdapDirectories(result.data));
    } finally {
      setLdapLoading(false);
    }
  }, [currentTopUnit, invoke, isReadOnly, message]);

  const openLdapModal = useCallback(() => {
    setLdapModalOpen(true);
    void loadLdapDirectories();
  }, [loadLdapDirectories]);

  const closeLdapDirectoryModal = useCallback(() => {
    setLdapDirectoryModalOpen(false);
    setLdapEditingRow(null);
    ldapForm.resetFields();
  }, [ldapForm]);

  const openCreateLdapDirectory = useCallback(() => {
    setLdapEditingRow(null);
    ldapForm.setFieldsValue({
      directoryType: 'LDAP',
      canLogin: true,
    });
    setLdapDirectoryModalOpen(true);
  }, [ldapForm]);

  const openEditLdapDirectory = useCallback(
    (row: AdminSystemUnitLdapDirectoryRow) => {
      setLdapEditingRow(row);
      ldapForm.setFieldsValue({
        directoryName: row.directoryName,
        directoryType: row.directoryType || 'LDAP',
        userName: row.userName,
        userPwd: row.userPwd,
        directoryUrl: row.directoryUrl,
        defaultStation: row.defaultStation,
        defaultRank: row.defaultRank,
        defaultUserRole: row.defaultUserRole,
        extProps: stringifyLdapExtProps(row.extProps),
        canLogin: normalizeLdapCanLogin(row.canLogin),
      });
      setLdapDirectoryModalOpen(true);
    },
    [ldapForm],
  );

  const saveLdapDirectory = useCallback(async () => {
    if (!currentTopUnit || ldapDirectorySaving) return;
    const values = await ldapForm.validateFields();
    const extPropsText = values.extProps?.trim() ?? '';
    let extProps: unknown = undefined;
    if (extPropsText) {
      try {
        extProps = JSON.parse(extPropsText);
      } catch {
        void message.warning(adminText('extendedParametersMustBeValidJson'));
        return;
      }
    }
    setLdapDirectorySaving(true);
    try {
      const record = {
        ...(ldapEditingRow?.raw ?? {}),
        ...values,
        topUnit: currentTopUnit,
        ...(ldapEditingRow?.directoryId ? { directoryId: ldapEditingRow.directoryId } : {}),
        ...(extPropsText ? { extProps } : { extProps: undefined }),
      };
      const result = await invoke(ldapEditingRow ? 'updateLdapDirectory' : 'createLdapDirectory', {
        record,
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToSaveTheSynchronizationDirectory'));
        return;
      }
      void message.success(result.reason ?? adminText('synchronizationDirectorySaved'));
      closeLdapDirectoryModal();
      await loadLdapDirectories();
    } finally {
      setLdapDirectorySaving(false);
    }
  }, [
    closeLdapDirectoryModal,
    currentTopUnit,
    invoke,
    ldapDirectorySaving,
    ldapEditingRow,
    ldapForm,
    loadLdapDirectories,
    message,
  ]);

  const removeLdapDirectory = useCallback(
    async (row: AdminSystemUnitLdapDirectoryRow) => {
      const directoryId = String(row.directoryId ?? row.id ?? '');
      if (!directoryId) return;
      const result = await invoke('deleteLdapDirectory', {
        record: { directoryId },
      });
      if (!result.ok) {
        void message.warning(
          result.reason ?? adminText('failedToDeleteTheSynchronizationDirectory'),
        );
        return;
      }
      void message.success(result.reason ?? adminText('synchronizationDirectoryDeleted'));
      await loadLdapDirectories();
    },
    [invoke, loadLdapDirectories, message],
  );

  const syncLdapDirectory = useCallback(
    async (row: AdminSystemUnitLdapDirectoryRow) => {
      const directoryId = String(row.directoryId ?? row.id ?? '');
      if (!directoryId) return;
      setLdapSyncingId(directoryId);
      try {
        const result = await invoke('syncLdapDirectory', {
          record: { directoryId },
        });
        if (!result.ok) {
          void message.warning(result.reason ?? adminText('synchronizationFailed'));
          return;
        }
        void message.success(result.reason ?? adminText('synchronized2'));
        await loadTree(selectedUnitCode, true);
      } finally {
        setLdapSyncingId('');
      }
    },
    [invoke, loadTree, message, selectedUnitCode],
  );

  const openCreateUnit = useCallback(
    (parent?: AdminSystemUnitRow | null) => {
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
    (unit: AdminSystemUnitRow) => {
      if (
        !ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeEditingAnOrganization'))
      ) {
        return;
      }
      setRelationTab('basicInfo');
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
    async (unit: AdminSystemUnitRow) => {
      if (!unit.unitCode) return;
      if (
        !ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeDeletingAnOrganization'))
      ) {
        return;
      }
      const result = await invoke('delete', {
        record: {
          unitCode: unit.unitCode,
        },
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
    [currentTopUnit, hasUnsavedDraft, invoke, loadTree, message, selectedUnitCode, treeData],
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

  const applyPendingFilters = useCallback(() => {
    const nextFilters = pendingFiltersDraft;
    const nextPagination = {
      ...INITIAL_RELATION_PAGINATION,
      pageSize: pendingPagination.pageSize,
    };
    setPendingFilters(nextFilters);
    setPendingPagination(nextPagination);
    void loadPendingUsers(nextFilters, nextPagination, true);
  }, [loadPendingUsers, pendingFiltersDraft, pendingPagination.pageSize]);

  const resetPendingFilters = useCallback(() => {
    setPendingFiltersDraft(EMPTY_RELATION_FILTERS);
    setPendingFilters(EMPTY_RELATION_FILTERS);
    setPendingPagination(INITIAL_RELATION_PAGINATION);
    void loadPendingUsers(EMPTY_RELATION_FILTERS, INITIAL_RELATION_PAGINATION, true);
  }, [loadPendingUsers]);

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
    (row: AdminSystemUnitUserRow) => {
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
    (row: AdminSystemUnitUserRow, patch: Partial<AdminSystemUnitUserRow>) => {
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

  const cancelUnitUserDraft = useCallback((row: AdminSystemUnitUserRow) => {
    setUnitUserDrafts((previous) => {
      const next = { ...previous };
      delete next[row.id];
      return next;
    });
  }, []);

  const saveUnitUser = useCallback(
    async (row: AdminSystemUnitUserRow) => {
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
    async (row: AdminSystemUnitUserRow) => {
      if (!row.userUnitId || !selectedUnitView?.unitCode) return;
      const result = await invoke('delete', {
        scope: 'unitUsers',
        record: {
          userUnitId: row.userUnitId,
        },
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

  const openCreatePendingInvite = useCallback(() => {
    if (!selectedUnitView?.unitCode) {
      void message.warning(adminText('selectAnOrganization'));
      return;
    }
    if (!ensureNoPendingDraft(adminText('saveOrCancelTheCurrentEditBeforeInvitingUsers'))) {
      return;
    }
    setInviteQueryFiltersDraft(EMPTY_INVITE_QUERY_FILTERS);
    setInviteQueryFilters(EMPTY_INVITE_QUERY_FILTERS);
    setInviteTargetUser(null);
    inviteForm.resetFields();
    setInviteQueryModalOpen(true);
  }, [ensureNoPendingDraft, inviteForm, loadInviteQueryUsers, message, selectedUnitView?.unitCode]);

  const applyInviteQueryFilters = useCallback(() => {
    const hasKeyword = Object.values(inviteQueryFiltersDraft).some((item) => item.trim());
    if (!hasKeyword) {
      void message.warning(adminText('enterAtLeastOneSearchCriterion'));
      return;
    }
    setInviteQueryFilters(inviteQueryFiltersDraft);
    void loadInviteQueryUsers(inviteQueryFiltersDraft);
  }, [inviteQueryFiltersDraft, loadInviteQueryUsers, message]);

  const resetInviteQueryFilters = useCallback(() => {
    setInviteQueryFiltersDraft(EMPTY_INVITE_QUERY_FILTERS);
    setInviteQueryFilters(EMPTY_INVITE_QUERY_FILTERS);
    setInviteQueryUsers([]);
  }, []);

  const openInviteFormForUser = useCallback(
    (row: AdminSystemUnitInviteQueryRow) => {
      setInviteTargetUser(row);
      inviteForm.setFieldsValue({
        userCode: row.userCode,
        userStation: undefined,
        userRank: undefined,
      });
      setInviteModalOpen(true);
    },
    [inviteForm],
  );

  const closeInviteQueryModal = useCallback(() => {
    if (inviteSaving) return;
    setInviteQueryModalOpen(false);
    setInviteQueryFiltersDraft(EMPTY_INVITE_QUERY_FILTERS);
    setInviteQueryFilters(EMPTY_INVITE_QUERY_FILTERS);
  }, [inviteSaving]);

  const closeInviteModal = useCallback(() => {
    if (inviteSaving) return;
    setInviteModalOpen(false);
    setInviteTargetUser(null);
    inviteForm.resetFields();
  }, [inviteForm, inviteSaving]);

  const saveInviteModal = useCallback(async () => {
    if (!selectedUnitView?.unitCode) {
      void message.warning(adminText('selectAnOrganization'));
      return;
    }
    const values = await inviteForm.validateFields();
    const userCode = inviteTargetUser?.userCode || values.userCode?.trim() || '';
    if (!userCode) {
      void message.warning(adminText('selectUsers2'));
      return;
    }
    setInviteSaving(true);
    try {
      const payload = buildPendingInvitePayload(currentTopUnit, selectedUnitView, {
        ...values,
        userCode,
      });
      const result = await invoke('create', {
        scope: 'pendingUsers',
        record: payload,
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToInviteTheUser'));
        return;
      }
      setInviteModalOpen(false);
      setInviteQueryModalOpen(false);
      setInviteTargetUser(null);
      inviteForm.resetFields();
      void message.success(result.reason ?? adminText('invitationSent'));
      await loadPendingUsers(pendingFilters, pendingPagination, true);
    } finally {
      setInviteSaving(false);
    }
  }, [
    currentTopUnit,
    inviteForm,
    invoke,
    loadPendingUsers,
    message,
    pendingFilters,
    pendingPagination,
    selectedUnitView,
    inviteTargetUser?.userCode,
  ]);

  const revokePendingInvite = useCallback(
    async (row: AdminSystemUnitPendingRow) => {
      if (!row.userCode) return;
      const result = await invoke('delete', {
        scope: 'pendingUsers',
        record: {
          userCode: row.userCode,
          unitCode: row.unitCode || selectedUnitCode || '',
        },
      });
      if (!result.ok) {
        void message.warning(result.reason ?? adminText('failedToWithdrawTheInvitation'));
        return;
      }
      void message.success(result.reason ?? adminText('invitationWithdrawn'));
      await loadPendingUsers(pendingFilters, pendingPagination, true);
    },
    [invoke, loadPendingUsers, message, pendingFilters, pendingPagination, selectedUnitCode],
  );

  const handleRelationTabChange = useCallback(
    (nextKey: string) => {
      if (hasTableDraft) {
        void message.warning(adminText('saveOrCancelTheCurrentTableEditFirst'));
        return;
      }
      if (unitSaving) {
        void message.warning(adminText('theOrganizationIsBeingSavedWaitBeforeSwitching'));
        return;
      }
      if (unitDraft) {
        cancelUnitDraft();
      }
      setRelationTab(nextKey as RelationTabKey);
    },
    [cancelUnitDraft, hasTableDraft, message, unitDraft, unitSaving],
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
    pendingLoadInFlightKeyRef.current = '';
    pendingLoadedKeyRef.current = '';
    setTreeKeyword(EMPTY_TREE_FILTER);
    setUnitDraft(null);
    setUnitUserDrafts({});
    void loadTreeRef.current?.();
  }, [pageModule.hostNamespace, pageModule.viewId]);

  useEffect(() => {
    if (relationTabEditingUnit) {
      return;
    }
    if (effectiveRelationTab === 'unitUsers') {
      if (!selectedUnitCode) {
        setUnitUsers([]);
        setUnitUsersTotal(0);
        return;
      }
      void loadUnitUsers(selectedUnitCode, unitUserFilters, unitUserPagination);
      return;
    }
    if (effectiveRelationTab === 'pendingUsers') {
      if (isReadOnly) {
        setPendingRows([]);
        setPendingTotal(0);
        return;
      }
      void loadPendingUsers(pendingFilters, pendingPagination);
    }
  }, [
    effectiveRelationTab,
    isReadOnly,
    loadPendingUsers,
    loadUnitUsers,
    pendingFilters,
    pendingPagination,
    relationTabEditingUnit,
    selectedUnitCode,
    unitUserFilters,
    unitUserPagination,
  ]);

  const unitTreeHeaderColumns = useMemo<TableColumnsType<AdminSystemUnitRow>>(
    () => [
      { title: adminText('organizationName'), key: 'unitName' },
      { title: adminText('code'), key: 'unitCode', width: 100 },
      { title: adminText('status'), key: 'unitStatus', width: 70 },
      ...(isReadOnly ? [] : [{ title: adminText('operations'), key: 'actions', width: 70 }]),
    ],
    [locale, isReadOnly],
  );

  const unitUserColumns = useMemo<TableColumnsType<AdminSystemUnitUserRow>>(
    () => [
      {
        title: adminText('userName'),
        dataIndex: 'userName',
        key: 'userName',
        ellipsis: true,
        render: (_value, row) => {
          const draft = unitUserDrafts[row.id] ?? row;
          const isEditing = Boolean(unitUserDrafts[row.id]);
          const isNew = !row.userUnitId && row.id.startsWith('system-unit-user-new-');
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
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'actions',
              width: 70,
              className: 'admin-table__actions-cell',
              render: (_value: unknown, row: AdminSystemUnitUserRow) => {
                const isEditing = Boolean(unitUserDrafts[row.id]);
                const rowLocked =
                  relationLocked || (Boolean(activeEditingUnitUserId) && !isEditing);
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
          ]),
    ],
    [
      locale,
      activeEditingUnitUserId,
      isReadOnly,
      openEditUnitUser,
      currentTopUnit,
      pageModule,
      pluginContext,
      relationLocked,
      removeUnitUser,
      saveUnitUser,
      unitUserDisabledCodes,
      unitUserDrafts,
      updateUnitUserDraft,
      cancelUnitUserDraft,
    ],
  );

  const pendingColumns = useMemo<TableColumnsType<AdminSystemUnitPendingRow>>(
    () => [
      {
        title: adminText('userName'),
        dataIndex: 'userName',
        key: 'userName',
        ellipsis: true,
        render: (_value, row) => {
          return (
            <span className="admin-list-code-cell">
              <span className="admin-list-code-text">
                {row.userName || row.loginName || row.userCode || '-'}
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
          return row.loginName || '-';
        },
      },
      {
        title: adminText('organization'),
        dataIndex: 'unitName',
        key: 'unitName',
        ellipsis: true,
        render: (_value, row) => {
          return row.unitName || row.unitCode || '-';
        },
      },
      {
        title: adminText('station'),
        dataIndex: 'userStationText',
        key: 'userStationText',
        ellipsis: true,
        render: (_value, row) => {
          return row.userStationText || '-';
        },
      },
      {
        title: adminText('jobTitle'),
        dataIndex: 'userRankText',
        key: 'userRankText',
        ellipsis: true,
        render: (_value, row) => {
          return row.userRankText || '-';
        },
      },
      {
        title: adminText('status'),
        dataIndex: 'applyState',
        key: 'applyState',
        width: 96,
        align: 'center',
        render: (_value, row) => {
          const status = formatApplyState(row.applyState);
          return <Tag color={status.color}>{status.text}</Tag>;
        },
      },
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'actions',
              width: 50,
              className: 'admin-table__actions-cell',
              render: (_value: unknown, row: AdminSystemUnitPendingRow) => {
                const isRejected = row.applyState === 'R';
                const rowLocked = relationLocked;
                return (
                  <span className="admin-table__actions">
                    <Tooltip
                      title={
                        isRejected
                          ? adminText('thisInvitationHasBeenRejected')
                          : adminText('withdrawInvitation')
                      }
                    >
                      <span>
                        <Popconfirm
                          title={adminText('withdrawUserInvitationConfirm', {
                            name: row.userName || row.userCode || '',
                          })}
                          disabled={rowLocked || isRejected}
                          onConfirm={() => void revokePendingInvite(row)}
                        >
                          <Button
                            size="small"
                            danger
                            className="admin-icon-button admin-icon-button--danger"
                            icon={<Undo2 size={14} />}
                            disabled={rowLocked || isRejected}
                          />
                        </Popconfirm>
                      </span>
                    </Tooltip>
                  </span>
                );
              },
            },
          ]),
    ],
    [locale, isReadOnly, relationLocked, revokePendingInvite],
  );

  const inviteQueryColumns = useMemo<TableColumnsType<AdminSystemUnitInviteQueryRow>>(
    () => [
      {
        title: adminText('userName'),
        dataIndex: 'userName',
        key: 'userName',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('loginName'),
        dataIndex: 'loginName',
        key: 'loginName',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('phone'),
        dataIndex: 'phoneNumber',
        key: 'phoneNumber',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('email'),
        dataIndex: 'emailId',
        key: 'emailId',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'actions',
              width: 70,
              className: 'admin-table__actions-cell',
              render: (_value: unknown, row: AdminSystemUnitInviteQueryRow) => {
                const invited = pendingInviteDisabledCodes.includes(row.userCode);
                return invited ? (
                  <Tag color="green">{adminText('invited')}</Tag>
                ) : (
                  <Tooltip title={adminText('inviteUsers')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Send size={14} />}
                      onClick={() => openInviteFormForUser(row)}
                    />
                  </Tooltip>
                );
              },
            },
          ]),
    ],
    [locale, isReadOnly, openInviteFormForUser, pendingInviteDisabledCodes],
  );

  const ldapColumns = useMemo<TableColumnsType<AdminSystemUnitLdapDirectoryRow>>(
    () => [
      {
        title: adminText('name'),
        dataIndex: 'directoryName',
        key: 'directoryName',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('directoryAddress'),
        dataIndex: 'directoryUrl',
        key: 'directoryUrl',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      ...(isReadOnly
        ? []
        : [
            {
              title: adminText('operations'),
              key: 'actions',
              width: 100,
              className: 'admin-table__actions-cell',
              render: (_value: unknown, row: AdminSystemUnitLdapDirectoryRow) => {
                const directoryId = String(row.directoryId ?? row.id ?? '');
                const syncing = Boolean(directoryId) && ldapSyncingId === directoryId;
                return (
                  <span className="admin-table__actions">
                    <Tooltip title={adminText('modify')}>
                      <Button
                        size="small"
                        className="admin-icon-button"
                        icon={<Pencil size={14} />}
                        onClick={() => openEditLdapDirectory(row)}
                      />
                    </Tooltip>
                    <Tooltip title={adminText('synchronize')}>
                      <Popconfirm
                        title={adminText('syncDirectoryConfirm', {
                          name: row.directoryName || directoryId,
                        })}
                        onConfirm={() => void syncLdapDirectory(row)}
                      >
                        <Button
                          size="small"
                          className="admin-icon-button"
                          icon={<RefreshCw size={14} />}
                          loading={syncing}
                          disabled={!directoryId}
                        />
                      </Popconfirm>
                    </Tooltip>
                    <Tooltip title={adminText('delete')}>
                      <Popconfirm
                        title={adminText('deleteNamedItem', {
                          name: row.directoryName || directoryId,
                        })}
                        onConfirm={() => void removeLdapDirectory(row)}
                      >
                        <Button
                          size="small"
                          danger
                          className="admin-icon-button admin-icon-button--danger"
                          icon={<Trash2 size={14} />}
                          disabled={!directoryId}
                        />
                      </Popconfirm>
                    </Tooltip>
                  </span>
                );
              },
            },
          ]),
    ],
    [
      locale,
      isReadOnly,
      ldapSyncingId,
      openEditLdapDirectory,
      removeLdapDirectory,
      syncLdapDirectory,
    ],
  );

  const relationTabExtraContent = useMemo(() => {
    if (
      (effectiveRelationTab !== 'unitUsers' && effectiveRelationTab !== 'pendingUsers') ||
      relationTabEditingUnit ||
      isReadOnly
    ) {
      return null;
    }
    return (
      <div className="admin-menu-tools">
        <Tooltip title={adminText('inviteUsers')}>
          <Button
            size="small"
            className="admin-icon-button"
            icon={<UserPlus size={14} />}
            disabled={!selectedUnitView?.unitCode || hasUnsavedDraft}
            onClick={openCreatePendingInvite}
          />
        </Tooltip>
        {effectiveRelationTab === 'unitUsers' ? (
          <Tooltip title={adminText('addOrganizationMember')}>
            <Button
              size="small"
              className="admin-icon-button"
              icon={<Plus size={14} />}
              disabled={!selectedUnitView?.unitCode || hasUnsavedDraft}
              onClick={openCreateUnitUser}
            />
          </Tooltip>
        ) : null}
      </div>
    );
  }, [
    locale,
    effectiveRelationTab,
    hasUnsavedDraft,
    isReadOnly,
    openCreatePendingInvite,
    openCreateUnitUser,
    relationTabEditingUnit,
    selectedUnitView?.unitCode,
  ]);

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('systemUnit')}</span>
            {isReadOnly ? null : (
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
                <Tooltip title={adminText('synchronizeUsersAndOrganizations')}>
                  <Button
                    size="small"
                    className="admin-icon-button"
                    icon={<CloudSync size={14} />}
                    disabled={!currentTopUnit}
                    onClick={openLdapModal}
                  />
                </Tooltip>
              </div>
            )}
          </div>

          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder={adminText('enterOrganizationNameOrCode')}
              value={treeKeyword}
              onChange={(event) => setTreeKeyword(getAdminInputEventValue(event))}
              onPressEnter={() => void reloadTree(treeKeyword, true)}
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={() => void reloadTree(treeKeyword, true)}
                disabled={treeLoading}
              >
                {adminText('search')}
              </Button>
              <Button
                size="small"
                icon={<RefreshCw size={14} />}
                onClick={() => {
                  setTreeKeyword('');
                  void reloadTree('', true);
                }}
                disabled={treeLoading}
              >
                {adminText('reset')}
              </Button>
            </div>
          </div>

          <AdminTreeBlock<AdminSystemUnitRow>
            columns={unitTreeHeaderColumns}
            rowKey="unitCode"
            loading={treeLoading}
            treeData={filteredTree}
            draggable={!isReadOnly && !treeKeyword.trim()}
            selectedKeys={selectedUnitCode ? [selectedUnitCode] : []}
            onDrop={isReadOnly ? undefined : (info) => void handleDrop(info)}
            onSelect={(_, info) =>
              void selectUnit(String((info.node as unknown as AdminSystemUnitRow).unitCode ?? ''))
            }
            titleRender={(node) => {
              const row = node as AdminSystemUnitRow;
              const hasChildren = Array.isArray(row.children) && row.children.length > 0;
              return (
                <UnitTreeTitle
                  node={row}
                  selected={row.unitCode === selectedUnitCode}
                  hasChildren={hasChildren}
                  readOnly={isReadOnly}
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
              {isReadOnly ? null : unitDraft ? (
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
                <>
                  <Tooltip title={adminText('editOrganization')}>
                    <Button
                      size="small"
                      className="admin-icon-button"
                      icon={<Pencil size={14} />}
                      disabled={!selectedUnitView}
                      onClick={() =>
                        selectedUnitView ? openEditUnit(selectedUnitView) : undefined
                      }
                    />
                  </Tooltip>
                </>
              )}
            </div>
          </div>

          {activeUnit ? (
            <div className="admin-detail-content">
              <Form
                form={unitForm}
                layout="vertical"
                className={`admin-form--compact${unitDraft ? '' : ' admin-form--readonly'}`}
                onValuesChange={(_changedValues, allValues: AdminSystemUnitFormValues) => {
                  if (!unitDraft) return;
                  setUnitDraft((previous) =>
                    previous ? mergeUnitDraftFromForm(previous, allValues) : previous,
                  );
                }}
              >
                <div className="admin-form__grid">
                  <div className="admin-form__grid__cols__4">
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
                    <Form.Item
                      name="unitDesc"
                      label={adminText('description')}
                      className="admin-form--compact__span-2"
                    >
                      <Input.TextArea
                        rows={2}
                        className={`admin-form__control admin-form__control--textarea${unitDraft ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterADescription')}
                        readOnly={!unitDraft}
                      />
                    </Form.Item>
                    {activeUnit.unitWord ? (
                      <Form.Item label={adminText('ldapIdentifier')}>
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={activeUnit.unitWord}
                          readOnly
                        />
                      </Form.Item>
                    ) : null}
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
              <Tabs
                activeKey={effectiveRelationTab}
                destroyOnHidden={false}
                onChange={handleRelationTabChange}
                tabBarExtraContent={relationTabExtraContent}
                items={[
                  {
                    key: 'unitUsers',
                    label: adminText('organizationMembers'),
                    children: relationTabEditingUnit ? (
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
                              setUnitUserFiltersDraft({
                                userName: getAdminInputEventValue(event),
                              })
                            }
                            onPressEnter={() => applyUnitUserFilters()}
                          />
                          <div className="admin-params__actions">
                            <Button
                              size="small"
                              className="admin-icon-button"
                              icon={<Search size={14} />}
                              disabled={relationLocked || Boolean(activeEditingUnitUserId)}
                              onClick={applyUnitUserFilters}
                            >
                              {adminText('search')}
                            </Button>
                            <Button
                              size="small"
                              className="admin-icon-button"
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
                            <Table<AdminSystemUnitUserRow>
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
                    ),
                  },
                  {
                    key: 'pendingUsers',
                    label: adminText('tenantInvitations'),
                    children: (
                      <>
                        <div className="admin-params-list">
                          <Input
                            allowClear
                            size="small"
                            placeholder={adminText('searchUserName')}
                            value={pendingFiltersDraft.userName}
                            disabled={relationLocked}
                            onChange={(event) =>
                              setPendingFiltersDraft({
                                userName: getAdminInputEventValue(event),
                              })
                            }
                            onPressEnter={() => applyPendingFilters()}
                          />
                          <div className="admin-params__actions">
                            <Button
                              size="small"
                              className="admin-icon-button"
                              icon={<Search size={14} />}
                              disabled={relationLocked}
                              onClick={applyPendingFilters}
                            >
                              {adminText('search')}
                            </Button>
                            <Button
                              size="small"
                              className="admin-icon-button"
                              icon={<RotateCcw size={14} />}
                              disabled={relationLocked}
                              onClick={resetPendingFilters}
                            >
                              {adminText('reset')}
                            </Button>
                          </div>
                        </div>

                        <AdminPaginatedBlock
                          paginationState={pendingPagination}
                          total={pendingTotal}
                          onPageChange={(nextPagination) => {
                            setPendingPagination(nextPagination);
                            void loadPendingUsers(pendingFilters, nextPagination, true);
                          }}
                        >
                          {(paginationConfig) => (
                            <Table<AdminSystemUnitPendingRow>
                              className="admin-table--compact"
                              size="small"
                              rowKey="id"
                              columns={pendingColumns}
                              dataSource={pendingRows}
                              loading={pendingLoading}
                              pagination={paginationConfig}
                              tableLayout="fixed"
                              scroll={{ y: '100%' }}
                              locale={{
                                emptyText: pendingLoading
                                  ? adminText('loading')
                                  : adminText('noTenantInvitations'),
                              }}
                            />
                          )}
                        </AdminPaginatedBlock>
                      </>
                    ),
                  },
                ]}
              />
            </div>
          ) : (
            <Empty className="admin-empty" />
          )}
        </section>
      </ResizableSplitPane>
      <Modal
        centered
        title={adminText('synchronizeUsersAndOrganizations')}
        open={ldapModalOpen}
        width={700}
        footer={null}
        onCancel={() => setLdapModalOpen(false)}
      >
        {isReadOnly ? null : (
          <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <Tooltip title={adminText('newSynchronizationDirectory')}>
              <Button
                size="small"
                type="primary"
                className="admin-icon-button"
                icon={<Plus size={14} />}
                onClick={openCreateLdapDirectory}
              />
            </Tooltip>
          </div>
        )}
        <Table<AdminSystemUnitLdapDirectoryRow>
          className="admin-table--compact"
          size="small"
          rowKey="id"
          columns={ldapColumns}
          dataSource={ldapRows}
          loading={ldapLoading}
          pagination={false}
          tableLayout="fixed"
          locale={{
            emptyText: ldapLoading
              ? adminText('loading')
              : adminText('noSynchronizationDirectories'),
          }}
        />
      </Modal>
      <Modal
        title={adminText('syncDirectoryTitle', {
          action: ldapEditingRow ? adminText('modify') : adminText('new'),
        })}
        open={ldapDirectoryModalOpen}
        centered
        width={800}
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={ldapDirectorySaving}
        onOk={() => void saveLdapDirectory()}
        onCancel={closeLdapDirectoryModal}
        okText={adminText('save')}
        cancelText={adminText('cancel')}
      >
        <Form<AdminSystemUnitLdapDirectoryFormValues>
          form={ldapForm}
          labelCol={{ span: 6 }}
          className="admin-modal-form admin-modal-form--two-column"
        >
          <Form.Item
            name="directoryName"
            label={adminText('directoryName')}
            rules={[{ required: true, message: adminText('enterDirectoryName') }]}
          >
            <Input placeholder={adminText('enterDirectoryName')} />
          </Form.Item>
          <Form.Item
            name="directoryType"
            label={adminText('directoryType')}
            rules={[{ required: true, message: adminText('selectDirectoryType') }]}
          >
            <Select
              options={[{ value: 'LDAP', label: 'LDAP' }]}
              placeholder={adminText('selectDirectoryType')}
            />
          </Form.Item>
          <Form.Item name="userName" label={adminText('username')}>
            <Input placeholder={adminText('enterAUsername')} />
          </Form.Item>
          <Form.Item name="userPwd" label={adminText('password')}>
            <Input.Password placeholder={adminText('enterAPassword')} />
          </Form.Item>
          <Form.Item name="directoryUrl" label={adminText('directoryAddress')}>
            <Input placeholder={adminText('enterADirectoryAddress')} />
          </Form.Item>
          <Form.Item name="defaultStation" label={adminText('defaultPosition')}>
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="ST"
              placeholder={adminText('selectADefaultPosition')}
            />
          </Form.Item>
          <Form.Item name="defaultRank" label={adminText('defaultJobTitle')}>
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RT"
              placeholder={adminText('selectADefaultJobTitle')}
            />
          </Form.Item>
          <Form.Item name="defaultUserRole" label={adminText('defaultRole')}>
            <AdminRolesBlock
              pluginContext={pluginContext}
              placeholder={adminText('selectADefaultRole')}
            />
          </Form.Item>
          <Form.Item name="canLogin" label={adminText('allowSignIn')} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item
            name="extProps"
            label={adminText('extendedParameters')}
            labelCol={{ span: 3 }}
            className="admin-modal-form__span-2"
          >
            <Input.TextArea rows={8} placeholder={adminText('enterExtendedJsonParameters')} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        centered
        title={adminText('searchAndInviteUsers')}
        open={inviteQueryModalOpen}
        width={960}
        footer={null}
        onCancel={closeInviteQueryModal}
      >
        <div className="admin-params-list">
          <Input
            allowClear
            size="small"
            placeholder={adminText('searchUserName')}
            value={inviteQueryFiltersDraft.userName}
            onChange={(event) =>
              setInviteQueryFiltersDraft((previous) => ({
                ...previous,
                userName: getAdminInputEventValue(event),
              }))
            }
            onPressEnter={() => applyInviteQueryFilters()}
          />
          <Input
            allowClear
            size="small"
            placeholder={adminText('searchLoginName')}
            value={inviteQueryFiltersDraft.loginName}
            onChange={(event) =>
              setInviteQueryFiltersDraft((previous) => ({
                ...previous,
                loginName: getAdminInputEventValue(event),
              }))
            }
            onPressEnter={() => applyInviteQueryFilters()}
          />
          <Input
            allowClear
            size="small"
            placeholder={adminText('searchPhone')}
            value={inviteQueryFiltersDraft.phoneNumber}
            onChange={(event) =>
              setInviteQueryFiltersDraft((previous) => ({
                ...previous,
                phoneNumber: getAdminInputEventValue(event),
              }))
            }
            onPressEnter={() => applyInviteQueryFilters()}
          />
          <Input
            allowClear
            size="small"
            placeholder={adminText('searchByEmail')}
            value={inviteQueryFiltersDraft.emailId}
            onChange={(event) =>
              setInviteQueryFiltersDraft((previous) => ({
                ...previous,
                emailId: getAdminInputEventValue(event),
              }))
            }
            onPressEnter={() => applyInviteQueryFilters()}
          />
          <div className="admin-params__actions">
            <Button
              size="small"
              className="admin-icon-button"
              icon={<Search size={14} />}
              onClick={applyInviteQueryFilters}
            >
              {adminText('search')}
            </Button>
            <Button
              size="small"
              className="admin-icon-button"
              icon={<RotateCcw size={14} />}
              onClick={resetInviteQueryFilters}
            >
              {adminText('reset')}
            </Button>
          </div>
        </div>
        <Table<AdminSystemUnitInviteQueryRow>
          className="admin-table--compact"
          size="small"
          rowKey="id"
          columns={inviteQueryColumns}
          dataSource={inviteQueryUsers}
          loading={inviteQueryLoading}
          pagination={false}
          tableLayout="fixed"
          scroll={{ y: 360 }}
          locale={{
            emptyText: inviteQueryLoading
              ? adminText('loading')
              : hasInviteQueryFilters
                ? adminText('noMatchingUsers')
                : adminText('enterAtLeastOneSearchCriterionBeforeSearchingForUsers'),
          }}
        />
      </Modal>
      <Modal
        title={adminText('inviteUsers')}
        open={inviteModalOpen}
        centered
        mask={{ closable: false }}
        destroyOnHidden
        confirmLoading={inviteSaving}
        onOk={() => void saveInviteModal()}
        onCancel={closeInviteModal}
        okText={adminText('invite')}
        cancelText={adminText('cancel')}
      >
        <Form<AdminSystemUnitInviteFormValues>
          form={inviteForm}
          labelCol={{ span: 3 }}
          className="admin-modal-form"
        >
          <Form.Item label={adminText('organization')}>
            <Input
              className="admin-form__control admin-form__control--input admin-form__control--readonly"
              value={selectedUnitView?.unitName || selectedUnitView?.unitCode || '-'}
              readOnly
            />
          </Form.Item>
          <Form.Item label={adminText('user')}>
            <Input
              className="admin-form__control admin-form__control--input admin-form__control--readonly"
              value={
                inviteTargetUser
                  ? `${inviteTargetUser.userName || inviteTargetUser.userCode}（${
                      inviteTargetUser.loginName || inviteTargetUser.userCode
                    }）`
                  : '-'
              }
              readOnly
            />
          </Form.Item>
          <Form.Item
            name="userStation"
            label={adminText('station')}
            rules={[{ required: true, message: adminText('selectAPosition2') }]}
          >
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="ST"
              placeholder={adminText('selectAPosition2')}
              className="admin-form__control admin-form__control--select"
            />
          </Form.Item>
          <Form.Item
            name="userRank"
            label={adminText('jobTitle')}
            rules={[{ required: true, message: adminText('selectAJobTitle2') }]}
          >
            <AdminDictsBlock
              pluginContext={pluginContext}
              catalogCode="RT"
              placeholder={adminText('selectAJobTitle2')}
              className="admin-form__control admin-form__control--select"
            />
          </Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
