import { useLocaleFormErrors } from '@shenbi/i18n';
import { adminText, useAdminLocale } from '../i18n';
import { App, Button, Form, Input, Popconfirm, Table, Tooltip, type TableColumnsType } from 'antd';
import { FormulaContent, type FormulaExpressionValue } from '@shenbi/formula-tools';
import { Check, Copy, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { canEditAdminSystemResources } from '../admin-permissions';
import { getAdminInputEventValue } from '../admin-utils';
import { copyAdminText, getAdminCopyTooltip } from '../admin-utils';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import type {
  AdminHostAction,
  AdminPermissionExpressionDraft,
  AdminPermissionExpressionFilters,
  AdminPermissionExpressionFormValues,
  AdminPermissionExpressionRow,
  AdminPermissionExpressionViewProps,
  AdminListPaginationState,
} from '../types';
import { AdminPaginatedBlock } from '../block/AdminPaginatedBlock';

const EMPTY_FILTERS: AdminPermissionExpressionFilters = {
  formulaName: '',
};
const DEFAULT_PAGE_SIZE = 20;
const INITIAL_PAGINATION: AdminListPaginationState = {
  current: 1,
  pageSize: DEFAULT_PAGE_SIZE,
};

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

function normalizeRow(value: unknown): AdminPermissionExpressionRow | undefined {
  if (!isRecord(value)) return undefined;
  const formulaCode = pickString(value, 'formulaCode').trim();
  const formulaName = pickString(value, 'formulaName').trim();
  if (!formulaCode && !formulaName) return undefined;
  return {
    id: formulaCode || `formula-${Date.now().toString(36)}`,
    formulaCode,
    formulaName,
    roleFormula: pickString(value, 'roleFormula'),
    formulaDesc: pickString(value, 'formulaDesc'),
    lastUpdateTime: pickString(value, 'lastUpdateTime'),
    raw: { ...value },
  };
}

function createDraftExpression(): AdminPermissionExpressionDraft {
  const suffix = Date.now().toString(36);
  return {
    id: `formula-new-${suffix}`,
    formulaCode: `FORMULA_${suffix.toUpperCase()}`,
    formulaName: adminText('newPermissionExpression'),
    roleFormula: '',
    formulaDesc: '',
    raw: {},
  };
}

function cloneExpressionForEdit(row: AdminPermissionExpressionRow): AdminPermissionExpressionDraft {
  return { ...row };
}

function toFormValues(
  expression: AdminPermissionExpressionDraft,
): AdminPermissionExpressionFormValues {
  return {
    formulaCode: expression.formulaCode,
    formulaName: expression.formulaName,
    roleFormula: expression.roleFormula,
    formulaDesc: expression.formulaDesc,
  };
}

function toFormulaContentValue(
  expression: AdminPermissionExpressionDraft | AdminPermissionExpressionRow | null,
): FormulaExpressionValue | null {
  if (!expression) return null;
  return {
    id: expression.formulaCode,
    name: expression.formulaName,
    expression: expression.roleFormula,
    description: expression.formulaDesc,
  };
}

export function AdminPermissionExpressionView({
  viewId: _viewId,
  pageModule,
  pluginContext,
  disableListDelete = false,
  invokeHostAction,
  runtimeContext,
}: AdminPermissionExpressionViewProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [expressions, setExpressions] = useState<AdminPermissionExpressionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [filtersDraft, setFiltersDraft] = useState<AdminPermissionExpressionFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminPermissionExpressionFilters>(EMPTY_FILTERS);
  const [pagination, setPagination] = useState<AdminListPaginationState>(INITIAL_PAGINATION);
  const [draft, setDraft] = useState<AdminPermissionExpressionDraft | null>(null);
  const [detailForm] = Form.useForm<AdminPermissionExpressionFormValues>();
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
  const topUnit = runtimeContext?.topUnit ?? pluginContext.backend?.topUnit;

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

  const loadExpressions = useCallback(
    async (
      nextFilters: AdminPermissionExpressionFilters = EMPTY_FILTERS,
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
        const query: Record<string, unknown> = {};
        if (nextFilters.formulaName.trim()) {
          query.formulaName = nextFilters.formulaName.trim();
        }
        const result = await invoke('list', {
          query,
          page: {
            pageNo: nextPagination.current,
            pageSize: nextPagination.pageSize,
          },
        });
        if (!result.ok) {
          notifyWarning(result.reason ?? adminText('failedToLoadPermissionExpressions'));
          setExpressions([]);
          setSelectedId('');
          setTotal(0);
          return;
        }
        const rows = extractRows(result.data)
          .map(normalizeRow)
          .filter((row): row is AdminPermissionExpressionRow => Boolean(row));
        setExpressions(rows);
        setTotal(extractTotal(result.data, rows.length));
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

  useEffect(() => {
    void loadExpressions(filters, pagination);
  }, [filters, loadExpressions, pagination]);

  const selectedExpression = useMemo(
    () => expressions.find((item) => item.id === selectedId) ?? null,
    [locale, expressions, selectedId],
  );

  const activeExpression = draft ?? selectedExpression;
  const isEditing = Boolean(draft);
  const activeFormulaContentValue = useMemo(
    () => toFormulaContentValue(activeExpression),
    [locale, activeExpression],
  );

  const activeFormValues = activeExpression
    ? draft
      ? toFormValues(draft)
      : {
          formulaCode: activeExpression.formulaCode,
          formulaName: activeExpression.formulaName,
          roleFormula: activeExpression.roleFormula,
          formulaDesc: activeExpression.formulaDesc,
        }
    : undefined;
  const activeFormSourceKey = draft?.id ?? selectedExpression?.id ?? '';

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
    const nextDraft = createDraftExpression();
    setDraft(nextDraft);
  }, []);

  const openEdit = useCallback(() => {
    if (!selectedExpression) return;
    const nextDraft = cloneExpressionForEdit(selectedExpression);
    setDraft(nextDraft);
  }, [selectedExpression]);

  const applyFilters = useCallback(() => {
    const nextFilters = filtersDraft;
    const nextPagination = { ...INITIAL_PAGINATION, pageSize: pagination.pageSize };
    setFilters(nextFilters);
    setPagination(nextPagination);
    void loadExpressions(nextFilters, nextPagination);
  }, [filtersDraft, loadExpressions, pagination.pageSize]);

  const resetFilters = useCallback(() => {
    setFiltersDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPagination(INITIAL_PAGINATION);
    void loadExpressions(EMPTY_FILTERS, INITIAL_PAGINATION);
  }, [loadExpressions]);

  const saveDraft = useCallback(async () => {
    if (!draft || saving) return;
    const values = await detailForm.validateFields();

    const name = String(values.formulaName ?? draft.formulaName ?? '').trim();
    const expression = String(values.roleFormula ?? draft.roleFormula ?? '').trim();
    if (!name) {
      notifyWarning(adminText('enterAnExpressionName'));
      return;
    }
    if (!expression) {
      notifyWarning(adminText('enterAnExpression'));
      return;
    }
    if (!topUnit) {
      notifyWarning(adminText('noTenantSelected'));
      return;
    }

    const payload = {
      formulaCode: draft.formulaCode,
      formulaName: name,
      roleFormula: expression,
      formulaDesc: String(values.formulaDesc ?? draft.formulaDesc ?? '').trim(),
      topUnit,
    };

    setSaving(true);
    try {
      const result = draft.id.startsWith('formula-new-')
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
        notifyWarning(result.reason ?? adminText('failedToSaveThePermissionExpression'));
        return;
      }
      await loadExpressions(filters, pagination, true);
      setDraft(null);
      setSelectedId(payload.formulaCode);
      notifySuccess(
        draft.id.startsWith('formula-new-')
          ? adminText('permissionExpressionAdded')
          : adminText('permissionExpressionUpdated'),
      );
    } finally {
      setSaving(false);
    }
  }, [
    detailForm,
    draft,
    filters,
    invoke,
    loadExpressions,
    notifySuccess,
    notifyWarning,
    pagination,
    saving,
    topUnit,
  ]);

  const removeExpression = useCallback(
    async (row: AdminPermissionExpressionRow) => {
      const result = await invoke('delete', { formulaCode: row.formulaCode });
      if (!result.ok) {
        notifyWarning(result.reason ?? adminText('failedToDeleteThePermissionExpression'));
        return;
      }
      await loadExpressions(filters, pagination, true);
      setDraft(null);
      notifySuccess(adminText('permissionExpressionDeleted'));
    },
    [filters, invoke, loadExpressions, notifySuccess, notifyWarning, pagination],
  );

  const cancelDraft = useCallback(() => {
    resetDraft();
    setSelectedId(selectedExpression?.id ?? expressions[0]?.id ?? '');
  }, [resetDraft, expressions, selectedExpression?.id]);

  const updateFormulaDraft = useCallback(
    (value: FormulaExpressionValue) => {
      detailForm.setFieldsValue({
        formulaName: value.name,
        roleFormula: value.expression,
        formulaDesc: value.description,
      });
      setDraft((previous) =>
        previous
          ? {
              ...previous,
              formulaCode: value.id,
              formulaName: value.name,
              roleFormula: value.expression,
              formulaDesc: value.description,
            }
          : previous,
      );
    },
    [detailForm],
  );

  const copyFormulaCode = useCallback(async (formulaCode: string) => {
    await copyAdminText({
      value: formulaCode,
    });
  }, []);

  const tableColumns = useMemo<TableColumnsType<AdminPermissionExpressionRow>>(
    () => [
      {
        title: adminText('code'),
        dataIndex: 'formulaCode',
        key: 'formulaCode',
        ellipsis: true,
        render: (value: string | undefined) => (
          <span className="admin-list-code-cell">
            <span className="admin-list-code-text" title={value}>
              {value || '-'}
            </span>
            {value ? (
              <Tooltip title={getAdminCopyTooltip(adminText('code'))}>
                <Button
                  size="small"
                  className="admin-icon-button"
                  icon={<Copy size={14} />}
                  onClick={(event) => {
                    event.stopPropagation();
                    void copyFormulaCode(value);
                  }}
                />
              </Tooltip>
            ) : null}
          </span>
        ),
      },
      {
        title: adminText('name'),
        dataIndex: 'formulaName',
        key: 'formulaName',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('expression'),
        dataIndex: 'roleFormula',
        key: 'roleFormula',
        ellipsis: true,
        render: (value: string | undefined) => value || '-',
      },
      {
        title: adminText('createdAt'),
        dataIndex: 'lastUpdateTime',
        key: 'lastUpdateTime',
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
              render: (_: unknown, row: AdminPermissionExpressionRow) => (
                <span className="admin-table__actions">
                  <Tooltip title={adminText('deleteExpression')}>
                    <Popconfirm
                      title={adminText('deleteExpressionConfirm', {
                        name: row.formulaName || row.formulaCode || '',
                      })}
                      onConfirm={() => void removeExpression(row)}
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
            } satisfies TableColumnsType<AdminPermissionExpressionRow>[number],
          ]
        : []),
    ],
    [locale, copyFormulaCode, disableListDelete, isReadOnly, removeExpression],
  );

  return (
    <section className="admin-page admin-management-page">
      <ResizableSplitPane defaultLeftWidth={650}>
        <div className="admin-catalog-list">
          <div className="admin-section-title">
            <span>{adminText('permissionExpressions')}</span>
            {isReadOnly ? null : (
              <div className="admin-menu-tools">
                <Tooltip title={adminText('newExpression')}>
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
              placeholder={adminText('enterExpressionName')}
              value={filtersDraft.formulaName}
              onChange={(event) =>
                setFiltersDraft((previous) => ({
                  ...previous,
                  formulaName: getAdminInputEventValue(event),
                }))
              }
              onPressEnter={() => {
                applyFilters();
              }}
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
              void loadExpressions(filters, nextPagination);
            }}
          >
            {(paginationConfig) => (
              <Table
                className="admin-table--compact"
                size="small"
                rowKey="id"
                columns={tableColumns}
                dataSource={expressions}
                loading={loading}
                pagination={paginationConfig}
                tableLayout="fixed"
                scroll={{ y: '100%' }}
                locale={{
                  emptyText: loading ? adminText('loading') : adminText('emptyDataMessage'),
                }}
                rowClassName={(record) =>
                  !draft && selectedExpression?.id === record.id ? 'admin-table__row--selected' : ''
                }
                onRow={(record) => ({
                  onClick: () => {
                    setSelectedId(record.id);
                    resetDraft();
                  },
                })}
                data-testid="permission-expression-table"
              />
            )}
          </AdminPaginatedBlock>
        </div>

        <div className="admin-detail-panel">
          <div className="admin-detail-summary">
            {activeExpression ? (
              <>
                <div className="admin-detail-summary__headline">
                  {isEditing ? (
                    <span className="admin-detail-summary__title">
                      {draft!.formulaName || adminText('unnamedExpression')}
                    </span>
                  ) : (
                    <span className="admin-detail-summary__title">
                      {activeExpression.formulaName || adminText('unnamedExpression')}
                    </span>
                  )}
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
                        <Tooltip title={adminText('editExpression')}>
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
                {adminText('selectAnExpressionOnTheLeft')}
              </span>
            )}
          </div>

          {activeExpression ? (
            <div className="admin-detail-content">
              <Form
                form={detailForm}
                layout="vertical"
                className={`admin-form--compact${isEditing ? '' : ' admin-form--readonly'}`}
                {...(activeFormValues ? { initialValues: activeFormValues } : {})}
                onValuesChange={(
                  _changedValues,
                  allValues: AdminPermissionExpressionFormValues,
                ) => {
                  if (!draft) return;
                  const nextDraft: AdminPermissionExpressionDraft = {
                    ...draft,
                    ...allValues,
                  };
                  setDraft(nextDraft);
                }}
              >
                <div className="admin-form__grid">
                  <Form.Item
                    name="formulaCode"
                    label={adminText('code')}
                    rules={[{ required: true, message: adminText('enterCode') }]}
                  >
                    <Input
                      size="small"
                      className={`admin-form__control admin-form__control--input${isEditing ? '' : ' admin-form__control--readonly'}`}
                      placeholder={adminText('enterACodeUniqueIdentifier')}
                      readOnly={!isEditing || !draft?.id.startsWith('formula-new-')}
                    />
                  </Form.Item>

                  <Form.Item
                    name="formulaName"
                    hidden
                    rules={[{ required: true, message: adminText('enterExpressionName') }]}
                  >
                    <Input />
                  </Form.Item>

                  <Form.Item
                    name="roleFormula"
                    hidden
                    rules={[{ required: true, message: adminText('enterAnExpression2') }]}
                  >
                    <Input />
                  </Form.Item>

                  <Form.Item name="formulaDesc" hidden>
                    <Input />
                  </Form.Item>

                  <Form.Item label={adminText('expression')} required>
                    {isEditing ? (
                      <div className="admin-detail-expression">
                        <FormulaContent
                          topUnit={topUnit}
                          value={activeFormulaContentValue}
                          open={isEditing}
                          onDraftChange={updateFormulaDraft}
                        />
                      </div>
                    ) : (
                      <Input.TextArea
                        className="admin-form__control admin-form__control--textarea admin-form__control--script admin-form__control--readonly"
                        value={activeExpression.roleFormula || ''}
                        rows={3}
                        readOnly
                        autoSize={{ minRows: 3, maxRows: 5 }}
                      />
                    )}
                  </Form.Item>

                  {!isEditing ? (
                    <Form.Item name="formulaDesc" label={adminText('description')}>
                      <Input.TextArea
                        className="admin-form__control admin-form__control--textarea admin-form__control--readonly"
                        rows={3}
                        readOnly
                      />
                    </Form.Item>
                  ) : null}
                </div>
              </Form>
            </div>
          ) : (
            <div className="admin-empty">{adminText('selectAnExpressionOnTheLeft')}</div>
          )}
        </div>
      </ResizableSplitPane>
    </section>
  );
}
