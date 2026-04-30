import { Button, Input, Select, message as antdMessage } from 'antd';
import {
  Binary,
  Check,
  Copy,
  KeyRound,
  Link,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloneValidationRules } from '../mock-data';
import type {
  ValidationParamType,
  ValidationRule,
  ValidationRuleCategory,
  ValidationRuleParameter,
} from '../types';
import { DictionarySplitPane } from './DictionarySplitPane';
import { ValidationExpressionDialog } from './ValidationExpressionDialog';

const VALIDATION_RULE_CATEGORIES: ValidationRuleCategory[] = [
  '业务类型',
  '数值校验',
  '字符串校验',
  '字段属性关系',
  '其他类别',
];

const VALIDATION_PARAM_TYPES: ValidationParamType[] = [
  '日期型',
  '字符串',
  '双精度浮点型',
  '整型',
  '浮点型',
  '长整型',
  '日期时间型',
  '布尔型',
];

const CATEGORY_ICONS: Record<ValidationRuleCategory, LucideIcon> = {
  业务类型: KeyRound,
  数值校验: Binary,
  字符串校验: Type,
  字段属性关系: Link,
  其他类别: Tag,
};

interface ValidationFilters {
  ruleName: string;
  category: ValidationRuleCategory | '';
}

interface ValidationRuleParameterDraft {
  id: string;
  name: string;
  type: ValidationParamType | '';
}

interface ValidationRuleDraft {
  id: string;
  ruleId: string;
  ruleName: string;
  category: ValidationRuleCategory | '';
  expression: string;
  description: string;
  invalidMessage: string;
  params: ValidationRuleParameterDraft[];
}

const EMPTY_VALIDATION_FILTERS: ValidationFilters = {
  ruleName: '',
  category: '',
};

function createValidationRuleId(): string {
  return `validation-new-${Date.now().toString(36)}`;
}

function createValidationRuleCode(): string {
  return `rule_${Date.now().toString(36)}`;
}

function createValidationParamId(): string {
  return `validation-param-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getDefaultSelectedId(rules: ValidationRule[]): string {
  return rules[0]?.id ?? '';
}

function createDraftParam(name = 'a'): ValidationRuleParameterDraft {
  return {
    id: createValidationParamId(),
    name,
    type: '',
  };
}

function createDraftRule(): ValidationRuleDraft {
  return {
    id: createValidationRuleId(),
    ruleId: createValidationRuleCode(),
    ruleName: '新建校验规则',
    category: '',
    expression: '',
    description: '',
    invalidMessage: '',
    params: [createDraftParam()],
  };
}

function cloneRuleForEdit(rule: ValidationRule): ValidationRuleDraft {
  return {
    ...rule,
    params: rule.params.map((param) => ({ ...param })),
  };
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function matchesText(source: string, keyword: string): boolean {
  const normalizedKeyword = normalizeText(keyword);
  return !normalizedKeyword || normalizeText(source).includes(normalizedKeyword);
}

function getCategoryOptions() {
  return VALIDATION_RULE_CATEGORIES.map((category) => ({
    value: category,
    label: category,
  }));
}

function getParamTypeOptions() {
  return VALIDATION_PARAM_TYPES.map((type) => ({
    value: type,
    label: type,
  }));
}

function getCategoryIcon(category: ValidationRuleCategory | '') {
  return category ? CATEGORY_ICONS[category] : ListChecks;
}

export function ValidationRulesView() {
  const [rules, setRules] = useState(() => cloneValidationRules());
  const [selectedId, setSelectedId] = useState(() => getDefaultSelectedId(rules));
  const [draftFilters, setDraftFilters] = useState<ValidationFilters>(EMPTY_VALIDATION_FILTERS);
  const [filters, setFilters] = useState<ValidationFilters>(EMPTY_VALIDATION_FILTERS);
  const [ruleDraft, setRuleDraft] = useState<ValidationRuleDraft | null>(null);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [expressionDialogOpen, setExpressionDialogOpen] = useState(false);

  const filteredRules = useMemo(
    () =>
      rules.filter(
        (rule) =>
          matchesText(rule.ruleName, filters.ruleName) &&
          (!filters.category || rule.category === filters.category),
      ),
    [filters, rules],
  );

  const categoryOrder = useMemo(() => {
    const order = new Map<ValidationRuleCategory, number>();
    for (const rule of rules) {
      if (!order.has(rule.category)) {
        order.set(rule.category, order.size);
      }
    }
    return order;
  }, [rules]);

  const groupedRules = useMemo(() => {
    const ruleOrder = new Map(rules.map((rule, index) => [rule.id, index] as const));
    return [...filteredRules].sort(
      (first, second) =>
        (categoryOrder.get(first.category) ?? 0) - (categoryOrder.get(second.category) ?? 0) ||
        (ruleOrder.get(first.id) ?? 0) - (ruleOrder.get(second.id) ?? 0),
    );
  }, [categoryOrder, filteredRules, rules]);

  const selectedRule = useMemo(
    () => rules.find((rule) => rule.id === selectedId) ?? null,
    [rules, selectedId],
  );
  const activeRule = ruleDraft ?? selectedRule;
  const isEditing = Boolean(ruleDraft);

  useEffect(() => {
    if (ruleDraft) {
      return;
    }
    if (selectedId && groupedRules.some((rule) => rule.id === selectedId)) {
      return;
    }
    setSelectedId(getDefaultSelectedId(groupedRules));
  }, [groupedRules, ruleDraft, selectedId]);

  const notifySuccess = useCallback((message: string) => {
    void antdMessage.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    void antdMessage.warning(message);
  }, []);

  const openCreateRule = useCallback(() => {
    const nextDraft = createDraftRule();
    setDraftFilters(EMPTY_VALIDATION_FILTERS);
    setFilters(EMPTY_VALIDATION_FILTERS);
    setSelectedId(nextDraft.id);
    setEditingRuleId(null);
    setRuleDraft(nextDraft);
    setExpressionDialogOpen(false);
  }, []);

  const openEditRule = useCallback((rule: ValidationRule) => {
    setSelectedId(rule.id);
    setEditingRuleId(rule.id);
    setRuleDraft(cloneRuleForEdit(rule));
    setExpressionDialogOpen(false);
  }, []);

  const cancelRuleDraft = useCallback(() => {
    if (!editingRuleId) {
      setSelectedId(getDefaultSelectedId(rules));
    }
    setEditingRuleId(null);
    setRuleDraft(null);
    setExpressionDialogOpen(false);
  }, [editingRuleId, rules]);

  const updateRuleDraft = useCallback((patch: Partial<ValidationRuleDraft>) => {
    setRuleDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const updateParamDraft = useCallback(
    (paramId: string, patch: Partial<ValidationRuleParameterDraft>) => {
      setRuleDraft((previous) =>
        previous
          ? {
              ...previous,
              params: previous.params.map((param) =>
                param.id === paramId ? { ...param, ...patch } : param,
              ),
            }
          : previous,
      );
    },
    [],
  );

  const addParamDraft = useCallback(() => {
    setRuleDraft((previous) =>
      previous
        ? {
            ...previous,
            params: [...previous.params, createDraftParam(`param${previous.params.length + 1}`)],
          }
        : previous,
    );
  }, []);

  const removeParamDraft = useCallback((paramId: string) => {
    setRuleDraft((previous) =>
      previous
        ? {
            ...previous,
            params: previous.params.filter((param) => param.id !== paramId),
          }
        : previous,
    );
  }, []);

  const saveRuleDraft = useCallback(() => {
    if (!ruleDraft) {
      return;
    }

    const ruleName = ruleDraft.ruleName.trim();
    const ruleId = ruleDraft.ruleId.trim();
    const expression = ruleDraft.expression.trim();
    const invalidMessage = ruleDraft.invalidMessage.trim();
    if (!ruleName) {
      notifyWarning('请输入规则名称。');
      return;
    }
    if (!ruleId) {
      notifyWarning('请输入规则ID。');
      return;
    }
    if (!ruleDraft.category) {
      notifyWarning('请选择规则类别。');
      return;
    }
    if (!expression) {
      notifyWarning('请输入脚本。');
      return;
    }
    if (!invalidMessage) {
      notifyWarning('请输入不符合提示信息。');
      return;
    }

    const params: ValidationRuleParameter[] = [];
    for (const param of ruleDraft.params) {
      const name = param.name.trim();
      if (!name) {
        notifyWarning('请输入参数名称。');
        return;
      }
      if (!param.type) {
        notifyWarning('请选择参数类型。');
        return;
      }
      params.push({
        id: param.id,
        name,
        type: param.type,
      });
    }

    const nextRule: ValidationRule = {
      id: ruleDraft.id,
      ruleId,
      ruleName,
      category: ruleDraft.category,
      expression,
      description: ruleDraft.description.trim(),
      invalidMessage,
      params,
    };

    setRules((previous) =>
      editingRuleId
        ? previous.map((rule) => (rule.id === editingRuleId ? nextRule : rule))
        : [nextRule, ...previous],
    );
    setSelectedId(nextRule.id);
    setEditingRuleId(null);
    setRuleDraft(null);
    setExpressionDialogOpen(false);
    notifySuccess(editingRuleId ? '已更新校验规则。' : '已新增校验规则。');
  }, [editingRuleId, notifySuccess, notifyWarning, ruleDraft]);

  const deleteRule = useCallback(
    (rule: ValidationRule) => {
      const nextRules = rules.filter((item) => item.id !== rule.id);
      setRules(nextRules);
      setEditingRuleId(null);
      setRuleDraft(null);
      setExpressionDialogOpen(false);
      setSelectedId(getDefaultSelectedId(nextRules));
      notifySuccess('已删除校验规则。');
    },
    [notifySuccess, rules],
  );

  const applyFilters = useCallback(() => {
    setFilters(draftFilters);
  }, [draftFilters]);

  const resetFilters = useCallback(() => {
    setDraftFilters(EMPTY_VALIDATION_FILTERS);
    setFilters(EMPTY_VALIDATION_FILTERS);
  }, []);

  const ActiveCategoryIcon = getCategoryIcon(activeRule?.category ?? '');

  return (
    <section className="dictionary-page dictionary-validation-page" data-testid="validation-rules">
      <DictionarySplitPane
        defaultLeftWidth={460}
        minLeftWidth={360}
        minRightWidth={620}
        resizerLabel="调整校验规则列表宽度"
      >
        <div className="dictionary-catalog-list dictionary-validation-list">
          <div className="dictionary-section-title">
            <span>校验规则列表</span>
            <div className="dictionary-menu-tools">
              <Button
                size="small"
                type="text"
                title="新增规则"
                icon={<Plus size={14} />}
                onClick={openCreateRule}
              />
            </div>
          </div>

          <div className="dictionary-catalog-list__filters">
            <Input
              size="small"
              allowClear
              placeholder="请输入规则名称"
              value={draftFilters.ruleName}
              onChange={(event) =>
                setDraftFilters((previous) => ({ ...previous, ruleName: event.target.value }))
              }
            />
            <Select
              size="small"
              allowClear
              placeholder="请选择规则类别"
              value={draftFilters.category || undefined}
              options={getCategoryOptions()}
              onChange={(value) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  category: (value as ValidationRuleCategory | undefined) ?? '',
                }))
              }
            />
            <div className="dictionary-catalog-list__filter-actions dictionary-validation-list__filter-actions">
              <Button
                size="small"
                type="primary"
                icon={<Search size={13} />}
                onClick={applyFilters}
              >
                搜索
              </Button>
              <Button size="small" icon={<RotateCcw size={13} />} onClick={resetFilters}>
                重置
              </Button>
            </div>
          </div>

          <div className="dictionary-validation-list-table" data-testid="validation-rule-table">
            <div className="dictionary-validation-list-table__head">
              <span>规则名称</span>
              <span>类型</span>
              <span>规则表达式</span>
            </div>
            <div className="dictionary-validation-list-table__body">
              {groupedRules.map((rule) => {
                const CategoryIcon = getCategoryIcon(rule.category);
                const selected = !ruleDraft && selectedId === rule.id;
                return (
                  <div
                    key={rule.id}
                    role="button"
                    tabIndex={0}
                    className={`dictionary-validation-list-table__row ${
                      selected ? 'dictionary-validation-list-table__row--selected' : ''
                    }`}
                    onClick={() => {
                      setSelectedId(rule.id);
                      setEditingRuleId(null);
                      setRuleDraft(null);
                      setExpressionDialogOpen(false);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedId(rule.id);
                        setEditingRuleId(null);
                        setRuleDraft(null);
                        setExpressionDialogOpen(false);
                      }
                    }}
                  >
                    <span className="dictionary-validation-list-table__name">{rule.ruleName}</span>
                    <span
                      className="dictionary-validation-list-table__category"
                      title={rule.category}
                      aria-label={rule.category}
                    >
                      <CategoryIcon size={13} />
                    </span>
                    <span title={rule.expression}>{rule.expression}</span>
                  </div>
                );
              })}
              {groupedRules.length === 0 ? (
                <div className="dictionary-empty">没有匹配的校验规则。</div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="dictionary-detail-panel dictionary-validation-detail">
          <div className="dictionary-detail-summary">
            {activeRule ? (
              <div className="dictionary-detail-summary__line">
                {isEditing ? (
                  <>
                    <Input
                      size="small"
                      className="dictionary-validation-detail__name-input"
                      value={ruleDraft!.ruleName}
                      onChange={(event) => updateRuleDraft({ ruleName: event.target.value })}
                    />
                    <button
                      type="button"
                      title="保存规则"
                      className="dictionary-icon-button"
                      onClick={saveRuleDraft}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      title="取消编辑"
                      className="dictionary-icon-button"
                      onClick={cancelRuleDraft}
                    >
                      <X size={13} />
                    </button>
                    <span className="dictionary-detail-summary__id">{ruleDraft!.ruleId}</span>
                    <span className="dictionary-detail-summary__category">
                      类别：
                      <Select
                        size="small"
                        value={ruleDraft!.category || undefined}
                        placeholder="请选择规则类别"
                        options={getCategoryOptions()}
                        onChange={(value) =>
                          updateRuleDraft({ category: value as ValidationRuleCategory })
                        }
                      />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="dictionary-detail-summary__name">{activeRule.ruleName}</span>
                    <button
                      type="button"
                      title="编辑规则信息"
                      className="dictionary-icon-button"
                      onClick={() => openEditRule(activeRule as ValidationRule)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="删除规则"
                      className="dictionary-icon-button dictionary-icon-button--danger"
                      onClick={() => deleteRule(activeRule as ValidationRule)}
                    >
                      <Trash2 size={13} />
                    </button>
                    <span className="dictionary-detail-summary__id">{activeRule.ruleId}</span>
                    <button
                      type="button"
                      title="复制规则ID"
                      className="dictionary-icon-button"
                      onClick={() => void navigator.clipboard?.writeText(activeRule.ruleId)}
                    >
                      <Copy size={13} />
                    </button>
                    <span className="dictionary-detail-summary__desc">
                      · {activeRule.expression}
                    </span>
                    <span className="dictionary-detail-summary__category">
                      <ActiveCategoryIcon size={13} />
                      类别：{activeRule.category}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <span className="dictionary-detail-summary__empty">暂无选中校验规则</span>
            )}
          </div>

          {activeRule ? (
            <div className="dictionary-validation-detail__content">
              <label className="dictionary-validation-detail__block">
                <span>
                  <em>*</em> 不符合提示
                </span>
                {isEditing ? (
                  <Input
                    size="small"
                    value={ruleDraft!.invalidMessage}
                    placeholder="请输入不符合提示信息"
                    onChange={(event) => updateRuleDraft({ invalidMessage: event.target.value })}
                  />
                ) : (
                  <p>{activeRule.invalidMessage}</p>
                )}
              </label>

              <label className="dictionary-validation-detail__block">
                <span>
                  <em>*</em> 脚本
                </span>
                {isEditing ? (
                  <div className="dictionary-validation-detail__script-editor">
                    <button
                      type="button"
                      className={`dictionary-validation-detail__script-preview ${
                        ruleDraft!.expression
                          ? ''
                          : 'dictionary-validation-detail__script-preview--empty'
                      }`}
                      title="编辑脚本"
                      onClick={() => setExpressionDialogOpen(true)}
                    >
                      {ruleDraft!.expression || '请输入脚本'}
                    </button>
                    <Button
                      size="small"
                      type="primary"
                      ghost
                      icon={<Pencil size={13} />}
                      onClick={() => setExpressionDialogOpen(true)}
                    >
                      编辑脚本
                    </Button>
                  </div>
                ) : (
                  <pre>{activeRule.expression}</pre>
                )}
              </label>

              <div className="dictionary-validation-detail__params">
                <div className="dictionary-validation-detail__params-title">
                  <span>参数描述</span>
                  {isEditing ? (
                    <button type="button" title="新增参数" onClick={addParamDraft}>
                      <Plus size={16} />
                    </button>
                  ) : null}
                </div>
                <div className="dictionary-validation-param-table">
                  <div className="dictionary-validation-param-table__head">
                    <span>序号</span>
                    <span>参数名称</span>
                    <span>参数类型</span>
                    <span>操作</span>
                  </div>
                  {activeRule.params.length > 0 ? (
                    activeRule.params.map((param, index) => (
                      <div key={param.id} className="dictionary-validation-param-table__row">
                        <span>{index + 1}</span>
                        {isEditing ? (
                          <>
                            <Input
                              size="small"
                              value={param.name}
                              placeholder="请输入参数名称"
                              onChange={(event) =>
                                updateParamDraft(param.id, { name: event.target.value })
                              }
                            />
                            <Select
                              size="small"
                              value={param.type || undefined}
                              placeholder="请选择字段类型"
                              options={getParamTypeOptions()}
                              showSearch
                              onChange={(value) =>
                                updateParamDraft(param.id, { type: value as ValidationParamType })
                              }
                            />
                            <button
                              type="button"
                              className="dictionary-icon-button dictionary-icon-button--danger"
                              title="删除参数"
                              onClick={() => removeParamDraft(param.id)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        ) : (
                          <>
                            <strong>{param.name}</strong>
                            <span>{param.type}</span>
                            <span>-</span>
                          </>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="dictionary-validation-param-table__empty">暂无参数</div>
                  )}
                </div>
              </div>

              <label className="dictionary-validation-detail__block">
                <span>说明</span>
                {isEditing ? (
                  <Input.TextArea
                    value={ruleDraft!.description}
                    placeholder="请输入说明"
                    rows={4}
                    onChange={(event) => updateRuleDraft({ description: event.target.value })}
                  />
                ) : (
                  <p>{activeRule.description || '暂无说明'}</p>
                )}
              </label>
            </div>
          ) : (
            <div className="dictionary-empty dictionary-empty--large">暂无校验规则</div>
          )}
        </div>
      </DictionarySplitPane>
      <ValidationExpressionDialog
        open={expressionDialogOpen && isEditing && Boolean(ruleDraft)}
        value={ruleDraft?.expression ?? ''}
        variables={ruleDraft?.params ?? []}
        onCancel={() => setExpressionDialogOpen(false)}
        onConfirm={(expression) => {
          updateRuleDraft({ expression });
          setExpressionDialogOpen(false);
        }}
      />
    </section>
  );
}
