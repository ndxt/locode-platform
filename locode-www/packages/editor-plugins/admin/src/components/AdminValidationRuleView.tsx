import { Button, Card, Form, Input, Popconfirm, Select, Space, Tooltip } from 'antd';
import { ExpressionDialog } from '@shenbi/expression-dialog';
import { Copy, Pencil, Plus, RefreshCw, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { AdminSplitPane } from './AdminSplitPane';
import type {
  AdminHostAction,
  AdminPageModule,
  AdminValidationRuleDraft,
  AdminValidationRuleFilters,
  AdminValidationRuleParameter,
  AdminValidationRuleRow,
  AdminViewId,
} from '../types';
import '../styles/admin-dictionary-view.css';

const EMPTY_FILTERS: AdminValidationRuleFilters = {
  ruleName: '',
  ruleType: '',
};

const PARAM_TYPES = [
  '日期型',
  '字符串',
  '双精度浮点型',
  '整型',
  '浮点型',
  '长整型',
  '日期时间型',
  '布尔型',
];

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
    ruleParamDesc: value.ruleParamDesc as AdminValidationRuleRow['ruleParamDesc'],
    ruleParamSum: typeof value.ruleParamSum === 'number' ? value.ruleParamSum : undefined,
    topUnit: pickString(value, 'topUnit'),
    raw: { ...value },
  };
}

function createDraftRule(topUnit = ''): AdminValidationRuleDraft {
  const suffix = Date.now().toString(36);
  return {
    id: `rule-new-${suffix}`,
    ruleId: `RULE_${suffix.toUpperCase()}`,
    ruleName: '新建校验规则',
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

function cloneRuleForEdit(rule: AdminValidationRuleRow): AdminValidationRuleDraft {
  return {
    ...rule,
    params: normalizeParams(rule.ruleParamDesc),
  };
}

export function AdminValidationRuleView({
  viewId,
  pageModule,
  pluginContext,
}: {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: any;
}) {
  const [rules, setRules] = useState<AdminValidationRuleRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [filtersDraft, setFiltersDraft] = useState<AdminValidationRuleFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<AdminValidationRuleFilters>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<AdminValidationRuleDraft | null>(null);
  const [ruleTypeOptions, setRuleTypeOptions] = useState<string[]>([]);
  const [form] = Form.useForm();
  const pageModuleRef = useRef(pageModule);
  const pluginContextRef = useRef(pluginContext);
  const inFlightListKeyRef = useRef('');
  const loadedListKeyRef = useRef('');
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

  const loadRules = useCallback(
    async (force = false) => {
      const requestKey = JSON.stringify(filters);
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
          ...(filters.ruleName ? { ruleName: filters.ruleName } : {}),
          ...(filters.ruleType ? { ruleType: filters.ruleType } : {}),
        });
        if (!result.ok) {
          setRules([]);
          return;
        }
        const rows = extractRows(result.data)
          .map(normalizeRule)
          .filter((row): row is AdminValidationRuleRow => Boolean(row));
        setRules(rows);
        setRuleTypeOptions(
          Array.from(new Set(rows.map((row) => row.ruleType).filter(Boolean))).filter(Boolean),
        );
        setSelectedId((current) => current || rows[0]?.id || '');
        loadedListKeyRef.current = requestKey;
      } finally {
        if (inFlightListKeyRef.current === requestKey) {
          inFlightListKeyRef.current = '';
        }
        setLoading(false);
      }
    },
    [filters.ruleName, filters.ruleType, invoke],
  );

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const selectedRule = useMemo(
    () => rules.find((item) => item.id === selectedId) ?? null,
    [rules, selectedId],
  );

  const activeRule = draft ?? selectedRule;
  const activeParams = activeRule
    ? (activeRule.params ?? normalizeParams(activeRule.ruleParamDesc))
    : [];
  const isEditing = Boolean(draft);

  const resetDraft = useCallback(() => {
    setDraft(null);
    form.resetFields();
  }, [form]);

  const syncForm = useCallback(
    (rule: AdminValidationRuleDraft | null) => {
      if (!rule) {
        return;
      }
      form.setFieldsValue({
        ruleId: rule.ruleId,
        ruleName: rule.ruleName,
        ruleType: rule.ruleType,
        ruleFormula: rule.ruleFormula,
        faultMessage: rule.faultMessage,
        ruleDesc: rule.ruleDesc,
      });
    },
    [form],
  );

  useEffect(() => {
    syncForm(draft ?? (selectedRule ? cloneRuleForEdit(selectedRule) : null));
  }, [draft, selectedRule, syncForm]);

  const openCreate = useCallback(() => {
    const nextDraft = createDraftRule();
    setSelectedId(nextDraft.id);
    setDraft(nextDraft);
  }, []);

  const openEdit = useCallback(() => {
    if (!selectedRule) return;
    setDraft(cloneRuleForEdit(selectedRule));
  }, [selectedRule]);

  const saveDraft = useCallback(async () => {
    if (!draft || saving) return;
    const values = await form.validateFields();
    const params = draft.params.filter((item) => item.key && item.name && item.type);
    const payload = {
      ...draft,
      ...values,
      ruleId: String(values.ruleId ?? draft.ruleId ?? ''),
      ruleName: String(values.ruleName ?? draft.ruleName ?? ''),
      ruleType: String(values.ruleType ?? draft.ruleType ?? ''),
      ruleFormula: String(values.ruleFormula ?? draft.ruleFormula ?? ''),
      faultMessage: String(values.faultMessage ?? draft.faultMessage ?? ''),
      ruleDesc: String(values.ruleDesc ?? draft.ruleDesc ?? ''),
      topUnit: draft.topUnit ?? '',
      ruleParamSum: params.length,
      ruleParamDesc: params.length ? buildParamDesc(params) : undefined,
    };
    delete (payload as Record<string, unknown>).params;

    setSaving(true);
    try {
      const result = draft.id.startsWith('rule-new-')
        ? await invoke('create', payload)
        : await invoke('update', payload);
      if (!result.ok) {
        return;
      }
      await loadRules(true);
      setDraft(null);
      if (payload.ruleId) {
        setSelectedId(payload.ruleId);
      }
    } finally {
      setSaving(false);
    }
  }, [draft, form, invoke, loadRules, saving]);

  const removeRule = useCallback(
    async (rule: AdminValidationRuleRow) => {
      const result = await invoke('delete', { ruleId: rule.ruleId });
      if (result.ok) {
        await loadRules(true);
        if (selectedId === rule.id) {
          setSelectedId(rules[0]?.id ?? '');
        }
      }
    },
    [invoke, loadRules, rules, selectedId],
  );

  const cancelDraft = useCallback(() => {
    resetDraft();
    setSelectedId(selectedRule?.id ?? rules[0]?.id ?? '');
  }, [resetDraft, rules, selectedRule?.id]);

  const updateDraft = useCallback((patch: Partial<AdminValidationRuleDraft>) => {
    setDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const updateParam = useCallback((index: number, patch: Partial<AdminValidationRuleParameter>) => {
    setDraft((previous) => {
      if (!previous) return previous;
      const params = [...previous.params];
      const current = params[index] ?? {
        key: `param${index + 1}`,
        name: '',
        type: '',
      };
      params[index] = { ...current, ...patch, key: current.key };
      return { ...previous, params };
    });
  }, []);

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
  }, []);

  const removeParam = useCallback((index: number) => {
    setDraft((previous) =>
      previous
        ? { ...previous, params: previous.params.filter((_, current) => current !== index) }
        : previous,
    );
  }, []);

  return (
    <section className="dictionary-page dictionary-management-page">
      <AdminSplitPane className="admin-validation-rule-page">
        <div className="dictionary-catalog-list admin-validation-rule-page__list">
          <div className="dictionary-section-title">
            <span>校验规则</span>
            <div className="dictionary-menu-tools">
              <Tooltip title="新建规则">
                <Button type="text" size="small" icon={<Plus size={16} />} onClick={openCreate} />
              </Tooltip>
              <Tooltip title="刷新">
                <Button
                  type="text"
                  size="small"
                  icon={<RefreshCw size={16} />}
                  onClick={() => void loadRules(true)}
                />
              </Tooltip>
            </div>
          </div>
          <div className="dictionary-catalog-list__filters">
            <Input
              allowClear
              placeholder="请输入规则名称"
              value={filtersDraft.ruleName}
              onChange={(event) =>
                setFiltersDraft((previous) => ({ ...previous, ruleName: event.target.value }))
              }
            />
            <Select
              allowClear
              placeholder="请选择类别"
              value={filtersDraft.ruleType || undefined}
              options={ruleTypeOptions.map((item) => ({ label: item, value: item }))}
              onChange={(value) =>
                setFiltersDraft((previous) => ({
                  ...previous,
                  ruleType: String(value ?? ''),
                }))
              }
            />
            <div className="dictionary-catalog-list__filter-actions">
              <Button
                type="primary"
                icon={<Search size={16} />}
                onClick={() => setFilters(filtersDraft)}
              >
                搜索
              </Button>
              <Button
                icon={<RotateCcw size={16} />}
                onClick={() => {
                  setFiltersDraft(EMPTY_FILTERS);
                  setFilters(EMPTY_FILTERS);
                }}
              >
                重置
              </Button>
            </div>
          </div>
          <div className="dictionary-catalog-table">
            <div className="dictionary-catalog-table__head">
              <span>规则名称</span>
              <span style={{ textAlign: 'center' }}>类别</span>
            </div>
            <div className="dictionary-catalog-table__body">
              {loading ? (
                <div className="dictionary-empty">正在加载...</div>
              ) : rules.length ? (
                rules.map((rule) => (
                  <button
                    key={rule.id}
                    type="button"
                    className={`dictionary-catalog-table__row ${
                      selectedRule?.id === rule.id ? 'dictionary-catalog-table__row--selected' : ''
                    }`}
                    onClick={() => {
                      setSelectedId(rule.id);
                      setDraft(null);
                    }}
                  >
                    <span className="dictionary-catalog-table__row-title">
                      {rule.ruleName || '未命名规则'}
                    </span>
                    <span style={{ textAlign: 'center' }}>{rule.ruleType || '-'}</span>
                  </button>
                ))
              ) : (
                <div className="dictionary-empty">暂无数据。</div>
              )}
            </div>
          </div>
        </div>

        <div className="dictionary-detail-panel admin-validation-rule-page__detail">
          <div className="dictionary-section-title">
            <span>{isEditing ? '编辑校验规则' : '规则详情'}</span>
            <div className="dictionary-menu-tools">
              <Tooltip title="编辑">
                <Button type="text" size="small" icon={<Pencil size={16} />} onClick={openEdit} />
              </Tooltip>
              <Tooltip title="复制">
                <Button
                  type="text"
                  size="small"
                  icon={<Copy size={16} />}
                  onClick={() => {
                    if (!selectedRule) return;
                    const nextDraft = {
                      ...cloneRuleForEdit(selectedRule),
                      id: `rule-copy-${Date.now().toString(36)}`,
                      ruleId: `${selectedRule.ruleId || 'RULE'}_COPY`,
                      ruleName: `${selectedRule.ruleName || '新建校验规则'}-副本`,
                    };
                    setSelectedId(nextDraft.id);
                    setDraft(nextDraft);
                  }}
                />
              </Tooltip>
              <Tooltip title="删除">
                <Popconfirm
                  title={`删除规则（${selectedRule?.ruleName || ''}）？`}
                  onConfirm={() =>
                    void (selectedRule ? removeRule(selectedRule) : Promise.resolve())
                  }
                >
                  <Button type="text" danger size="small" icon={<Trash2 size={16} />} />
                </Popconfirm>
              </Tooltip>
              {isEditing ? (
                <Tooltip title="取消编辑">
                  <Button type="text" size="small" icon={<X size={16} />} onClick={cancelDraft} />
                </Tooltip>
              ) : null}
            </div>
          </div>

          {activeRule ? (
            <div style={{ padding: 12, overflow: 'auto' }}>
              <Form form={form} layout="vertical" initialValues={activeRule}>
                <div
                  className="dictionary-catalog-list__filters"
                  style={{ padding: 0, borderBottom: 0 }}
                >
                  <Form.Item
                    label="编码"
                    name="ruleId"
                    rules={[{ required: true, message: '请输入编码' }]}
                  >
                    <Input disabled={!isEditing && !selectedRule?.id.startsWith('rule-new-')} />
                  </Form.Item>
                  <Form.Item
                    label="类别"
                    name="ruleType"
                    rules={[{ required: true, message: '请选择类别' }]}
                  >
                    <Select
                      allowClear
                      showSearch
                      options={ruleTypeOptions.map((item) => ({ label: item, value: item }))}
                      onChange={(value) => updateDraft({ ruleType: String(value ?? '') })}
                      disabled={!isEditing}
                    />
                  </Form.Item>
                  <Form.Item
                    label="名称"
                    name="ruleName"
                    rules={[{ required: true, message: '请输入名称' }]}
                  >
                    <Input disabled={!isEditing && !selectedRule?.id.startsWith('rule-new-')} />
                  </Form.Item>
                  <Form.Item label="不符合提示" name="faultMessage">
                    <Input disabled={!isEditing && !selectedRule?.id.startsWith('rule-new-')} />
                  </Form.Item>
                </div>
                <Form.Item label="参数" style={{ marginBottom: 12 }}>
                  <Card size="small" style={{ borderRadius: 8 }}>
                    <div
                      className="dictionary-menu-tools"
                      style={{ justifyContent: 'space-between' }}
                    >
                      <span />
                      {isEditing ? (
                        <Tooltip title="新增参数">
                          <Button
                            type="text"
                            size="small"
                            icon={<Plus size={16} />}
                            onClick={addParam}
                          />
                        </Tooltip>
                      ) : null}
                    </div>
                    <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                      {activeParams.map((item, index) => (
                        <Space key={`${item.key}-${index}`} align="start" style={{ width: '100%' }}>
                          <Input
                            placeholder="参数名"
                            value={item.name}
                            disabled={!isEditing}
                            style={{ width: 200 }}
                            onChange={(event) => updateParam(index, { name: event.target.value })}
                          />
                          <Select
                            placeholder="参数类型"
                            value={item.type || undefined}
                            options={PARAM_TYPES.map((type) => ({ label: type, value: type }))}
                            disabled={!isEditing}
                            style={{ width: 220 }}
                            onChange={(value) => updateParam(index, { type: String(value ?? '') })}
                          />
                          {isEditing ? (
                            <Button
                              type="text"
                              danger
                              icon={<Trash2 size={16} />}
                              onClick={() => removeParam(index)}
                            />
                          ) : null}
                        </Space>
                      ))}
                    </div>
                  </Card>
                </Form.Item>
                <Form.Item
                  label="脚本"
                  name="ruleFormula"
                  rules={[{ required: true, message: '请输入脚本' }]}
                >
                  <ExpressionDialog
                    value={activeRule.ruleFormula}
                    variables={activeParams
                      .filter((item) => item.key && item.name && item.type)
                      .map((item) => ({ ...item, value: '' }))}
                    variableValueEditable
                    trigger={({ value: triggerValue, openDialog }) => (
                      <Input.TextArea
                        value={triggerValue}
                        readOnly
                        rows={6}
                        disabled={!isEditing}
                        onClick={isEditing ? openDialog : undefined}
                      />
                    )}
                    onConfirm={(formula) => {
                      updateDraft({ ruleFormula: formula });
                      form.setFieldValue('ruleFormula', formula);
                    }}
                  />
                </Form.Item>
                <Form.Item label="说明" name="ruleDesc">
                  <Input.TextArea rows={4} disabled={!isEditing} />
                </Form.Item>
                {isEditing ? (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <Button onClick={cancelDraft}>取消</Button>
                    <Button type="primary" loading={saving} onClick={() => void saveDraft()}>
                      保存
                    </Button>
                  </div>
                ) : null}
              </Form>
            </div>
          ) : (
            <div className="dictionary-empty dictionary-empty--large">请选择左侧规则。</div>
          )}
        </div>
      </AdminSplitPane>
    </section>
  );
}
