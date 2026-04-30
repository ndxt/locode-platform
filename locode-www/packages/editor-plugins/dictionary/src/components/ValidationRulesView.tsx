import { Button, Input, Modal, Select, message as antdMessage } from 'antd';
import { ChevronLeft, ChevronRight, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { cloneValidationRules } from '../mock-data';
import type {
  ValidationParamType,
  ValidationRule,
  ValidationRuleCategory,
  ValidationRuleParameter,
} from '../types';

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

const VALIDATION_PAGE_SIZE = 14;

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
    ruleName: '',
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

export function ValidationRulesView() {
  const [rules, setRules] = useState(() => cloneValidationRules());
  const [draftFilters, setDraftFilters] = useState<ValidationFilters>(EMPTY_VALIDATION_FILTERS);
  const [filters, setFilters] = useState<ValidationFilters>(EMPTY_VALIDATION_FILTERS);
  const [currentPage, setCurrentPage] = useState(1);
  const [ruleDraft, setRuleDraft] = useState<ValidationRuleDraft | null>(null);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);

  const filteredRules = useMemo(
    () =>
      rules.filter(
        (rule) =>
          matchesText(rule.ruleName, filters.ruleName) &&
          (!filters.category || rule.category === filters.category),
      ),
    [filters, rules],
  );

  const pageCount = Math.max(1, Math.ceil(filteredRules.length / VALIDATION_PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, pageCount);
  const visibleRules = useMemo(() => {
    const start = (safeCurrentPage - 1) * VALIDATION_PAGE_SIZE;
    return filteredRules.slice(start, start + VALIDATION_PAGE_SIZE);
  }, [filteredRules, safeCurrentPage]);

  const notifySuccess = useCallback((message: string) => {
    void antdMessage.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    void antdMessage.warning(message);
  }, []);

  const openCreateRule = useCallback(() => {
    setEditingRuleId(null);
    setRuleDraft(createDraftRule());
  }, []);

  const openEditRule = useCallback((rule: ValidationRule) => {
    setEditingRuleId(rule.id);
    setRuleDraft(cloneRuleForEdit(rule));
  }, []);

  const closeRuleModal = useCallback(() => {
    setEditingRuleId(null);
    setRuleDraft(null);
  }, []);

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
    const expression = ruleDraft.expression.trim();
    const invalidMessage = ruleDraft.invalidMessage.trim();
    if (!ruleName) {
      notifyWarning('请输入规则名称。');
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
      ruleId: ruleDraft.ruleId.trim(),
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
    setCurrentPage(1);
    closeRuleModal();
    notifySuccess(editingRuleId ? '已更新校验规则。' : '已新增校验规则。');
  }, [closeRuleModal, editingRuleId, notifySuccess, notifyWarning, ruleDraft]);

  const deleteRule = useCallback(
    (rule: ValidationRule) => {
      setRules((previous) => previous.filter((item) => item.id !== rule.id));
      notifySuccess('已删除校验规则。');
    },
    [notifySuccess],
  );

  const applyFilters = useCallback(() => {
    setFilters(draftFilters);
    setCurrentPage(1);
  }, [draftFilters]);

  const resetFilters = useCallback(() => {
    setDraftFilters(EMPTY_VALIDATION_FILTERS);
    setFilters(EMPTY_VALIDATION_FILTERS);
    setCurrentPage(1);
  }, []);

  return (
    <section className="dictionary-page dictionary-validation-page" data-testid="validation-rules">
      <div className="dictionary-validation-toolbar">
        <label className="dictionary-validation-filter">
          <span>规则名称：</span>
          <Input
            value={draftFilters.ruleName}
            placeholder="请输入规则名称"
            onChange={(event) =>
              setDraftFilters((previous) => ({ ...previous, ruleName: event.target.value }))
            }
          />
        </label>
        <label className="dictionary-validation-filter">
          <span>规则类别：</span>
          <Select
            allowClear
            value={draftFilters.category || undefined}
            placeholder="请选择规则类别"
            options={getCategoryOptions()}
            onChange={(value) =>
              setDraftFilters((previous) => ({
                ...previous,
                category: (value as ValidationRuleCategory | undefined) ?? '',
              }))
            }
          />
        </label>
        <Button type="primary" icon={<Search size={14} />} onClick={applyFilters}>
          搜索
        </Button>
        <Button icon={<RotateCcw size={14} />} onClick={resetFilters}>
          重置
        </Button>
        <Button
          type="primary"
          className="dictionary-validation-toolbar__create"
          icon={<Plus size={14} />}
          onClick={openCreateRule}
        >
          新增
        </Button>
      </div>

      <div className="dictionary-validation-table" data-testid="validation-rule-table">
        <div className="dictionary-validation-table__head">
          <span>序号</span>
          <span>规则ID</span>
          <span>规则名称</span>
          <span>规则类别</span>
          <span>规则表达式</span>
          <span>规则说明</span>
          <span>操作</span>
        </div>
        <div className="dictionary-validation-table__body">
          {visibleRules.length > 0 ? (
            visibleRules.map((rule, index) => (
              <div key={rule.id} className="dictionary-validation-table__row">
                <span>{(safeCurrentPage - 1) * VALIDATION_PAGE_SIZE + index + 1}</span>
                <span title={rule.ruleId}>{rule.ruleId}</span>
                <span title={rule.ruleName}>{rule.ruleName}</span>
                <span>{rule.category}</span>
                <span title={rule.expression}>{rule.expression}</span>
                <span title={rule.description}>{rule.description || '-'}</span>
                <span className="dictionary-row-actions">
                  <button
                    type="button"
                    className="dictionary-icon-button"
                    title="编辑规则"
                    onClick={() => openEditRule(rule)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="dictionary-icon-button dictionary-icon-button--danger"
                    title="删除规则"
                    onClick={() => deleteRule(rule)}
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              </div>
            ))
          ) : (
            <div className="dictionary-empty dictionary-empty--large">暂无校验规则</div>
          )}
        </div>
      </div>

      <div className="dictionary-validation-pagination">
        <span>总共 {filteredRules.length} 条</span>
        <button
          type="button"
          className="dictionary-validation-pagination__button"
          disabled={safeCurrentPage <= 1}
          aria-label="上一页"
          onClick={() => setCurrentPage((previous) => Math.max(1, previous - 1))}
        >
          <ChevronLeft size={15} />
        </button>
        <span className="dictionary-validation-pagination__page">{safeCurrentPage}</span>
        <button
          type="button"
          className="dictionary-validation-pagination__button"
          disabled={safeCurrentPage >= pageCount}
          aria-label="下一页"
          onClick={() => setCurrentPage((previous) => Math.min(pageCount, previous + 1))}
        >
          <ChevronRight size={15} />
        </button>
      </div>

      <Modal
        width={800}
        title={editingRuleId ? '编辑校验规则' : '新增校验规则'}
        open={Boolean(ruleDraft)}
        onCancel={closeRuleModal}
        footer={[
          <Button key="cancel" onClick={closeRuleModal}>
            取消
          </Button>,
          <Button key="confirm" type="primary" onClick={saveRuleDraft}>
            确定
          </Button>,
        ]}
      >
        {ruleDraft ? (
          <div className="dictionary-validation-modal">
            <div className="dictionary-validation-modal__grid">
              <label className="dictionary-validation-modal__field">
                <span>
                  <em>*</em> 名称：
                </span>
                <Input
                  value={ruleDraft.ruleName}
                  placeholder="请输入名称"
                  onChange={(event) => updateRuleDraft({ ruleName: event.target.value })}
                />
              </label>
              <label className="dictionary-validation-modal__field">
                <span>
                  <em>*</em> 类别：
                </span>
                <Select
                  value={ruleDraft.category || undefined}
                  placeholder="请选择类别"
                  options={getCategoryOptions()}
                  showSearch
                  onChange={(value) =>
                    updateRuleDraft({ category: value as ValidationRuleCategory })
                  }
                />
              </label>
            </div>

            <div className="dictionary-validation-param-section">
              <div className="dictionary-validation-param-section__title">
                <span>参数描述：</span>
                <button type="button" title="新增参数" onClick={addParamDraft}>
                  <Plus size={16} />
                </button>
              </div>
              <div className="dictionary-validation-param-table">
                <div className="dictionary-validation-param-table__head">
                  <span>序号</span>
                  <span>参数名称</span>
                  <span>参数类型</span>
                  <span>操作</span>
                </div>
                {ruleDraft.params.length > 0 ? (
                  ruleDraft.params.map((param, index) => (
                    <div key={param.id} className="dictionary-validation-param-table__row">
                      <span>
                        <em>*</em> {index + 1}：
                      </span>
                      <Input
                        value={param.name}
                        placeholder="请输入参数名称"
                        onChange={(event) =>
                          updateParamDraft(param.id, { name: event.target.value })
                        }
                      />
                      <Select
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
                    </div>
                  ))
                ) : (
                  <div className="dictionary-validation-param-table__empty">暂无参数</div>
                )}
              </div>
            </div>

            <label className="dictionary-validation-modal__textarea">
              <span>
                <em>*</em> 脚本：
              </span>
              <Input.TextArea
                value={ruleDraft.expression}
                placeholder="请输入脚本"
                rows={2}
                onChange={(event) => updateRuleDraft({ expression: event.target.value })}
              />
            </label>
            <label className="dictionary-validation-modal__textarea">
              <span>
                <em>*</em> 不符合提示：
              </span>
              <Input
                value={ruleDraft.invalidMessage}
                placeholder="请输入不符合提示信息"
                onChange={(event) => updateRuleDraft({ invalidMessage: event.target.value })}
              />
            </label>
            <label className="dictionary-validation-modal__textarea">
              <span>说明：</span>
              <Input.TextArea
                value={ruleDraft.description}
                placeholder="请输入说明"
                rows={4}
                onChange={(event) => updateRuleDraft({ description: event.target.value })}
              />
            </label>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
