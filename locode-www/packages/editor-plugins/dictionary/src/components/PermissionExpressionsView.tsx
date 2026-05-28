import { Button, Input, message as antdMessage } from 'antd';
import { FormulaDialog, getFormulaDialogService } from '@shenbi/formula-dialog';
import type { FormulaExpressionValue } from '@shenbi/formula-dialog';
import { Check, Copy, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PermissionExpression } from '../types';
import { DictionarySplitPane } from './DictionarySplitPane';

interface PermissionExpressionFilters {
  name: string;
}

type PermissionExpressionDraft = PermissionExpression;

const EMPTY_PERMISSION_FILTERS: PermissionExpressionFilters = {
  name: '',
};

function createPermissionExpressionId(): string {
  return `permission-expression-new-${Date.now().toString(36)}`;
}

function createDraftPermissionExpression(): PermissionExpressionDraft {
  return {
    id: createPermissionExpressionId(),
    name: '新建权限表达式',
    expression: '',
    description: '',
  };
}

function isTemporaryExpressionId(id: string): boolean {
  return id.startsWith('permission-expression-new-');
}

function toPermissionExpression(value: FormulaExpressionValue): PermissionExpression {
  return {
    id: value.id,
    name: value.name,
    expression: value.expression,
    description: value.description,
  };
}

function toFormulaExpressionValue(
  value: PermissionExpression,
  options: { create?: boolean } = {},
): FormulaExpressionValue {
  return {
    id: options.create && isTemporaryExpressionId(value.id) ? '' : value.id,
    name: value.name,
    expression: value.expression,
    description: value.description,
  };
}
function clonePermissionExpressionForEdit(
  expression: PermissionExpression,
): PermissionExpressionDraft {
  return { ...expression };
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function matchesText(source: string, keyword: string): boolean {
  const normalizedKeyword = normalizeText(keyword);
  return !normalizedKeyword || normalizeText(source).includes(normalizedKeyword);
}

function getDefaultSelectedId(expressions: PermissionExpression[]): string {
  return expressions[0]?.id ?? '';
}

export function PermissionExpressionsView() {
  const formulaService = useMemo(() => getFormulaDialogService(), []);
  const [expressions, setExpressions] = useState<PermissionExpression[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draftFilters, setDraftFilters] =
    useState<PermissionExpressionFilters>(EMPTY_PERMISSION_FILTERS);
  const [filters, setFilters] = useState<PermissionExpressionFilters>(EMPTY_PERMISSION_FILTERS);
  const [expressionDraft, setExpressionDraft] = useState<PermissionExpressionDraft | null>(null);
  const [editingExpressionId, setEditingExpressionId] = useState<string | null>(null);
  const [expressionDialogOpen, setExpressionDialogOpen] = useState(false);
  const [viewExpressionDialogOpen, setViewExpressionDialogOpen] = useState(false);
  const [loadingExpressions, setLoadingExpressions] = useState(false);
  const [listError, setListError] = useState('');
  const [savingExpression, setSavingExpression] = useState(false);
  const [deletingExpressionId, setDeletingExpressionId] = useState<string | null>(null);

  const filteredExpressions = useMemo(
    () => expressions.filter((expression) => matchesText(expression.name, filters.name)),
    [expressions, filters],
  );

  const selectedExpression = useMemo(
    () => expressions.find((expression) => expression.id === selectedId) ?? null,
    [expressions, selectedId],
  );
  const activeExpression = expressionDraft ?? selectedExpression;
  const isEditing = Boolean(expressionDraft);

  useEffect(() => {
    if (expressionDraft) {
      return;
    }
    if (selectedId && filteredExpressions.some((expression) => expression.id === selectedId)) {
      return;
    }
    setSelectedId(getDefaultSelectedId(filteredExpressions));
  }, [expressionDraft, filteredExpressions, selectedId]);

  const notifySuccess = useCallback((message: string) => {
    void antdMessage.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    void antdMessage.warning(message);
  }, []);

  const notifyError = useCallback((message: string) => {
    void antdMessage.error(message);
  }, []);

  const loadExpressions = useCallback(async () => {
    setLoadingExpressions(true);
    setListError('');
    try {
      const nextExpressions = await formulaService.listFormulas?.({});
      const normalizedExpressions = (nextExpressions ?? []).map(toPermissionExpression);
      setExpressions(normalizedExpressions);
      setSelectedId(getDefaultSelectedId(normalizedExpressions));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '权限表达式加载失败';
      setExpressions([]);
      setSelectedId('');
      setListError(message);
    } finally {
      setLoadingExpressions(false);
    }
  }, [formulaService]);

  useEffect(() => {
    void loadExpressions();
  }, [loadExpressions]);

  const applyFilters = useCallback(() => {
    setFilters(draftFilters);
  }, [draftFilters]);

  const resetFilters = useCallback(() => {
    setDraftFilters(EMPTY_PERMISSION_FILTERS);
    setFilters(EMPTY_PERMISSION_FILTERS);
  }, []);

  const openCreateExpression = useCallback(() => {
    const nextDraft = createDraftPermissionExpression();
    setDraftFilters(EMPTY_PERMISSION_FILTERS);
    setFilters(EMPTY_PERMISSION_FILTERS);
    setSelectedId(nextDraft.id);
    setEditingExpressionId(null);
    setExpressionDraft(nextDraft);
    setExpressionDialogOpen(false);
    setViewExpressionDialogOpen(false);
  }, []);

  const openEditExpression = useCallback((expression: PermissionExpression) => {
    setSelectedId(expression.id);
    setEditingExpressionId(expression.id);
    setExpressionDraft(clonePermissionExpressionForEdit(expression));
    setExpressionDialogOpen(false);
    setViewExpressionDialogOpen(false);
  }, []);

  const cancelExpressionDraft = useCallback(() => {
    if (!editingExpressionId) {
      setSelectedId(getDefaultSelectedId(expressions));
    }
    setEditingExpressionId(null);
    setExpressionDraft(null);
    setExpressionDialogOpen(false);
    setViewExpressionDialogOpen(false);
  }, [editingExpressionId, expressions]);

  const updateExpressionDraft = useCallback((patch: Partial<PermissionExpressionDraft>) => {
    setExpressionDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const saveExpressionDraft = useCallback(async () => {
    if (!expressionDraft || savingExpression) {
      return;
    }

    const name = expressionDraft.name.trim();
    const expressionText = expressionDraft.expression.trim();
    if (!name) {
      notifyWarning('请输入表达式名称。');
      return;
    }
    if (!expressionText) {
      notifyWarning('请输入表达式。');
      return;
    }

    const nextDraft: PermissionExpression = {
      id: expressionDraft.id,
      name,
      expression: expressionText,
      description: expressionDraft.description.trim(),
    };

    setSavingExpression(true);
    try {
      const savedExpression = editingExpressionId
        ? await (formulaService.updateFormula?.(toFormulaExpressionValue(nextDraft), {}) ??
            Promise.resolve(toFormulaExpressionValue(nextDraft)))
        : await (formulaService.createFormula?.(
            toFormulaExpressionValue(nextDraft, { create: true }),
            {},
          ) ?? Promise.resolve(toFormulaExpressionValue(nextDraft)));
      const nextExpression = toPermissionExpression(savedExpression);
      const normalizedExpression = {
        ...nextExpression,
        id: nextExpression.id || nextDraft.id || createPermissionExpressionId(),
      };

      setExpressions((previous) =>
        editingExpressionId
          ? previous.map((expression) =>
              expression.id === editingExpressionId ? normalizedExpression : expression,
            )
          : [normalizedExpression, ...previous],
      );
      setSelectedId(normalizedExpression.id);
      setEditingExpressionId(null);
      setExpressionDraft(null);
      setExpressionDialogOpen(false);
      setViewExpressionDialogOpen(false);
      notifySuccess(editingExpressionId ? '已更新权限表达式。' : '已新增权限表达式。');
    } catch (reason) {
      notifyError(reason instanceof Error ? reason.message : '权限表达式保存失败');
    } finally {
      setSavingExpression(false);
    }
  }, [
    editingExpressionId,
    expressionDraft,
    formulaService,
    notifyError,
    notifySuccess,
    notifyWarning,
    savingExpression,
  ]);
  const deleteExpression = useCallback(
    async (expression: PermissionExpression) => {
      if (deletingExpressionId) {
        return;
      }
      setDeletingExpressionId(expression.id);
      try {
        if (expression.id) {
          await formulaService.deleteFormula?.(expression.id, {});
        }
        const nextExpressions = expressions.filter((item) => item.id !== expression.id);
        setExpressions(nextExpressions);
        setEditingExpressionId(null);
        setExpressionDraft(null);
        setExpressionDialogOpen(false);
        setViewExpressionDialogOpen(false);
        setSelectedId(getDefaultSelectedId(nextExpressions));
        notifySuccess('已删除权限表达式。');
      } catch (reason) {
        notifyError(reason instanceof Error ? reason.message : '权限表达式删除失败');
      } finally {
        setDeletingExpressionId(null);
      }
    },
    [deletingExpressionId, expressions, formulaService, notifyError, notifySuccess],
  );
  return (
    <section
      className="dictionary-page dictionary-permission-page"
      data-testid="permission-expressions"
    >
      <DictionarySplitPane
        defaultLeftWidth={460}
        minLeftWidth={360}
        minRightWidth={620}
        resizerLabel="调整权限表达式列表宽度"
      >
        <div className="dictionary-catalog-list dictionary-permission-list">
          <div className="dictionary-section-title">
            <span>权限表达式列表</span>
            <div className="dictionary-menu-tools">
              <Button
                size="small"
                type="text"
                title="新增权限表达式"
                icon={<Plus size={14} />}
                onClick={openCreateExpression}
              />
            </div>
          </div>

          <div className="dictionary-catalog-list__filters dictionary-permission-list__filters">
            <Input
              size="small"
              allowClear
              placeholder="请输入表达式名称"
              value={draftFilters.name}
              onChange={(event) => setDraftFilters({ name: event.target.value })}
            />
            <div className="dictionary-catalog-list__filter-actions dictionary-permission-list__filter-actions">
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

          <div
            className="dictionary-permission-list-table"
            data-testid="permission-expression-table"
          >
            <div className="dictionary-permission-list-table__head">
              <span>表达式名称</span>
              <span>表达式</span>
            </div>
            <div className="dictionary-permission-list-table__body">
              {loadingExpressions ? (
                <div className="dictionary-empty">权限表达式加载中...</div>
              ) : null}
              {!loadingExpressions && listError ? (
                <div className="dictionary-empty">{listError}</div>
              ) : null}
              {!loadingExpressions && !listError
                ? filteredExpressions.map((expression) => {
                    const selected = !expressionDraft && selectedId === expression.id;
                    return (
                      <div
                        key={expression.id}
                        role="button"
                        tabIndex={0}
                        title={expression.description || expression.expression}
                        className={`dictionary-permission-list-table__row ${
                          selected ? 'dictionary-permission-list-table__row--selected' : ''
                        }`}
                        onClick={() => {
                          setSelectedId(expression.id);
                          setEditingExpressionId(null);
                          setExpressionDraft(null);
                          setExpressionDialogOpen(false);
                          setViewExpressionDialogOpen(false);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedId(expression.id);
                            setEditingExpressionId(null);
                            setExpressionDraft(null);
                            setExpressionDialogOpen(false);
                            setViewExpressionDialogOpen(false);
                          }
                        }}
                      >
                        <span className="dictionary-permission-list-table__name">
                          {expression.name}
                        </span>
                        <span
                          className="dictionary-permission-list-table__expression"
                          title={expression.expression}
                        >
                          {expression.expression}
                        </span>
                      </div>
                    );
                  })
                : null}
              {!loadingExpressions && !listError && filteredExpressions.length === 0 ? (
                <div className="dictionary-empty">没有匹配的权限表达式。</div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="dictionary-detail-panel dictionary-permission-detail">
          <div className="dictionary-detail-summary">
            {activeExpression ? (
              <div className="dictionary-detail-summary__line">
                {isEditing ? (
                  <>
                    <Input
                      size="small"
                      className="dictionary-permission-detail__name-input"
                      value={expressionDraft!.name}
                      onChange={(event) => updateExpressionDraft({ name: event.target.value })}
                    />
                    <button
                      type="button"
                      title="保存权限表达式"
                      className="dictionary-icon-button"
                      disabled={savingExpression}
                      onClick={() => void saveExpressionDraft()}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      title="取消编辑权限表达式"
                      className="dictionary-icon-button"
                      onClick={cancelExpressionDraft}
                    >
                      <X size={13} />
                    </button>
                    <span className="dictionary-detail-summary__desc">
                      {expressionDraft!.expression || '待填写表达式'}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="dictionary-detail-summary__name">{activeExpression.name}</span>
                    <button
                      type="button"
                      title="编辑权限表达式信息"
                      className="dictionary-icon-button"
                      onClick={() => openEditExpression(activeExpression as PermissionExpression)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="删除权限表达式"
                      className="dictionary-icon-button dictionary-icon-button--danger"
                      disabled={deletingExpressionId === activeExpression.id}
                      onClick={() =>
                        void deleteExpression(activeExpression as PermissionExpression)
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                    <span className="dictionary-detail-summary__desc">
                      {activeExpression.expression}
                    </span>
                    <button
                      type="button"
                      title="打开表达式编辑器"
                      className="dictionary-icon-button"
                      onClick={() => setViewExpressionDialogOpen(true)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="复制表达式"
                      className="dictionary-icon-button"
                      onClick={() =>
                        void navigator.clipboard?.writeText(activeExpression.expression)
                      }
                    >
                      <Copy size={13} />
                    </button>
                  </>
                )}
              </div>
            ) : (
              <span className="dictionary-detail-summary__empty">暂无选中权限表达式</span>
            )}
          </div>

          {activeExpression ? (
            <div className="dictionary-permission-detail__content">
              <label className="dictionary-permission-detail__block">
                <span>
                  <em>*</em> 表达式
                </span>
                {isEditing ? (
                  <div className="dictionary-permission-detail__expression-editor">
                    <button
                      type="button"
                      className={`dictionary-permission-detail__expression-preview ${
                        expressionDraft!.expression
                          ? ''
                          : 'dictionary-permission-detail__expression-preview--empty'
                      }`}
                      title="编辑表达式"
                      onClick={() => setExpressionDialogOpen(true)}
                    >
                      {expressionDraft!.expression || '请输入表达式'}
                    </button>
                    <Button
                      size="small"
                      type="primary"
                      ghost
                      icon={<Pencil size={13} />}
                      onClick={() => setExpressionDialogOpen(true)}
                    >
                      编辑表达式
                    </Button>
                  </div>
                ) : (
                  <div className="dictionary-permission-detail__readonly-expression">
                    <button
                      type="button"
                      title="打开表达式编辑器"
                      onClick={() => setViewExpressionDialogOpen(true)}
                    >
                      <pre>{activeExpression.expression}</pre>
                    </button>
                    <Button
                      size="small"
                      type="primary"
                      ghost
                      icon={<Pencil size={13} />}
                      onClick={() => setViewExpressionDialogOpen(true)}
                    >
                      编辑表达式
                    </Button>
                  </div>
                )}
              </label>

              <label className="dictionary-permission-detail__block">
                <span>描述</span>
                {isEditing ? (
                  <Input.TextArea
                    value={expressionDraft!.description}
                    placeholder="请输入描述"
                    rows={5}
                    onChange={(event) => updateExpressionDraft({ description: event.target.value })}
                  />
                ) : (
                  <p>{activeExpression.description || '暂无描述'}</p>
                )}
              </label>
            </div>
          ) : (
            <div className="dictionary-empty dictionary-empty--large">暂无权限表达式</div>
          )}
        </div>
      </DictionarySplitPane>
      <FormulaDialog
        open={expressionDialogOpen && isEditing && Boolean(expressionDraft)}
        value={expressionDraft}
        onCancel={() => setExpressionDialogOpen(false)}
        onConfirm={(nextDraft) => {
          updateExpressionDraft({
            name: nextDraft.name,
            expression: nextDraft.expression,
            description: nextDraft.description,
          });
          setExpressionDialogOpen(false);
        }}
      />
      <FormulaDialog
        open={viewExpressionDialogOpen && !isEditing && Boolean(selectedExpression)}
        value={selectedExpression}
        onCancel={() => setViewExpressionDialogOpen(false)}
        onConfirm={async (nextExpression) => {
          const name = nextExpression.name.trim();
          const expressionText = nextExpression.expression.trim();
          if (!name) {
            notifyWarning('请输入表达式名称。');
            return;
          }
          if (!expressionText) {
            notifyWarning('请输入表达式。');
            return;
          }
          const updatedExpression: PermissionExpression = {
            id: nextExpression.id,
            name,
            expression: expressionText,
            description: nextExpression.description.trim(),
          };
          try {
            const savedExpression = await (formulaService.updateFormula?.(
              toFormulaExpressionValue(updatedExpression),
              {},
            ) ?? Promise.resolve(toFormulaExpressionValue(updatedExpression)));
            const normalizedExpression = toPermissionExpression(savedExpression);
            setExpressions((previous) =>
              previous.map((expression) =>
                expression.id === normalizedExpression.id ? normalizedExpression : expression,
              ),
            );
            setSelectedId(normalizedExpression.id);
            setViewExpressionDialogOpen(false);
            notifySuccess('已更新权限表达式。');
          } catch (reason) {
            notifyError(reason instanceof Error ? reason.message : '权限表达式保存失败');
          }
        }}
      />
    </section>
  );
}
