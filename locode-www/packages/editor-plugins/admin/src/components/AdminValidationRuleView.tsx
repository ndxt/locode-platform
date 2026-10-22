import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
import {
  App,
  Button,
  Form,
  Input,
  Popconfirm,
  Select,
  Table,
  Tooltip,
  type TableColumnsType,
} from 'antd';
import { ExpressionContent } from '@shenbi/expression-tools';
import { Check, Copy, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { canEditAdminSystemResources } from '../admin-permissions';
import { AdminDictsBlock } from '../block/AdminDictsBlock';
import { copyAdminText, getAdminCopyTooltip, getAdminInputEventValue } from '../admin-utils';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import type {
  AdminHostAction,
  AdminValidationRuleDraft,
  AdminValidationRuleFormValues,
  AdminValidationRuleFilters,
  AdminValidationRuleEditingDraft,
  AdminValidationRuleParameter,
  AdminValidationRuleRow,
  AdminValidationRuleViewProps,
  AdminListPaginationState,
} from '../types';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';

const EMPTY_FILTERS: AdminValidationRuleFilters = {
  ruleName: '',
  ruleType: '',
};
const DEFAULT_PAGE_SIZE = 20;
const INITIAL_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

const RULE_TYPE_LABELS: Record<string, string> = {
  get yw() {
    return adminText('businessType');
  },
  get sz() {
    return adminText('numericValidation');
  },
  get sc() {
    return adminText('stringValidation');
  },
  get rl() {
    return adminText('fieldRelationships');
  },
  get qt() {
    return adminText('otherCategories');
  },
};

const RULE_TYPE_OPTIONS = ['yw', 'sz', 'sc', 'rl', 'qt'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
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
  if (!isRecord(value)) return fallback;
  if (typeof value.total === 'number') return value.total;
  const pageDesc = isRecord(value.pageDesc) ? value.pageDesc : undefined;
  const total = pageDesc?.totalRows ?? pageDesc?.total ?? value.totalRows ?? value.rowCount;
  return typeof total === 'number' && Number.isFinite(total) ? total : fallback;
}

function normalizeParams(
  ruleParamDesc: AdminValidationRuleRow['ruleParamDesc'],
): AdminValidationRuleParameter[] {
  if (!ruleParamDesc) return [];
  let source: Record<string, { name?: string; type?: string }> = {};
  try {
    source =
      typeof ruleParamDesc === 'string'
        ? (JSON.parse(ruleParamDesc || '{}') as Record<string, { name?: string; type?: string }>)
        : ruleParamDesc;
  } catch {
    source = {};
  }
  return Object.entries(source).map(([key, value]) => ({
    key: key || `param-${Date.now().toString(36)}`,
    name: value?.name ?? '',
    type: value?.type ?? '',
  }));
}

function buildParamDesc(
  params: AdminValidationRuleParameter[],
): Record<string, { name?: string; type?: string }> {
  return params.reduce<Record<string, { name?: string; type?: string }>>((result, item, index) => {
    const key = item.key || `param${index + 1}`;
    result[key] = {
      name: item.name ?? '',
      type: item.type ?? '',
    };
    return result;
  }, {});
}

function normalizeRule(value: unknown): AdminValidationRuleRow | undefined {
  if (!isRecord(value)) return undefined;
  const ruleId = pickString(value, 'ruleId').trim();
  const ruleName = pickString(value, 'ruleName').trim();
  if (!ruleId && !ruleName) return undefined;
  return {
    id: ruleId || ruleName,
    ruleId,
    ruleName,
    ruleType: pickString(value, 'ruleType'),
    ruleFormula: pickString(value, 'ruleFormula'),
    faultMessage: pickString(value, 'faultMessage'),
    ruleDesc: pickString(value, 'ruleDesc'),
    createTime: pickString(value, 'createTime') || pickString(value, 'optTime'),
    ruleParamDesc: value.ruleParamDesc as AdminValidationRuleRow['ruleParamDesc'],
    ruleParamSum: typeof value.ruleParamSum === 'number' ? value.ruleParamSum : undefined,
    topUnit: pickString(value, 'topUnit'),
    raw: { ...value },
  };
}

function createDraftRule(topUnit = ''): AdminValidationRuleEditingDraft {
  const suffix = Date.now().toString(36);
  return {
    draftId: `rule-draft-new-${suffix}`,
    id: `rule-new-${suffix}`,
    ruleId: `RULE_${suffix.toUpperCase()}`,
    ruleName: adminText('newValidationRule'),
    ruleType: '',
    ruleFormula: '',
    faultMessage: '',
    ruleDesc: '',
    ruleParamDesc: undefined,
    ruleParamSum: 0,
    topUnit,
    raw: {},
    params: [
      {
        key: 'param1',
        name: '',
        type: '',
      },
    ],
  };
}

function cloneRuleForEdit(rule: AdminValidationRuleRow): AdminValidationRuleEditingDraft {
  return {
    ...rule,
    draftId: `rule-draft-edit-${rule.id}`,
    params: rule.params?.length
      ? rule.params.map((item) => ({ ...item }))
      : normalizeParams(rule.ruleParamDesc),
  };
}

function toFormValues(
  rule: AdminValidationRuleDraft | AdminValidationRuleEditingDraft,
): AdminValidationRuleFormValues {
  return {
    ruleId: rule.ruleId,
    ruleName: rule.ruleName,
    ruleType: rule.ruleType,
    faultMessage: rule.faultMessage,
    ruleFormula: rule.ruleFormula,
    ruleDesc: rule.ruleDesc,
    params: rule.params,
  };
}

function formatRuleType(value: string): string {
  const normalized = value.trim();
  return RULE_TYPE_LABELS[normalized] ?? (normalized || adminText('uncategorized'));
}

function formatParamType(value?: string): string {
  const normalized = String(value ?? '').trim();
  return normalized || '-';
}

function buildRuleListQuery(filters: AdminValidationRuleFilters): Record<string, unknown> {
  return {
    query: {
      ...(filters.ruleName.trim() ? { ruleName: filters.ruleName.trim() } : {}),
      ...(filters.ruleType.trim() ? { ruleType: filters.ruleType.trim() } : {}),
    },
  };
}

export function AdminValidationRuleView({
  viewId: _viewId,
  pageModule,
  pluginContext,
  disableListDelete = false,
  invokeHostAction,
  runtimeContext,
}: AdminValidationRuleViewProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [rules, setRules] = useState<AdminValidationRuleRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [filtersDraft, setFiltersDraft] = useState<AdminValidationRuleFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminValidationRuleFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [draft, setDraft] = useState<AdminValidationRuleEditingDraft | null>(null);
  const [ruleTypeValues, setRuleTypeValues] = useState<string[]>([]);
  const [detailForm] = Form.useForm<AdminValidationRuleFormValues>();
  useLocaleFormErrors(detailForm);
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const invokeHostActionRef = useRef(invokeHostAction);
  const inFlightListKeyRef = useRef('');
  const loadedListKeyRef = useRef('');
  pageModuleRef.current = pageModule;
  pluginContextRef.current = pluginContext;
  invokeHostActionRef.current = invokeHostAction;
  const isReadOnly = !canEditAdminSystemResources(runtimeContext?.tenantRole);

  const invoke = useCallback(async (action: AdminHostAction, params?: Record<string, unknown>) => {
    if (invokeHostActionRef.current) {
      return await invokeHostActionRef.current(action, params);
    }
    return await invokeAdminHostAction(
      pluginContextRef.current,
      pageModuleRef.current,
      action,
      params,
    );
  }, []);

  const notifySuccess = useCallback(
    (content: string) => {
      void message.success(content);
    },
    [message],
  );

  const notifyWarning = useCallback(
    (content: string) => {
      void message.warning(content);
    },
    [message],
  );

  const loadRules = useCallback(
    async (
      nextFilters: AdminValidationRuleFilters = EMPTY_FILTERS,
      nextPagination: AdminListPaginationState = INITIAL_PAGINATION,
      force = false,
    ) => {
      const requestKey = JSON.stringify({ filters: nextFilters, pagination: nextPagination });
      if (
        !force &&
        (inFlightListKeyRef.current === requestKey || loadedListKeyRef.current === requestKey)
      ) {
        return;
      }
      inFlightListKeyRef.current = requestKey;
      setLoading(true);
      try {
        const result = await invoke('list', {
          ...buildRuleListQuery(nextFilters),
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadValidationRuleList'));
          setRules([]);
          setRuleTypeValues([]);
          setSelectedId('');
          setTotal(0);
          return;
        }
        const rows = extractRows(result.data)
          .map(normalizeRule)
          .filter((row): row is AdminValidationRuleRow => Boolean(row));
        setRules(rows);
        setTotal(extractTotal(result.data, rows.length));
        setRuleTypeValues(
          Array.from(new Set(rows.map((row) => row.ruleType).filter(Boolean))).filter(Boolean),
        );
        setSelectedId((current) =>
          rows.some((item) => item.id === current) ? current : rows[0]?.id || '',
        );
        loadedListKeyRef.current = requestKey;
      } finally {
        if (inFlightListKeyRef.current === requestKey) {
          inFlightListKeyRef.current = '';
        }
        setLoading(false);
      }
    },
    [invoke, notifyWarning],
  );

  const ruleTypeOptions = useMemo(() => {
    const values = new Set<string>(RULE_TYPE_OPTIONS);
    ruleTypeValues.forEach((item) => values.add(item));
    return Array.from(values).map((value) => ({
      label: formatRuleType(value),
      value,
    }));
  }, [locale, ruleTypeValues]);

  useEffect(() => {
    void loadRules(filters, pagination);
  }, [filters, loadRules, pagination]);

  const loadRuleDetail = useCallback(
    async (ruleId: string) => {
      if (!ruleId) return;
      const result = await invoke('detail', { record: { ruleId } });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToLoadValidationRuleDetails'));
        return;
      }
      const detail = normalizeRule(unwrapPayload(result.data));
      if (!detail) return;
      setRules((previous) =>
        previous.map((rule) => (rule.ruleId === ruleId ? { ...rule, ...detail } : rule)),
      );
    },
    [invoke, notifyWarning],
  );

  const selectedRule = useMemo(
    () => rules.find((item) => item.id === selectedId) ?? null,
    [locale, rules, selectedId],
  );

  const activeRule = draft ?? selectedRule;
  const activeParams = activeRule
    ? draft
      ? draft.params
      : normalizeParams(activeRule.ruleParamDesc)
    : [];
  const activeFormValues = activeRule
    ? draft
      ? toFormValues(draft)
      : {
          ruleId: activeRule.ruleId,
          ruleName: activeRule.ruleName,
          ruleType: activeRule.ruleType,
          faultMessage: activeRule.faultMessage,
          ruleFormula: activeRule.ruleFormula,
          ruleDesc: activeRule.ruleDesc,
          params: activeParams,
        }
    : undefined;
  const isEditing = Boolean(draft);
  const activeFormSourceKey = draft?.draftId ?? selectedRule?.id ?? '';

  useEffect(() => {
    if (draft || !selectedRule?.ruleId) return;
    void loadRuleDetail(selectedRule.ruleId);
  }, [draft, loadRuleDetail, selectedRule?.ruleId]);

  useEffect(() => {
    if (!activeFormSourceKey) {
      return;
    }
    if (!activeFormValues) {
      return;
    }
    detailForm.setFieldsValue(activeFormValues);
  }, [activeFormSourceKey, detailForm]);

  const resetDraft = useCallback(() => {
    setDraft(null);
  }, []);

  const openCreate = useCallback(() => {
    const nextDraft = createDraftRule();
    setDraft(nextDraft);
  }, []);

  const openEdit = useCallback(() => {
    if (!selectedRule) return;
    const nextDraft = cloneRuleForEdit(selectedRule);
    setDraft(nextDraft);
  }, [selectedRule]);

  const applyFilters = useCallback(() => {
    const nextFilters = filtersDraft;
    const nextPagination = { ...INITIAL_PAGINATION, pageSize: pagination.pageSize };
    setFilters(nextFilters);
    setPagination(nextPagination);
    void loadRules(nextFilters, nextPagination);
  }, [filtersDraft, loadRules, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    setFiltersDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(INITIAL_PAGINATION);
    void loadRules(EMPTY_FILTERS, INITIAL_PAGINATION);
  }, [loadRules]);

  const saveDraft = useCallback(async () => {
    if (!draft || saving) return;
    const values = await detailForm.validateFields();

    const params: AdminValidationRuleParameter[] = [];
    for (const param of values.params ?? draft.params) {
      const name = param.name.trim();
      const type = param.type.trim();
      const key = param.key.trim();
      if (!name && !type && !key) {
        continue;
      }
      if (!name) {
        notifyWarning(adminText('enterAParameterName'));
        return;
      }
      if (!type) {
        notifyWarning(adminText('selectAParameterType'));
        return;
      }
      params.push({
        key: key || `param${params.length + 1}`,
        name,
        type,
      });
    }

    const payload = {
      ...draft,
      ...values,
      ruleName: String(values.ruleName ?? draft.ruleName ?? '').trim(),
      ruleType: String(values.ruleType ?? draft.ruleType ?? '').trim(),
      faultMessage: String(values.faultMessage ?? draft.faultMessage ?? '').trim(),
      ruleFormula: String(values.ruleFormula ?? draft.ruleFormula ?? '').trim(),
      ruleDesc: String(values.ruleDesc ?? draft.ruleDesc ?? '').trim(),
      topUnit: draft.topUnit ?? '',
      ruleParamSum: params.length,
      ruleParamDesc: params.length ? buildParamDesc(params) : undefined,
      params,
    };

    setSaving(true);
    try {
      const result = draft.id.startsWith('rule-new-')
        ? await invoke('create', payload)
        : await invoke('update', payload);
      if (!result.ok) {
        if (
          result.data &&
          typeof result.data === 'object' &&
          'resourceCreated' in result.data &&
          result.data.resourceCreated === true
        ) {
          setDraft(null);
          setSelectedId('');
        }
        notifyWarning(result.reason ?? adminText('failedToSaveTheValidationRule'));
        return;
      }
      await loadRules(filters, pagination, true);
      setDraft(null);
      setSelectedId(payload.ruleId);
      notifySuccess(
        draft.id.startsWith('rule-new-')
          ? adminText('validationRuleAdded')
          : adminText('validationRuleUpdated'),
      );
    } finally {
      setSaving(false);
    }
  }, [
    detailForm,
    draft,
    filters,
    invoke,
    loadRules,
    notifySuccess,
    notifyWarning,
    pagination,
    saving,
  ]);

  const removeRule = useCallback(
    async (rule: AdminValidationRuleRow) => {
      const result = await invoke('delete', { ruleId: rule.ruleId });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToDeleteTheValidationRule'));
        return;
      }
      await loadRules(filters, pagination, true);
      setDraft(null);
      notifySuccess(adminText('validationRuleDeleted'));
    },
    [filters, invoke, loadRules, notifySuccess, notifyWarning, pagination],
  );

  const cancelDraft = useCallback(() => {
    resetDraft();
    setSelectedId(selectedRule?.id ?? rules[0]?.id ?? '');
  }, [resetDraft, rules, selectedRule?.id]);

  const updateDraft = useCallback(
    (patch: Partial<AdminValidationRuleEditingDraft>) => {
      setDraft((previous) => {
        const next = previous ? { ...previous, ...patch } : previous;
        if (next) {
          detailForm.setFieldsValue(toFormValues(next));
        }
        return next;
      });
    },
    [detailForm, toFormValues],
  );

  const updateRuleFormula = useCallback(
    (ruleFormula: string) => {
      detailForm.setFieldValue('ruleFormula', ruleFormula);
      setDraft((previous) => (previous ? { ...previous, ruleFormula } : previous));
    },
    [detailForm],
  );

  const addParam = useCallback(() => {
    setDraft((previous) =>
      previous
        ? {
            ...previous,
            params: [
              ...previous.params,
              { key: `param${previous.params.length + 1}`, name: '', type: '' },
            ],
          }
        : previous,
    );
    const currentParams = detailForm.getFieldValue('params') as
      | AdminValidationRuleParameter[]
      | undefined;
    const nextParams = [
      ...(currentParams ?? activeParams),
      { key: `param${(currentParams ?? activeParams).length + 1}`, name: '', type: '' },
    ];
    detailForm.setFieldValue('params', nextParams);
  }, [activeParams, detailForm]);

  const removeParam = useCallback(
    (index: number) => {
      setDraft((previous) =>
        previous
          ? { ...previous, params: previous.params.filter((_, current) => current !== index) }
          : previous,
      );
      const currentParams =
        (detailForm.getFieldValue('params') as AdminValidationRuleParameter[] | undefined) ??
        activeParams;
      detailForm.setFieldValue(
        'params',
        currentParams.filter((_, current) => current !== index),
      );
    },
    [activeParams, detailForm],
  );

  const copyRuleId = useCallback(async (ruleId: string) => {
    await copyAdminText({
      value: ruleId,
    });
  }, []);

  const validationRuleTableColumns = useMemo<TableColumnsType<AdminValidationRuleRow>>(
    () => [
      {
        title: adminText('ruleCode'),
        dataIndex: 'ruleId',
        key: 'ruleId',
        ellipsis: true,
        render: (value: string | undefined) => (
          <span className="admin-list-code-cell">
            <span className="admin-list-code-text" title={value}>
              {value || '-'}
            </span>
            {value ? (
              <Tooltip title={getAdminCopyTooltip(adminText('ruleCode'))}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Copy size={12} />}
                  onClick={(event) => {
                    event.stopPropagation();
                    void copyRuleId(value);
                  }}
                />
              </Tooltip>
            ) : null}
          </span>
        ),
      },
      {
        title: adminText('ruleName'),
        dataIndex: 'ruleName',
        key: 'ruleName',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('type'),
        dataIndex: 'ruleType',
        key: 'ruleType',
        width: 90,
        align: 'center',
        ellipsis: true,
        render: (value: string | undefined) => (value ? formatRuleType(value) : '-'),
      },
      {
        title: adminText('ruleExpression'),
        dataIndex: 'ruleFormula',
        key: 'ruleFormula',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      ...(!disableListDelete && !isReadOnly
        ? [
            {
              title: adminText('operations'),
              key: 'actions',
              width: 50,
              className: 'admin-table__actions-cell',
              render: (_: unknown, rule: AdminValidationRuleRow) => (
                <span className="admin-table__actions">
                  <Tooltip title={adminText('deleteRule')}>
                    <Popconfirm
                      title={adminText('deleteValidationRuleConfirm', {
                        name: rule.ruleName || rule.ruleId || '',
                      })}
                      onConfirm={() => void removeRule(rule)}
                    >
                      <Button
                        size="small"
                        danger
                        className="admin-icon-button admin-icon-button--danger"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </Popconfirm>
                  </Tooltip>
                </span>
              ),
            } satisfies TableColumnsType<AdminValidationRuleRow>[number],
          ]
        : []),
    ],
    [locale, copyRuleId, disableListDelete, isReadOnly, removeRule],
  );

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane defaultLeftWidth={650}>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('validationRules')}</span>
            {isReadOnly ? null : (
              <div className="admin-menu-tools">
                <Tooltip title={adminText('newRule')}>
                  <Button size="small" className="admin-icon-button" onClick={openCreate}>
                    <Plus size={14} />
                  </Button>
                </Tooltip>
              </div>
            )}
          </div>

          <div className="admin-params-list">
            <Input
              allowClear
              size="small"
              placeholder={adminText('enterARuleName')}
              value={filtersDraft.ruleName}
              onChange={(event) =>
                setFiltersDraft((previous) => ({
                  ...previous,
                  ruleName: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={() => {
                applyFilters();
              }}
            />
            <Select
              size="small"
              allowClear
              showSearch
              popupMatchSelectWidth={false}
              placeholder={adminText('selectARuleCategory')}
              value={filtersDraft.ruleType || undefined}
              options={ruleTypeOptions}
              onChange={(value) =>
                setFiltersDraft((previous) => ({
                  ...previous,
                  ruleType: String(value ?? ''),
                }))
              }
            />
            <div className="admin-params__actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={14} />}
                onClick={applyFilters}
              >
                {adminText('search')}
              </Button>
              <Button size="small" icon={<RotateCcw size={14} />} onClick={resetFilters}>
                {adminText('reset')}
              </Button>
            </div>
          </div>

          <AdminPaginatedBlock
            paginationState={pagination}
            total={total}
            onPageChange={(nextPagination) => {
              setPagination(nextPagination);
              void loadRules(filters, nextPagination);
            }}
          >
            {(paginationConfig) => (
              <Table
                className="admin-table--compact"
                size="small"
                rowKey="id"
                columns={validationRuleTableColumns}
                dataSource={rules}
                loading={loading}
                pagination={paginationConfig}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
                locale={{
                  emptyText: loading ? adminText('loading') : adminText('emptyDataMessage'),
                }}
                rowClassName={(record) =>
                  !draft && selectedRule?.id === record.id ? 'admin-table__row--selected' : ''
                }
                onRow={(record) => ({
                  onClick: () => {
                    setSelectedId(record.id);
                    resetDraft();
                  },
                })}
                data-testid="validation-rule-table"
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <div className="admin-detail-panel">
          <div className="admin-detail-summary">
            {activeRule ? (
              <>
                <div className="admin-detail-summary__headline">
                  <span className="admin-detail-summary__title">
                    {activeRule.ruleName || adminText('unnamedRule')}
                  </span>
                  <div className="admin-detail-summary__tools">
                    {isReadOnly ? null : isEditing ? (
                      <>
                        <Tooltip title={adminText('save')}>
                          <Button
                            size="small"
                            className="admin-icon-button"
                            onClick={() => void saveDraft()}
                            disabled={saving}
                          >
                            <Check size={14} />
                          </Button>
                        </Tooltip>
                        <Tooltip title={adminText('cancelEditing')}>
                          <Button size="small" className="admin-icon-button" onClick={cancelDraft}>
                            <X size={14} />
                          </Button>
                        </Tooltip>
                      </>
                    ) : (
                      <>
                        <Tooltip title={adminText('editRule')}>
                          <Button size="small" className="admin-icon-button" onClick={openEdit}>
                            <Pencil size={14} />
                          </Button>
                        </Tooltip>
                      </>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <span className="admin-detail-summary__empty">
                {adminText('selectARuleOnTheLeft')}
              </span>
            )}
          </div>

          {activeRule ? (
            <div className="admin-detail-content">
              <Form
                form={detailForm}
                layout="vertical"
                className={`admin-form--compact${isEditing ? '' : ' admin-form--readonly'}`}
                {...(activeFormValues ? { initialValues: activeFormValues } : {})}
                onValuesChange={(_changedValues, allValues: AdminValidationRuleFormValues) => {
                  if (!draft) return;
                  const nextParams = Array.isArray(allValues.params)
                    ? allValues.params
                    : draft.params;
                  const nextDraft: AdminValidationRuleEditingDraft = {
                    ...draft,
                    ...allValues,
                    params: nextParams,
                  };
                  setDraft(nextDraft);
                }}
              >
                <div className="admin-form__grid">
                  <div className="admin-form__grid__cols__2">
                    <Form.Item
                      name="ruleName"
                      label={adminText('ruleName')}
                      rules={[{ required: true, message: adminText('enterARuleName') }]}
                    >
                      <Input
                        size="small"
                        className={`admin-form__control admin-form__control--input${isEditing ? '' : ' admin-form__control--readonly'}`}
                        placeholder={adminText('enterARuleName')}
                        readOnly={!isEditing}
                      />
                    </Form.Item>
                    <Form.Item
                      name="ruleType"
                      label={adminText('category')}
                      rules={[{ required: true, message: adminText('selectARuleCategory') }]}
                    >
                      {isEditing ? (
                        <Select
                          size="small"
                          className="admin-form__control admin-form__control--select"
                          placeholder={adminText('selectARuleCategory')}
                          options={ruleTypeOptions}
                          showSearch
                          allowClear
                          popupMatchSelectWidth={false}
                          onChange={(value) => updateDraft({ ruleType: String(value ?? '') })}
                        />
                      ) : (
                        <Input
                          size="small"
                          className="admin-form__control admin-form__control--input admin-form__control--readonly"
                          value={formatRuleType(activeRule.ruleType)}
                          readOnly
                        />
                      )}
                    </Form.Item>
                  </div>
                  <Form.Item
                    name="faultMessage"
                    label={adminText('validationFailureMessage')}
                    rules={[
                      { required: true, message: adminText('enterAValidationFailureMessage') },
                    ]}
                  >
                    <Input
                      size="small"
                      className={`admin-form__control admin-form__control--input${isEditing ? '' : ' admin-form__control--readonly'}`}
                      placeholder={adminText('enterAValidationFailureMessage')}
                      readOnly={!isEditing}
                    />
                  </Form.Item>
                  <div className="admin-form__params">
                    <div className="admin-form__params-header">
                      <span>{adminText('parameterDescription')}</span>
                      {isEditing && !isReadOnly ? (
                        <Tooltip title={adminText('addParameter')}>
                          <Button size="small" className="admin-icon-button" onClick={addParam}>
                            <Plus size={14} />
                          </Button>
                        </Tooltip>
                      ) : null}
                    </div>
                    <Form.List name="params">
                      {(fields) => (
                        <div className="admin-form__param-form">
                          <div className="admin-form__param-head">
                            <span>{adminText('parameterName')}</span>
                            <span>{adminText('parameterType')}</span>
                            <span>{adminText('operations')}</span>
                          </div>
                          {fields.length ? (
                            fields.map((field, index) => (
                              <div key={field.key} className="admin-form__param-row">
                                <Form.Item
                                  name={[field.name, 'name']}
                                  rules={[
                                    { required: true, message: adminText('enterAParameterName2') },
                                  ]}
                                >
                                  <Input
                                    size="small"
                                    className={`admin-form__control admin-form__control--input${isEditing ? '' : ' admin-form__control--readonly'}`}
                                    placeholder={adminText('enterAParameterName2')}
                                    readOnly={!isEditing}
                                  />
                                </Form.Item>
                                {isEditing ? (
                                  <Form.Item
                                    name={[field.name, 'type']}
                                    rules={[
                                      {
                                        required: true,
                                        message: adminText('selectAParameterType2'),
                                      },
                                    ]}
                                  >
                                    <AdminDictsBlock
                                      pluginContext={pluginContext}
                                      catalogCode="fieldType"
                                      className="admin-form__control admin-form__control--select"
                                      placeholder={adminText('selectAFieldType')}
                                    />
                                  </Form.Item>
                                ) : (
                                  <div className="admin-form__display-value">
                                    {formatParamType(activeParams[index]?.type)}
                                  </div>
                                )}
                                <>
                                  {isEditing && !isReadOnly ? (
                                    <Tooltip title={adminText('deleteParameter')}>
                                      <Button
                                        size="small"
                                        danger
                                        className="admin-icon-button admin-icon-button--danger"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          removeParam(index);
                                        }}
                                      >
                                        <Trash2 size={14} />
                                      </Button>
                                    </Tooltip>
                                  ) : null}
                                  {isEditing && !isReadOnly ? null : (
                                    <span className="admin-form__param-action-placeholder">-</span>
                                  )}
                                </>
                              </div>
                            ))
                          ) : (
                            <div style={{ textAlign: 'center' }}>{adminText('noParameters')}</div>
                          )}
                        </div>
                      )}
                    </Form.List>
                  </div>

                  <Form.Item label={adminText('script')} required={isEditing}>
                    {isEditing ? (
                      <>
                        <Form.Item
                          name="ruleFormula"
                          rules={[{ required: true, message: adminText('enterAScript') }]}
                          noStyle
                        >
                          <Input type="hidden" />
                        </Form.Item>
                        <div className="admin-detail-expression">
                          <ExpressionContent
                            key={draft?.draftId ?? selectedRule?.id}
                            value={draft?.ruleFormula ?? ''}
                            params={activeParams.map((item) => ({
                              key: item.key,
                              name: item.name,
                              label: item.name,
                              type: item.type,
                              insertText: item.key || item.name,
                              value: '',
                            }))}
                            variableValueEditable
                            onDraftChange={updateRuleFormula}
                          />
                        </div>
                      </>
                    ) : (
                      <Input.TextArea
                        className="admin-form__control admin-form__control--textarea admin-form__control--script admin-form__control--readonly"
                        placeholder={adminText('enterAScript')}
                        rows={3}
                        readOnly
                        autoSize={{ minRows: 3, maxRows: 5 }}
                      />
                    )}
                  </Form.Item>

                  <Form.Item name="ruleDesc" label={adminText('instructions')}>
                    <Input.TextArea
                      className={`admin-form__control admin-form__control--textarea${isEditing ? '' : ' admin-form__control--readonly'}`}
                      placeholder={adminText('enterInstructions')}
                      rows={3}
                      readOnly={!isEditing}
                    />
                  </Form.Item>
                </div>
              </Form>
            </div>
          ) : (
            <div className="admin-empty">{adminText('selectARuleOnTheLeft')}</div>
          )}
        </div>
      </ResizableSplitPane>
    </section>
  );
}
