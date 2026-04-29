import { Button, Input, Select, Switch, message as antdMessage } from 'antd';
import {
  Check,
  Copy,
  GripVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { DragEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const DETAIL_ROW_HEIGHT = 36;
const DETAIL_VIRTUAL_OVERSCAN = 8;
const DETAIL_VIEWPORT_FALLBACK_HEIGHT = 480;

interface DictionaryFilters {
  catalogCode: string;
  catalogName: string;
  catalogType: DictionaryCatalogType | '';
}

interface DetailRow {
  detail: DictionaryDetail;
  depth: number;
  displayOrder: number;
}

interface VirtualDetailRow extends DetailRow {
  virtualIndex: number;
}

type DetailDropPosition = 'before' | 'inside' | 'after';

interface DetailDragTarget {
  detailId: string;
  position: DetailDropPosition;
}

const EMPTY_FILTERS: DictionaryFilters = {
  catalogCode: '',
  catalogName: '',
  catalogType: '',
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

function cloneCatalogForEdit(dictionary: DictionaryCatalog): DictionaryCatalog {
  return {
    ...dictionary,
    applicationNames: [...dictionary.applicationNames],
    fieldLabels: { ...dictionary.fieldLabels },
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
    rows.push({ detail, depth, displayOrder: rows.length + 1 });
    for (const child of childrenByParent.get(detail.dataCode) ?? []) {
      visit(child, depth + 1);
    }
  };
  roots.forEach((detail) => visit(detail, 0));
  return rows;
}

function getDetailParentKey(
  detail: DictionaryDetail,
  siblingDetails: DictionaryDetail[],
  catalogType: DictionaryCatalogType,
): string {
  if (catalogType !== 'tree') {
    return '';
  }
  const parentCode = detail.parentCode.trim();
  if (!parentCode) {
    return '';
  }
  return siblingDetails.some((item) => item.dataCode === parentCode) ? parentCode : '';
}

function getDetailDropPosition(
  event: DragEvent<HTMLDivElement>,
  catalogType: DictionaryCatalogType,
): DetailDropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  const height = rect.height || 1;
  const offsetY = event.clientY - rect.top;

  if (catalogType !== 'tree') {
    return offsetY < height / 2 ? 'before' : 'after';
  }
  if (offsetY < height * 0.28) {
    return 'before';
  }
  if (offsetY > height * 0.72) {
    return 'after';
  }
  return 'inside';
}

function wouldCreateTreeCycle(
  sourceCode: string,
  nextParentCode: string,
  siblingDetails: DictionaryDetail[],
): boolean {
  if (!nextParentCode) {
    return false;
  }
  if (nextParentCode === sourceCode) {
    return true;
  }

  const detailByCode = new Map(
    siblingDetails.map((detail) => [detail.dataCode, detail] as const).filter(([code]) => code),
  );
  let current = detailByCode.get(nextParentCode);
  while (current) {
    const parentCode = current.parentCode.trim();
    if (!parentCode) {
      return false;
    }
    if (parentCode === sourceCode) {
      return true;
    }
    current = detailByCode.get(parentCode);
  }
  return false;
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
  const [detailDrafts, setDetailDrafts] = useState<Record<string, DictionaryDetail>>({});
  const [catalogDraft, setCatalogDraft] = useState<DictionaryCatalog | null>(null);
  const [pendingDeleteDictionaryId, setPendingDeleteDictionaryId] = useState<string | null>(null);
  const [draggingDetailId, setDraggingDetailId] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<DetailDragTarget | null>(null);
  const [detailScrollTop, setDetailScrollTop] = useState(0);
  const [detailViewportHeight, setDetailViewportHeight] = useState(DETAIL_VIEWPORT_FALLBACK_HEIGHT);
  const detailBodyRef = useRef<HTMLDivElement | null>(null);
  const draggingDetailIdRef = useRef<string | null>(null);

  const filteredDictionaries = useMemo(
    () =>
      dictionaries.filter(
        (dictionary) =>
          matchesText(dictionary.catalogCode, filters.catalogCode) &&
          matchesText(dictionary.catalogName, filters.catalogName) &&
          (!filters.catalogType || dictionary.catalogType === filters.catalogType),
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
    return sortDetails(selectedDetails).map((detail, index) => ({
      detail,
      depth: 0,
      displayOrder: index + 1,
    }));
  }, [selectedDetails, selectedDictionary]);

  const visibleDetailRows = useMemo<VirtualDetailRow[]>(() => {
    if (detailRows.length === 0) {
      return [];
    }

    const startIndex = Math.max(
      0,
      Math.floor(detailScrollTop / DETAIL_ROW_HEIGHT) - DETAIL_VIRTUAL_OVERSCAN,
    );
    const visibleCount =
      Math.ceil(detailViewportHeight / DETAIL_ROW_HEIGHT) + DETAIL_VIRTUAL_OVERSCAN * 2;
    const endIndex = Math.min(detailRows.length, startIndex + visibleCount);

    return detailRows.slice(startIndex, endIndex).map((row, index) => ({
      ...row,
      virtualIndex: startIndex + index,
    }));
  }, [detailRows, detailScrollTop, detailViewportHeight]);

  const detailVirtualPaddingTop = (visibleDetailRows[0]?.virtualIndex ?? 0) * DETAIL_ROW_HEIGHT;
  const detailVirtualTotalHeight = detailRows.length * DETAIL_ROW_HEIGHT;

  useEffect(() => {
    if (selectedId && dictionaries.some((dictionary) => dictionary.id === selectedId)) {
      return;
    }
    setSelectedId(getDefaultSelectedId(dictionaries));
  }, [dictionaries, selectedId]);

  useEffect(() => {
    setCatalogDraft(null);
    setPendingDeleteDictionaryId(null);
    setDraggingDetailId(null);
    draggingDetailIdRef.current = null;
    setDragTarget(null);
    setDetailScrollTop(0);
    if (detailBodyRef.current) {
      detailBodyRef.current.scrollTop = 0;
    }
  }, [selectedId]);

  useEffect(() => {
    const detailBody = detailBodyRef.current;
    if (!detailBody) {
      return;
    }

    const syncViewportHeight = () => {
      setDetailViewportHeight(detailBody.clientHeight || DETAIL_VIEWPORT_FALLBACK_HEIGHT);
    };
    syncViewportHeight();

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const resizeObserver = new ResizeObserver(syncViewportHeight);
    resizeObserver.observe(detailBody);

    return () => {
      resizeObserver.disconnect();
    };
  }, [selectedId]);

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
    setCatalogDraft(cloneCatalogForEdit(nextDictionary));
    notifySuccess('已新增字典。');
  }, [dictionaries.length, notifySuccess]);

  const updateDictionary = useCallback((id: string, patch: Partial<DictionaryCatalog>) => {
    setDictionaries((previous) =>
      previous.map((dictionary) =>
        dictionary.id === id ? { ...dictionary, ...patch } : dictionary,
      ),
    );
  }, []);

  const updateCatalogDraft = useCallback((patch: Partial<DictionaryCatalog>) => {
    setCatalogDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const startEditDictionary = useCallback(() => {
    if (!selectedDictionary) {
      return;
    }
    setCatalogDraft(cloneCatalogForEdit(selectedDictionary));
    setPendingDeleteDictionaryId(null);
  }, [selectedDictionary]);

  const saveDictionary = useCallback(() => {
    if (!selectedDictionary || !catalogDraft) {
      return;
    }
    const catalogName = catalogDraft.catalogName.trim();
    const catalogCode = catalogDraft.catalogCode.trim();
    if (!catalogName) {
      notifyWarning('请输入字典名称。');
      return;
    }
    if (!catalogCode) {
      notifyWarning('请输入字典编码。');
      return;
    }
    if (
      dictionaries.some(
        (dictionary) =>
          dictionary.id !== selectedDictionary.id && dictionary.catalogCode === catalogCode,
      )
    ) {
      notifyWarning('字典编码已存在。');
      return;
    }
    updateDictionary(selectedDictionary.id, {
      catalogName,
      catalogCode,
      catalogType: catalogDraft.catalogType,
      catalogDesc: catalogDraft.catalogDesc.trim(),
      status: catalogDraft.status,
    });
    setCatalogDraft(null);
    notifySuccess(`已保存「${catalogName}」。`);
  }, [
    catalogDraft,
    dictionaries,
    notifySuccess,
    notifyWarning,
    selectedDictionary,
    updateDictionary,
  ]);

  const copyDictionaryId = useCallback(() => {
    if (!selectedDictionary) {
      return;
    }
    void navigator.clipboard?.writeText(selectedDictionary.id);
    notifySuccess('已复制字典ID。');
  }, [notifySuccess, selectedDictionary]);

  const deleteDictionary = useCallback(
    (dictionary: DictionaryCatalog) => {
      setDictionaries((previous) => previous.filter((item) => item.id !== dictionary.id));
      setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== dictionary.id));
      setDetailDrafts((previous) => {
        const rest = { ...previous };
        for (const detail of selectedDetails) {
          delete rest[detail.id];
        }
        return rest;
      });
      setCatalogDraft(null);
      setPendingDeleteDictionaryId(null);
      notifySuccess(`已删除「${dictionary.catalogName}」。`);
    },
    [notifySuccess, selectedDetails],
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

  const reorderDetail = useCallback(
    (targetDetail: DictionaryDetail, position: DetailDropPosition) => {
      const sourceDetailId = draggingDetailIdRef.current ?? draggingDetailId;
      if (!selectedDictionary || !sourceDetailId || sourceDetailId === targetDetail.id) {
        setDraggingDetailId(null);
        draggingDetailIdRef.current = null;
        setDragTarget(null);
        return;
      }

      const sourceDetail = selectedDetails.find((detail) => detail.id === sourceDetailId);
      if (!sourceDetail) {
        setDraggingDetailId(null);
        draggingDetailIdRef.current = null;
        setDragTarget(null);
        return;
      }

      const isTree = selectedDictionary.catalogType === 'tree';
      const sourceParentKey = getDetailParentKey(sourceDetail, selectedDetails, 'tree');
      const nextParentKey =
        isTree && position === 'inside'
          ? targetDetail.dataCode
          : getDetailParentKey(targetDetail, selectedDetails, selectedDictionary.catalogType);

      if (isTree && wouldCreateTreeCycle(sourceDetail.dataCode, nextParentKey, selectedDetails)) {
        notifyWarning('不能将父级明细移动到自身或下级明细中。');
        setDraggingDetailId(null);
        draggingDetailIdRef.current = null;
        setDragTarget(null);
        return;
      }

      const detailsWithoutSource = selectedDetails.filter(
        (detail) => detail.id !== sourceDetail.id,
      );
      const sortedSiblings = sortDetails(
        detailsWithoutSource.filter(
          (detail) =>
            getDetailParentKey(detail, detailsWithoutSource, selectedDictionary.catalogType) ===
            nextParentKey,
        ),
      );
      const targetIndex = sortedSiblings.findIndex((detail) => detail.id === targetDetail.id);
      const insertIndex =
        position === 'inside'
          ? sortedSiblings.length
          : Math.max(0, targetIndex + (position === 'after' ? 1 : 0));

      if (position !== 'inside' && targetIndex < 0) {
        setDraggingDetailId(null);
        draggingDetailIdRef.current = null;
        setDragTarget(null);
        return;
      }

      const nextSourceDetail = {
        ...sourceDetail,
        parentCode: isTree ? nextParentKey : '',
      };
      const orderedSiblings = [...sortedSiblings];
      orderedSiblings.splice(insertIndex, 0, nextSourceDetail);
      const nextOrders = new Map<string, number>();

      const orderGroup = (parentKey: string) => {
        sortDetails(
          detailsWithoutSource.filter(
            (detail) =>
              getDetailParentKey(detail, detailsWithoutSource, selectedDictionary.catalogType) ===
              parentKey,
          ),
        ).forEach((detail, index) => {
          nextOrders.set(detail.id, index + 1);
        });
      };

      if (sourceParentKey !== nextParentKey) {
        orderGroup(sourceParentKey);
      }
      orderedSiblings.forEach((detail, index) => {
        nextOrders.set(detail.id, index + 1);
      });

      setDetails((previous) =>
        previous.map((detail) => {
          const nextOrder = nextOrders.get(detail.id);
          if (detail.id === sourceDetail.id) {
            return {
              ...detail,
              parentCode: nextSourceDetail.parentCode,
              dataOrder: nextOrder ?? 1,
            };
          }
          return nextOrder ? { ...detail, dataOrder: nextOrder } : detail;
        }),
      );
      setDetailDrafts((previous) => {
        const nextDrafts = { ...previous };
        for (const [detailId, nextOrder] of nextOrders) {
          if (nextDrafts[detailId]) {
            nextDrafts[detailId] = { ...nextDrafts[detailId], dataOrder: nextOrder };
          }
        }
        const sourceDraft = nextDrafts[sourceDetail.id];
        if (sourceDraft) {
          nextDrafts[sourceDetail.id] = {
            ...sourceDraft,
            parentCode: nextSourceDetail.parentCode,
          };
        }
        return nextDrafts;
      });
      setDraggingDetailId(null);
      draggingDetailIdRef.current = null;
      setDragTarget(null);
      notifySuccess('已更新明细排序。');
    },
    [draggingDetailId, notifySuccess, notifyWarning, selectedDetails, selectedDictionary],
  );

  const startDetailDrag = useCallback(
    (event: DragEvent<HTMLDivElement>, detail: DictionaryDetail, isEditing: boolean) => {
      if (isEditing) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', detail.id);
      draggingDetailIdRef.current = detail.id;
      setDraggingDetailId(detail.id);
    },
    [],
  );

  const overDetailDrag = useCallback(
    (event: DragEvent<HTMLDivElement>, detail: DictionaryDetail, isEditing: boolean) => {
      const sourceDetailId = draggingDetailIdRef.current ?? draggingDetailId;
      if (!sourceDetailId || !selectedDictionary || isEditing || sourceDetailId === detail.id) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDragTarget({
        detailId: detail.id,
        position: getDetailDropPosition(event, selectedDictionary.catalogType),
      });
    },
    [draggingDetailId, selectedDictionary],
  );

  const endDetailDrag = useCallback(() => {
    setDraggingDetailId(null);
    draggingDetailIdRef.current = null;
    setDragTarget(null);
  }, []);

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
        defaultLeftWidth={420}
        minLeftWidth={340}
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
            <div className="dictionary-catalog-list__filter-actions">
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
          </div>

          <div className="dictionary-catalog-table" data-testid="dictionary-catalog-table">
            <div className="dictionary-catalog-table__head">
              <span>字典名称</span>
              <span>类别形式</span>
            </div>
            <div className="dictionary-catalog-table__body">
              {filteredDictionaries.map((dictionary) => {
                const selected = selectedDictionary?.id === dictionary.id;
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
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedId(dictionary.id);
                      }
                    }}
                  >
                    <span className="dictionary-catalog-table__name">
                      <span>{dictionary.catalogName}</span>
                    </span>
                    <span>{CATALOG_TYPE_LABELS[dictionary.catalogType]}</span>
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
              <div className="dictionary-detail-summary__line">
                {catalogDraft ? (
                  <>
                    <Input
                      size="small"
                      className="dictionary-detail-summary__name-input"
                      value={catalogDraft.catalogName}
                      onChange={(event) => updateCatalogDraft({ catalogName: event.target.value })}
                    />
                    <button
                      type="button"
                      title="保存字典"
                      className="dictionary-icon-button"
                      onClick={saveDictionary}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      title="取消编辑"
                      className="dictionary-icon-button"
                      onClick={() => setCatalogDraft(null)}
                    >
                      <X size={13} />
                    </button>
                    <Input
                      size="small"
                      className="dictionary-detail-summary__id-input"
                      value={catalogDraft.catalogCode}
                      onChange={(event) => updateCatalogDraft({ catalogCode: event.target.value })}
                    />
                    <button
                      type="button"
                      title="复制字典ID"
                      className="dictionary-icon-button"
                      onClick={copyDictionaryId}
                    >
                      <Copy size={13} />
                    </button>
                    <Input
                      size="small"
                      className="dictionary-detail-summary__desc-input"
                      value={catalogDraft.catalogDesc}
                      onChange={(event) => updateCatalogDraft({ catalogDesc: event.target.value })}
                    />
                    <span className="dictionary-detail-summary__category">
                      类别：
                      <Select
                        size="small"
                        value={catalogDraft.catalogType}
                        options={getCatalogTypeOptions()}
                        onChange={(value) =>
                          updateCatalogDraft({ catalogType: value as DictionaryCatalogType })
                        }
                      />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="dictionary-detail-summary__name">
                      {selectedDictionary.catalogName}
                    </span>
                    <button
                      type="button"
                      title="编辑字典信息"
                      className="dictionary-icon-button"
                      onClick={startEditDictionary}
                    >
                      <Pencil size={13} />
                    </button>
                    {pendingDeleteDictionaryId === selectedDictionary.id ? (
                      <>
                        <button
                          type="button"
                          title="确认删除字典"
                          className="dictionary-icon-button dictionary-icon-button--danger"
                          onClick={() => deleteDictionary(selectedDictionary)}
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          title="取消删除"
                          className="dictionary-icon-button"
                          onClick={() => setPendingDeleteDictionaryId(null)}
                        >
                          <X size={13} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        title="删除字典"
                        className="dictionary-icon-button dictionary-icon-button--danger"
                        onClick={() => {
                          setPendingDeleteDictionaryId(selectedDictionary.id);
                          setCatalogDraft(null);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <span className="dictionary-detail-summary__id">
                      {selectedDictionary.catalogCode}
                    </span>
                    <button
                      type="button"
                      title="复制字典ID"
                      className="dictionary-icon-button"
                      onClick={copyDictionaryId}
                    >
                      <Copy size={13} />
                    </button>
                    <span className="dictionary-detail-summary__desc">
                      · {selectedDictionary.catalogDesc || '暂无描述'}
                    </span>
                    <span className="dictionary-detail-summary__category">
                      类别：{CATALOG_TYPE_LABELS[selectedDictionary.catalogType]}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <span className="dictionary-detail-summary__empty">暂无选中字典</span>
            )}
          </div>

          {selectedDictionary ? (
            <>
              <div className="dictionary-detail-toolbar">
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
                    {selectedDictionary.fieldLabels.dataValue ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.dataValue}
                  </span>
                  <span>
                    {selectedDictionary.fieldLabels.dataCode ||
                      DEFAULT_DICTIONARY_FIELD_LABELS.dataCode}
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
                <div
                  ref={detailBodyRef}
                  className="dictionary-detail-table__body"
                  onScroll={(event) => setDetailScrollTop(event.currentTarget.scrollTop)}
                >
                  <div
                    className="dictionary-detail-table__virtual-spacer"
                    style={{ height: detailVirtualTotalHeight }}
                  >
                    <div
                      className="dictionary-detail-table__virtual-content"
                      style={{ transform: `translateY(${detailVirtualPaddingTop}px)` }}
                    >
                      {visibleDetailRows.map(({ detail, depth, displayOrder }) => {
                        const draft = getDetailDraft(detail);
                        const isEditing = Boolean(detailDrafts[detail.id]);
                        const rowClassName = [
                          'dictionary-detail-table__row',
                          draggingDetailId === detail.id
                            ? 'dictionary-detail-table__row--dragging'
                            : '',
                          dragTarget?.detailId === detail.id
                            ? `dictionary-detail-table__row--drop-${dragTarget.position}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' ');
                        return (
                          <div
                            key={detail.id}
                            className={rowClassName}
                            draggable={!isEditing}
                            onDragStart={(event) => startDetailDrag(event, detail, isEditing)}
                            onDragOver={(event) => overDetailDrag(event, detail, isEditing)}
                            onDragLeave={() => {
                              if (dragTarget?.detailId === detail.id) {
                                setDragTarget(null);
                              }
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              const position =
                                dragTarget?.detailId === detail.id
                                  ? dragTarget.position
                                  : getDetailDropPosition(event, selectedDictionary.catalogType);
                              reorderDetail(detail, position);
                            }}
                            onDragEnd={endDetailDrag}
                          >
                            <span
                              className="dictionary-detail-table__order"
                              title="拖拽排序"
                              style={{
                                paddingLeft:
                                  selectedDictionary.catalogType === 'tree' ? depth * 18 : 0,
                              }}
                            >
                              {!isEditing ? <GripVertical size={13} /> : null}
                              <span className="dictionary-detail-table__order-number">
                                {displayOrder}
                              </span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.dataValue}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { dataValue: event.target.value })
                                  }
                                />
                              ) : (
                                <span className="dictionary-detail-table__name-text">
                                  {draft.dataValue}
                                </span>
                              )}
                            </span>
                            <span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.dataCode}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { dataCode: event.target.value })
                                  }
                                />
                              ) : (
                                draft.dataCode
                              )}
                            </span>
                            {selectedDictionary.catalogType === 'tree' ? (
                              <span>
                                {isEditing ? (
                                  <Input
                                    size="small"
                                    value={draft.parentCode}
                                    onChange={(event) =>
                                      updateDetailDraft(detail, { parentCode: event.target.value })
                                    }
                                  />
                                ) : (
                                  draft.parentCode || '-'
                                )}
                              </span>
                            ) : null}
                            <span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.extraCode}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { extraCode: event.target.value })
                                  }
                                />
                              ) : (
                                draft.extraCode || '-'
                              )}
                            </span>
                            <span>
                              {isEditing ? (
                                <Input
                                  size="small"
                                  value={draft.dataDesc}
                                  onChange={(event) =>
                                    updateDetailDraft(detail, { dataDesc: event.target.value })
                                  }
                                />
                              ) : (
                                draft.dataDesc || '-'
                              )}
                            </span>
                            <span className="dictionary-detail-table__switch">
                              {isEditing ? (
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
                              ) : (
                                <span
                                  className={`dictionary-status dictionary-status--${draft.dataStatus}`}
                                >
                                  {STATUS_LABELS[draft.dataStatus]}
                                </span>
                              )}
                            </span>
                            <span className="dictionary-row-actions">
                              {isEditing ? (
                                <>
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
                                    title="取消编辑明细"
                                    className="dictionary-icon-button"
                                    onClick={() => resetDetail(detail)}
                                  >
                                    <RotateCcw size={13} />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  title="编辑明细"
                                  className="dictionary-icon-button"
                                  onClick={() =>
                                    setDetailDrafts((previous) => ({
                                      ...previous,
                                      [detail.id]: { ...detail },
                                    }))
                                  }
                                >
                                  <Pencil size={13} />
                                </button>
                              )}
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
                    </div>
                  </div>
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
