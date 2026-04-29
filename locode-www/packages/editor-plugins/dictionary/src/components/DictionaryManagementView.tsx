import { Button, Input, InputNumber, Select, Switch, message as antdMessage } from 'antd';
import { Check, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  cloneDictionaries,
  cloneDictionaryDetails,
  DEFAULT_DICTIONARY_FIELD_LABELS,
} from '../mock-data';
import type {
  DictionaryCatalog,
  DictionaryCatalogType,
  DictionaryDetail,
  DictionaryDetailStatus,
  DictionaryFieldKey,
} from '../types';
import { DictionarySplitPane } from './DictionarySplitPane';

const CATALOG_TYPE_LABELS: Record<DictionaryCatalogType, string> = {
  list: '列表',
  tree: '树形',
};

const STATUS_LABELS: Record<DictionaryDetailStatus, string> = {
  enabled: '启用',
  disabled: '停用',
};

const FIELD_KEYS: DictionaryFieldKey[] = [
  'dataCode',
  'dataValue',
  'dataOrder',
  'parentCode',
  'extraCode',
  'dataDesc',
  'dataStatus',
];

interface DictionaryFilters {
  catalogCode: string;
  catalogName: string;
  catalogType: DictionaryCatalogType | '';
  applicationName: string;
}

interface DetailRow {
  detail: DictionaryDetail;
  depth: number;
}

const EMPTY_FILTERS: DictionaryFilters = {
  catalogCode: '',
  catalogName: '',
  catalogType: '',
  applicationName: '',
};

function createCatalogId(): string {
  return `dict-new-${Date.now().toString(36)}`;
}

function createDetailId(): string {
  return `detail-new-${Date.now().toString(36)}`;
}

function getDefaultSelectedId(dictionaries: DictionaryCatalog[]): string {
  return dictionaries[0]?.id ?? '';
}

function createDraftCatalog(order: number): DictionaryCatalog {
  const suffix = Date.now().toString(36);
  return {
    id: createCatalogId(),
    catalogCode: `DICT_${suffix.toUpperCase()}`,
    catalogName: '新建字典',
    catalogType: 'list',
    applicationNames: ['考勤管理'],
    catalogDesc: '新增的业务数据字典。',
    fieldLabels: { ...DEFAULT_DICTIONARY_FIELD_LABELS },
    order,
    status: 'enabled',
  };
}

function createDraftDetail(dictionaryId: string, order: number): DictionaryDetail {
  const suffix = Date.now().toString(36).toUpperCase();
  return {
    id: createDetailId(),
    dictionaryId,
    dataCode: `ITEM_${suffix}`,
    dataValue: '新建明细',
    dataOrder: order,
    parentCode: '',
    extraCode: '',
    dataDesc: '',
    dataStatus: 'enabled',
  };
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function matchesText(source: string, keyword: string): boolean {
  const normalizedKeyword = normalizeText(keyword);
  return !normalizedKeyword || normalizeText(source).includes(normalizedKeyword);
}

function sortDetails(details: DictionaryDetail[]): DictionaryDetail[] {
  return [...details].sort(
    (first, second) =>
      Number(first.dataOrder ?? 0) - Number(second.dataOrder ?? 0) ||
      first.dataCode.localeCompare(second.dataCode),
  );
}

function buildTreeRows(details: DictionaryDetail[]): DetailRow[] {
  const sorted = sortDetails(details);
  const byCode = new Set(sorted.map((detail) => detail.dataCode).filter(Boolean));
  const childrenByParent = new Map<string, DictionaryDetail[]>();
  const roots: DictionaryDetail[] = [];

  for (const detail of sorted) {
    const parentCode = detail.parentCode.trim();
    if (!parentCode || !byCode.has(parentCode)) {
      roots.push(detail);
      continue;
    }
    childrenByParent.set(parentCode, [...(childrenByParent.get(parentCode) ?? []), detail]);
  }

  const rows: DetailRow[] = [];
  const visit = (detail: DictionaryDetail, depth: number) => {
    rows.push({ detail, depth });
    for (const child of childrenByParent.get(detail.dataCode) ?? []) {
      visit(child, depth + 1);
    }
  };
  roots.forEach((detail) => visit(detail, 0));
  return rows;
}

function getCatalogTypeOptions() {
  return [
    { value: 'list', label: CATALOG_TYPE_LABELS.list },
    { value: 'tree', label: CATALOG_TYPE_LABELS.tree },
  ];
}

export function DictionaryManagementView() {
  const [dictionaries, setDictionaries] = useState(() => cloneDictionaries());
  const [details, setDetails] = useState(() => cloneDictionaryDetails());
  const [selectedId, setSelectedId] = useState(() => getDefaultSelectedId(dictionaries));
  const [draftFilters, setDraftFilters] = useState<DictionaryFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<DictionaryFilters>(EMPTY_FILTERS);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [detailDrafts, setDetailDrafts] = useState<Record<string, DictionaryDetail>>({});

  const applicationOptions = useMemo(() => {
    const names = new Set<string>();
    dictionaries.forEach((dictionary) =>
      dictionary.applicationNames.forEach((applicationName) => names.add(applicationName)),
    );
    return [...names].sort().map((name) => ({ value: name, label: name }));
  }, [dictionaries]);

  const filteredDictionaries = useMemo(
    () =>
      dictionaries.filter(
        (dictionary) =>
          matchesText(dictionary.catalogCode, filters.catalogCode) &&
          matchesText(dictionary.catalogName, filters.catalogName) &&
          (!filters.catalogType || dictionary.catalogType === filters.catalogType) &&
          (!filters.applicationName ||
            dictionary.applicationNames.includes(filters.applicationName)),
      ),
    [dictionaries, filters],
  );

  const selectedDictionary = useMemo(
    () => dictionaries.find((dictionary) => dictionary.id === selectedId) ?? dictionaries[0],
    [dictionaries, selectedId],
  );

  const selectedDetails = useMemo(
    () =>
      selectedDictionary
        ? details.filter((detail) => detail.dictionaryId === selectedDictionary.id)
        : [],
    [details, selectedDictionary],
  );

  const detailRows = useMemo<DetailRow[]>(() => {
    if (!selectedDictionary) {
      return [];
    }
    if (selectedDictionary.catalogType === 'tree') {
      return buildTreeRows(selectedDetails);
    }
    return sortDetails(selectedDetails).map((detail) => ({ detail, depth: 0 }));
  }, [selectedDetails, selectedDictionary]);

  useEffect(() => {
    if (selectedId && dictionaries.some((dictionary) => dictionary.id === selectedId)) {
      return;
    }
    setSelectedId(getDefaultSelectedId(dictionaries));
  }, [dictionaries, selectedId]);

  const notifySuccess = useCallback((message: string) => {
    void antdMessage.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    void antdMessage.warning(message);
  }, []);

  const createDictionary = useCallback(() => {
    const nextDictionary = createDraftCatalog(dictionaries.length + 1);
    setDictionaries((previous) => [...previous, nextDictionary]);
    setSelectedId(nextDictionary.id);
    setPendingDeleteId(null);
    notifySuccess('已新增字典。');
  }, [dictionaries.length, notifySuccess]);

  const updateDictionary = useCallback((id: string, patch: Partial<DictionaryCatalog>) => {
    setDictionaries((previous) =>
      previous.map((dictionary) =>
        dictionary.id === id ? { ...dictionary, ...patch } : dictionary,
      ),
    );
  }, []);

  const deleteDictionary = useCallback(
    (dictionary: DictionaryCatalog) => {
      setDictionaries((previous) => previous.filter((item) => item.id !== dictionary.id));
      setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== dictionary.id));
      setPendingDeleteId(null);
      notifySuccess(`已删除「${dictionary.catalogName}」。`);
    },
    [notifySuccess],
  );

  const createDetail = useCallback(() => {
    if (!selectedDictionary) {
      return;
    }
    const maxOrder = selectedDetails.reduce(
      (max, detail) => Math.max(max, Number(detail.dataOrder ?? 0)),
      0,
    );
    const nextDetail = createDraftDetail(selectedDictionary.id, maxOrder + 1);
    setDetails((previous) => [...previous, nextDetail]);
    setDetailDrafts((previous) => ({ ...previous, [nextDetail.id]: nextDetail }));
    notifySuccess('已新增字典明细。');
  }, [notifySuccess, selectedDetails, selectedDictionary]);

  const getDetailDraft = useCallback(
    (detail: DictionaryDetail) => detailDrafts[detail.id] ?? detail,
    [detailDrafts],
  );

  const updateDetailDraft = useCallback(
    (detail: DictionaryDetail, patch: Partial<DictionaryDetail>) => {
      setDetailDrafts((previous) => ({
        ...previous,
        [detail.id]: {
          ...getDetailDraft(detail),
          ...patch,
        },
      }));
    },
    [getDetailDraft],
  );

  const validateDetail = useCallback(
    (draft: DictionaryDetail): boolean => {
      if (!draft.dataCode.trim()) {
        notifyWarning('请输入明细编码。');
        return false;
      }
      if (!draft.dataValue.trim()) {
        notifyWarning('请输入明细名称。');
        return false;
      }
      const duplicated = selectedDetails.some(
        (detail) => detail.id !== draft.id && detail.dataCode === draft.dataCode.trim(),
      );
      if (duplicated) {
        notifyWarning('明细编码已存在。');
        return false;
      }
      if (selectedDictionary?.catalogType === 'tree') {
        const parentCode = draft.parentCode.trim();
        if (parentCode === draft.dataCode.trim()) {
          notifyWarning('父级代码不能等于自身编码。');
          return false;
        }
        if (parentCode && !selectedDetails.some((detail) => detail.dataCode === parentCode)) {
          notifyWarning('父级代码不存在。');
          return false;
        }
      }
      return true;
    },
    [notifyWarning, selectedDetails, selectedDictionary?.catalogType],
  );

  const saveDetail = useCallback(
    (detail: DictionaryDetail) => {
      const draft = {
        ...getDetailDraft(detail),
        dataCode: getDetailDraft(detail).dataCode.trim(),
        dataValue: getDetailDraft(detail).dataValue.trim(),
        parentCode: getDetailDraft(detail).parentCode.trim(),
      };
      if (!validateDetail(draft)) {
        return;
      }
      setDetails((previous) => previous.map((item) => (item.id === detail.id ? draft : item)));
      setDetailDrafts((previous) => {
        const { [detail.id]: _removed, ...rest } = previous;
        return rest;
      });
      notifySuccess(`已保存「${draft.dataValue}」。`);
    },
    [getDetailDraft, notifySuccess, validateDetail],
  );

  const resetDetail = useCallback((detail: DictionaryDetail) => {
    setDetailDrafts((previous) => {
      const { [detail.id]: _removed, ...rest } = previous;
      return rest;
    });
  }, []);

  const deleteDetail = useCallback(
    (detail: DictionaryDetail) => {
      if (selectedDetails.some((item) => item.parentCode === detail.dataCode)) {
        notifyWarning('请先删除下级明细。');
        return;
      }
      setDetails((previous) => previous.filter((item) => item.id !== detail.id));
      setDetailDrafts((previous) => {
        const { [detail.id]: _removed, ...rest } = previous;
        return rest;
      });
      notifySuccess(`已删除「${detail.dataValue}」。`);
    },
    [notifySuccess, notifyWarning, selectedDetails],
  );

  const updateFieldLabel = useCallback(
    (field: DictionaryFieldKey, value: string) => {
      if (!selectedDictionary) {
        return;
      }
      updateDictionary(selectedDictionary.id, {
        fieldLabels: {
          ...selectedDictionary.fieldLabels,
          [field]: value,
        },
      });
    },
    [selectedDictionary, updateDictionary],
  );

  const resetFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
  };

  return (
    <section
      className="dictionary-page dictionary-management-page"
      data-testid="dictionary-management"
    >
      <DictionarySplitPane
        defaultLeftWidth={520}
        minLeftWidth={380}
        minRightWidth={620}
        resizerLabel="调整字典列表宽度"
      >
        <div className="dictionary-catalog-list">
          <div className="dictionary-section-title">
            <span>字典列表</span>
            <div className="dictionary-menu-tools">
              <Button
                size="small"
                type="text"
                icon={<Plus size={14} />}
                onClick={createDictionary}
              />
            </div>
          </div>

          <div className="dictionary-catalog-list__filters">
            <Input
              size="small"
              allowClear
              placeholder="请输入字典编码"
              value={draftFilters.catalogCode}
              onChange={(event) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  catalogCode: event.target.value,
                }))
              }
            />
            <Input
              size="small"
              allowClear
              placeholder="请输入字典名称"
              value={draftFilters.catalogName}
              onChange={(event) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  catalogName: event.target.value,
                }))
              }
            />
            <Select
              size="small"
              allowClear
              placeholder="请选择类别形式"
              value={draftFilters.catalogType || undefined}
              options={getCatalogTypeOptions()}
              onChange={(value) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  catalogType: (value ?? '') as DictionaryFilters['catalogType'],
                }))
              }
            />
            <Select
              size="small"
              allowClear
              placeholder="请选择所属应用"
              value={draftFilters.applicationName || undefined}
              options={applicationOptions}
              onChange={(value) =>
                setDraftFilters((previous) => ({
                  ...previous,
                  applicationName: value ?? '',
                }))
              }
            />
            <Button
              size="small"
              type="primary"
              icon={<Search size={13} />}
              onClick={() => setFilters(draftFilters)}
            >
              搜索
            </Button>
            <Button size="small" icon={<RotateCcw size={13} />} onClick={resetFilters}>
              重置
            </Button>
          </div>

          <div className="dictionary-catalog-table" data-testid="dictionary-catalog-table">
            <div className="dictionary-catalog-table__head">
              <span>字典名称</span>
              <span>字典编码</span>
              <span>类别形式</span>
              <span>明细</span>
              <span>操作</span>
            </div>
            <div className="dictionary-catalog-table__body">
              {filteredDictionaries.map((dictionary) => {
                const selected = selectedDictionary?.id === dictionary.id;
                const detailCount = details.filter(
                  (detail) => detail.dictionaryId === dictionary.id,
                ).length;
                return (
                  <div
                    key={dictionary.id}
                    role="button"
                    tabIndex={0}
                    className={`dictionary-catalog-table__row ${
                      selected ? 'dictionary-catalog-table__row--selected' : ''
                    }`}
                    onClick={() => {
                      setSelectedId(dictionary.id);
                      setPendingDeleteId(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedId(dictionary.id);
                        setPendingDeleteId(null);
                      }
                    }}
                  >
                    <span className="dictionary-catalog-table__name">
                      <span>{dictionary.catalogName}</span>
                      <em title={dictionary.applicationNames.join('，')}>
                        {dictionary.applicationNames.join('，')}
                      </em>
                    </span>
                    <span title={dictionary.catalogCode}>{dictionary.catalogCode}</span>
                    <span>{CATALOG_TYPE_LABELS[dictionary.catalogType]}</span>
                    <span>{detailCount}</span>
                    <span className="dictionary-row-actions">
                      {pendingDeleteId === dictionary.id ? (
                        <>
                          <button
                            type="button"
                            title="确认删除"
                            className="dictionary-icon-button dictionary-icon-button--danger"
                            onClick={(event) => {
                              event.stopPropagation();
                              deleteDictionary(dictionary);
                            }}
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            title="取消删除"
                            className="dictionary-icon-button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setPendingDeleteId(null);
                            }}
                          >
                            <X size={13} />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            title="编辑字典名称"
                            className="dictionary-icon-button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedId(dictionary.id);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            title="删除字典"
                            className="dictionary-icon-button dictionary-icon-button--danger"
                            onClick={(event) => {
                              event.stopPropagation();
                              setPendingDeleteId(dictionary.id);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
              {filteredDictionaries.length === 0 ? (
                <div className="dictionary-empty">没有匹配的数据字典。</div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="dictionary-detail-panel">
          <div className="dictionary-detail-summary">
            {selectedDictionary ? (
              <>
                <div className="dictionary-detail-summary__main">
                  <div className="dictionary-detail-summary__title">
                    <span>{selectedDictionary.catalogName}</span>
                    <span
                      className={`dictionary-status dictionary-status--${selectedDictionary.status}`}
                    >
                      {selectedDictionary.status === 'enabled' ? '启用' : '停用'}
                    </span>
                  </div>
                  <div className="dictionary-detail-summary__note">
                    {selectedDictionary.catalogCode} ·{' '}
                    {selectedDictionary.catalogDesc || '暂无描述'}
                  </div>
                </div>
                <div className="dictionary-detail-summary__meta">
                  <span>类别：{CATALOG_TYPE_LABELS[selectedDictionary.catalogType]}</span>
                  <span>应用：{selectedDictionary.applicationNames.join('，')}</span>
                  <span>明细：{selectedDetails.length}</span>
                </div>
              </>
            ) : (
              <span className="dictionary-detail-summary__empty">暂无选中字典</span>
            )}
          </div>

          {selectedDictionary ? (
            <>
              <div className="dictionary-field-labels">
                <div className="dictionary-field-labels__title">字段表头</div>
                <div className="dictionary-field-labels__grid">
                  {FIELD_KEYS.map((field) => (
                    <label key={field}>
                      <span>{DEFAULT_DICTIONARY_FIELD_LABELS[field]}</span>
                      <Input
                        size="small"
                        value={selectedDictionary.fieldLabels[field]}
                        onChange={(event) => updateFieldLabel(field, event.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="dictionary-detail-toolbar">
                <span>
                  {selectedDictionary.catalogType === 'tree'
                    ? '树形明细按父级代码缩进显示'
                    : '列表明细直接维护字段值'}
                </span>
                <Button
                  size="small"
                  type="primary"
                  icon={<Plus size={13} />}
                  onClick={createDetail}
                >
                  新增明细
                </Button>
              </div>

              <div
                data-testid="dictionary-detail-table"
                className={`dictionary-detail-table ${
                  selectedDictionary.catalogType === 'tree' ? 'dictionary-detail-table--tree' : ''
                }`}
              >
                <div className="dictionary-detail-table__head">
                  <span>
                    {selectedDictionary.fieldLabels.dataCode ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.dataCode}
                  </span>
                  <span>
                    {selectedDictionary.fieldLabels.dataValue ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.dataValue}
                  </span>
                  <span>
                    {selectedDictionary.fieldLabels.dataOrder ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.dataOrder}
                  </span>
                  {selectedDictionary.catalogType === 'tree' ? (
                    <span>
                      {selectedDictionary.fieldLabels.parentCode ||
                        DEFAULT_DICTIONARY_FIELD_LABELS.parentCode}
                    </span>
                  ) : null}
                  <span>
                    {selectedDictionary.fieldLabels.extraCode ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.extraCode}
                  </span>
                  <span>
                    {selectedDictionary.fieldLabels.dataDesc ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.dataDesc}
                  </span>
                  <span>
                    {selectedDictionary.fieldLabels.dataStatus ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.dataStatus}
                  </span>
                  <span>操作</span>
                </div>
                <div className="dictionary-detail-table__body">
                  {detailRows.map(({ detail, depth }) => {
                    const draft = getDetailDraft(detail);
                    return (
                      <div key={detail.id} className="dictionary-detail-table__row">
                        <span
                          style={{
                            paddingLeft: selectedDictionary.catalogType === 'tree' ? depth * 18 : 0,
                          }}
                        >
                          <Input
                            size="small"
                            value={draft.dataCode}
                            onChange={(event) =>
                              updateDetailDraft(detail, { dataCode: event.target.value })
                            }
                          />
                        </span>
                        <span>
                          <Input
                            size="small"
                            value={draft.dataValue}
                            onChange={(event) =>
                              updateDetailDraft(detail, { dataValue: event.target.value })
                            }
                          />
                        </span>
                        <span>
                          <InputNumber
                            size="small"
                            min={1}
                            value={draft.dataOrder}
                            onChange={(value) =>
                              updateDetailDraft(detail, { dataOrder: Number(value ?? 1) })
                            }
                          />
                        </span>
                        {selectedDictionary.catalogType === 'tree' ? (
                          <span>
                            <Input
                              size="small"
                              value={draft.parentCode}
                              onChange={(event) =>
                                updateDetailDraft(detail, { parentCode: event.target.value })
                              }
                            />
                          </span>
                        ) : null}
                        <span>
                          <Input
                            size="small"
                            value={draft.extraCode}
                            onChange={(event) =>
                              updateDetailDraft(detail, { extraCode: event.target.value })
                            }
                          />
                        </span>
                        <span>
                          <Input
                            size="small"
                            value={draft.dataDesc}
                            onChange={(event) =>
                              updateDetailDraft(detail, { dataDesc: event.target.value })
                            }
                          />
                        </span>
                        <span className="dictionary-detail-table__switch">
                          <Switch
                            size="small"
                            checked={draft.dataStatus === 'enabled'}
                            checkedChildren={STATUS_LABELS.enabled}
                            unCheckedChildren={STATUS_LABELS.disabled}
                            onChange={(checked) =>
                              updateDetailDraft(detail, {
                                dataStatus: checked ? 'enabled' : 'disabled',
                              })
                            }
                          />
                        </span>
                        <span className="dictionary-row-actions">
                          <button
                            type="button"
                            title="保存明细"
                            className="dictionary-icon-button"
                            onClick={() => saveDetail(detail)}
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            title="重置明细"
                            className="dictionary-icon-button"
                            onClick={() => resetDetail(detail)}
                          >
                            <RotateCcw size={13} />
                          </button>
                          <button
                            type="button"
                            title="删除明细"
                            className="dictionary-icon-button dictionary-icon-button--danger"
                            onClick={() => deleteDetail(detail)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                  {detailRows.length === 0 ? (
                    <div className="dictionary-empty">当前字典还没有明细。</div>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <div className="dictionary-empty dictionary-empty--large">暂无数据字典。</div>
          )}
        </div>
      </DictionarySplitPane>
    </section>
  );
}
