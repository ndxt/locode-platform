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
import type { AdminViewId } from '../types';
import { AdminSplitPane } from './AdminSplitPane';
import '../styles/admin-split-pane.css';
import '../styles/admin-dictionary-view.css';

// ---------- Types ----------

type DictCatalogType = 'list' | 'tree';
type DictDetailStatus = 'enabled' | 'disabled';

interface DictCatalog {
  id: string;
  catalogCode: string;
  catalogName: string;
  catalogType: DictCatalogType;
  catalogDesc: string;
}

interface DictDetail {
  id: string;
  dictionaryId: string;
  dataCode: string;
  dataValue: string;
  dataOrder: number;
  parentCode: string;
  extraCode: string;
  dataDesc: string;
  dataStatus: DictDetailStatus;
}

interface DictFilters {
  catalogCode: string;
  catalogName: string;
  catalogType: DictCatalogType | '';
}

interface DetailRow {
  detail: DictDetail;
  depth: number;
  displayOrder: number;
}

interface VirtualDetailRow extends DetailRow {
  virtualIndex: number;
}

// ---------- Constants ----------

const CATALOG_TYPE_LABELS: Record<DictCatalogType, string> = {
  list: '列表',
  tree: '树形',
};

const STATUS_LABELS: Record<DictDetailStatus, string> = {
  enabled: '启用',
  disabled: '停用',
};

const DETAIL_ROW_HEIGHT = 36;
const DETAIL_VIRTUAL_OVERSCAN = 8;
const DETAIL_VIEWPORT_FALLBACK_HEIGHT = 480;

const EMPTY_FILTERS: DictFilters = {
  catalogCode: '',
  catalogName: '',
  catalogType: '',
};

// ---------- Mock Data (replace with admin adapter calls later) ----------

const MOCK_CATALOGS: DictCatalog[] = [
  {
    id: 'dict-1',
    catalogCode: 'TUDACI-DT',
    catalogName: '机构类别',
    catalogType: 'list',
    catalogDesc: '平台内置的字典，用于创建子机构时指定',
  },
  {
    id: 'dict-2',
    catalogCode: 'TUDACI-PR',
    catalogName: '职级',
    catalogType: 'list',
    catalogDesc: '平台内置的字典，用于关联用户和单位时指定',
  },
  {
    id: 'dict-3',
    catalogCode: 'TUDACI-RL',
    catalogName: '用户机构关系',
    catalogType: 'list',
    catalogDesc: '平台内置的字典，用于关联用户和单位时指定',
  },
  {
    id: 'dict-4',
    catalogCode: 'TUDACI-RT',
    catalogName: '行政职务',
    catalogType: 'list',
    catalogDesc: '平台内置的字典，用于关联用户和单位时指定',
  },
  {
    id: 'dict-5',
    catalogCode: 'TUDACI-ST',
    catalogName: '用户岗位',
    catalogType: 'list',
    catalogDesc: '平台内置的字典，用于关联用户和单位时指定',
  },
];

const MOCK_DETAILS: DictDetail[] = [
  {
    id: 'detail-1',
    dictionaryId: 'dict-1',
    dataCode: 'WORKDAY',
    dataValue: '工作日加班',
    dataOrder: 1,
    parentCode: '',
    extraCode: 'WD',
    dataDesc: '普通工作日延时加班。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-2',
    dictionaryId: 'dict-1',
    dataCode: 'WEEKEND',
    dataValue: '休息日加班',
    dataOrder: 2,
    parentCode: '',
    extraCode: 'WE',
    dataDesc: '周末或调休日加班。',
    dataStatus: 'enabled',
  },
  {
    id: 'detail-3',
    dictionaryId: 'dict-1',
    dataCode: 'HOLIDAY',
    dataValue: '法定节假日',
    dataOrder: 3,
    parentCode: '',
    extraCode: 'HD',
    dataDesc: '法定节假日加班。',
    dataStatus: 'enabled',
  },
];

// ---------- Helpers ----------

function matchesText(source: string, keyword: string): boolean {
  const normalizedKeyword = keyword.trim().toLowerCase();
  return !normalizedKeyword || source.trim().toLowerCase().includes(normalizedKeyword);
}

function getCatalogTypeOptions() {
  return [
    { value: 'list', label: CATALOG_TYPE_LABELS.list },
    { value: 'tree', label: CATALOG_TYPE_LABELS.tree },
  ];
}

// ---------- Detail Drag & Drop Types ----------

type DetailDropPosition = 'before' | 'inside' | 'after';

interface DetailDragTarget {
  detailId: string;
  position: DetailDropPosition;
}

function getDetailDropPosition(
  event: DragEvent<HTMLDivElement>,
  catalogType: DictCatalogType,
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

// ---------- Main Component ----------

interface AdminDictionaryViewProps {
  viewId: AdminViewId;
}

export function AdminDictionaryView({ viewId: _viewId }: AdminDictionaryViewProps) {
  const [catalogs, setCatalogs] = useState(MOCK_CATALOGS);
  const [details, setDetails] = useState(MOCK_DETAILS);
  const [selectedId, setSelectedId] = useState(MOCK_CATALOGS[0]?.id ?? '');
  const [draftFilters, setDraftFilters] = useState<DictFilters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<DictFilters>(EMPTY_FILTERS);
  const [detailDrafts, setDetailDrafts] = useState<Record<string, DictDetail>>({});
  const [catalogDraft, setCatalogDraft] = useState<DictCatalog | null>(null);
  const [pendingDeleteCatalogId, setPendingDeleteCatalogId] = useState<string | null>(null);
  const [draggingDetailId, setDraggingDetailId] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<DetailDragTarget | null>(null);
  const [detailScrollTop, setDetailScrollTop] = useState(0);
  const [detailViewportHeight, setDetailViewportHeight] = useState(DETAIL_VIEWPORT_FALLBACK_HEIGHT);
  const detailBodyRef = useRef<HTMLDivElement | null>(null);
  const draggingDetailIdRef = useRef<string | null>(null);

  // ---------- Derived State ----------

  const filteredCatalogs = useMemo(
    () =>
      catalogs.filter(
        (catalog) =>
          matchesText(catalog.catalogCode, filters.catalogCode) &&
          matchesText(catalog.catalogName, filters.catalogName) &&
          (!filters.catalogType || catalog.catalogType === filters.catalogType),
      ),
    [catalogs, filters],
  );

  const selectedCatalog = useMemo(
    () => catalogs.find((catalog) => catalog.id === selectedId) ?? catalogs[0],
    [catalogs, selectedId],
  );

  const selectedDetails = useMemo(
    () =>
      selectedCatalog
        ? details.filter((detail) => detail.dictionaryId === selectedCatalog.id)
        : [],
    [details, selectedCatalog],
  );

  const detailRows = useMemo<DetailRow[]>(() => {
    if (!selectedCatalog) return [];
    return selectedDetails
      .sort(
        (a, b) =>
          Number(a.dataOrder ?? 0) - Number(b.dataOrder ?? 0) ||
          a.dataCode.localeCompare(b.dataCode),
      )
      .map((detail, index) => ({
        detail,
        depth: 0,
        displayOrder: index + 1,
      }));
  }, [selectedDetails, selectedCatalog]);

  const visibleDetailRows = useMemo<VirtualDetailRow[]>(() => {
    if (detailRows.length === 0) return [];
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

  // ---------- Effects ----------

  useEffect(() => {
    setCatalogDraft(null);
    setPendingDeleteCatalogId(null);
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
    if (!detailBody) return;
    const syncViewportHeight = () => {
      setDetailViewportHeight(detailBody.clientHeight || DETAIL_VIEWPORT_FALLBACK_HEIGHT);
    };
    syncViewportHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(syncViewportHeight);
      resizeObserver.observe(detailBody);
      return () => resizeObserver.disconnect();
    }
  }, [selectedId]);

  // ---------- Actions ----------

  const notifySuccess = useCallback((message: string) => {
    void antdMessage.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    void antdMessage.warning(message);
  }, []);

  const resetFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
  };

  const updateCatalogDraft = useCallback((patch: Partial<DictCatalog>) => {
    setCatalogDraft((previous) => (previous ? { ...previous, ...patch } : previous));
  }, []);

  const startEditCatalog = useCallback(() => {
    if (!selectedCatalog) return;
    setCatalogDraft({ ...selectedCatalog });
    setPendingDeleteCatalogId(null);
  }, [selectedCatalog]);

  const saveCatalog = useCallback(() => {
    if (!selectedCatalog || !catalogDraft) return;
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
      catalogs.some(
        (catalog) =>
          catalog.id !== selectedCatalog.id && catalog.catalogCode === catalogCode,
      )
    ) {
      notifyWarning('字典编码已存在。');
      return;
    }
    setCatalogs((previous) =>
      previous.map((catalog) =>
        catalog.id === selectedCatalog.id
          ? {
              ...catalog,
              catalogName,
              catalogCode,
              catalogType: catalogDraft.catalogType,
              catalogDesc: catalogDraft.catalogDesc.trim(),
            }
          : catalog,
      ),
    );
    setCatalogDraft(null);
    notifySuccess(`已保存「${catalogName}」。`);
  }, [catalogDraft, catalogs, notifySuccess, notifyWarning, selectedCatalog]);

  const copyCatalogCode = useCallback(() => {
    if (!selectedCatalog) return;
    void navigator.clipboard?.writeText(selectedCatalog.catalogCode);
    notifySuccess('已复制字典编码。');
  }, [notifySuccess, selectedCatalog]);

  const deleteCatalog = useCallback(
    (catalog: DictCatalog) => {
      setCatalogs((previous) => previous.filter((item) => item.id !== catalog.id));
      setDetails((previous) => previous.filter((detail) => detail.dictionaryId !== catalog.id));
      setDetailDrafts((previous) => {
        const rest = { ...previous };
        for (const detail of selectedDetails) {
          delete rest[detail.id];
        }
        return rest;
      });
      setCatalogDraft(null);
      setPendingDeleteCatalogId(null);
      notifySuccess(`已删除「${catalog.catalogName}」。`);
    },
    [notifySuccess, selectedDetails],
  );

  const createDetail = useCallback(() => {
    if (!selectedCatalog) return;
    const maxOrder = selectedDetails.reduce(
      (max, detail) => Math.max(max, Number(detail.dataOrder ?? 0)),
      0,
    );
    const suffix = Date.now().toString(36).toUpperCase();
    const nextDetail: DictDetail = {
      id: `detail-new-${Date.now().toString(36)}`,
      dictionaryId: selectedCatalog.id,
      dataCode: `ITEM_${suffix}`,
      dataValue: '新建明细',
      dataOrder: maxOrder + 1,
      parentCode: '',
      extraCode: '',
      dataDesc: '',
      dataStatus: 'enabled',
    };
    setDetails((previous) => [...previous, nextDetail]);
    setDetailDrafts((previous) => ({ ...previous, [nextDetail.id]: nextDetail }));
    notifySuccess('已新增字典明细。');
  }, [notifySuccess, selectedDetails, selectedCatalog]);

  const getDetailDraft = useCallback(
    (detail: DictDetail) => detailDrafts[detail.id] ?? detail,
    [detailDrafts],
  );

  const updateDetailDraft = useCallback(
    (detail: DictDetail, patch: Partial<DictDetail>) => {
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
    (draft: DictDetail): boolean => {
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
      return true;
    },
    [notifyWarning, selectedDetails],
  );

  const saveDetail = useCallback(
    (detail: DictDetail) => {
      const draft = {
        ...getDetailDraft(detail),
        dataCode: getDetailDraft(detail).dataCode.trim(),
        dataValue: getDetailDraft(detail).dataValue.trim(),
      };
      if (!validateDetail(draft)) return;
      setDetails((previous) => previous.map((item) => (item.id === detail.id ? draft : item)));
      setDetailDrafts((previous) => {
        const { [detail.id]: _removed, ...rest } = previous;
        return rest;
      });
      notifySuccess(`已保存「${draft.dataValue}」。`);
    },
    [getDetailDraft, notifySuccess, validateDetail],
  );

  const resetDetail = useCallback((detail: DictDetail) => {
    setDetailDrafts((previous) => {
      const { [detail.id]: _removed, ...rest } = previous;
      return rest;
    });
  }, []);

  const deleteDetail = useCallback(
    (detail: DictDetail) => {
      setDetails((previous) => previous.filter((item) => item.id !== detail.id));
      setDetailDrafts((previous) => {
        const { [detail.id]: _removed, ...rest } = previous;
        return rest;
      });
      notifySuccess(`已删除「${detail.dataValue}」。`);
    },
    [notifySuccess, notifyWarning, selectedDetails],
  );

  // ---------- Drag & Drop ----------

  const startDetailDrag = useCallback(
    (event: DragEvent<HTMLDivElement>, detail: DictDetail, isEditing: boolean) => {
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
    (event: DragEvent<HTMLDivElement>, detail: DictDetail, isEditing: boolean) => {
      const sourceDetailId = draggingDetailIdRef.current ?? draggingDetailId;
      if (!sourceDetailId || isEditing || sourceDetailId === detail.id) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDragTarget({
        detailId: detail.id,
        position: getDetailDropPosition(event, selectedCatalog?.catalogType ?? 'list'),
      });
    },
    [draggingDetailId, selectedCatalog?.catalogType],
  );

  const endDetailDrag = useCallback(() => {
    setDraggingDetailId(null);
    draggingDetailIdRef.current = null;
    setDragTarget(null);
  }, []);

  const reorderDetail = useCallback(
    (targetDetail: DictDetail, position: DetailDropPosition) => {
      const sourceDetailId = draggingDetailIdRef.current ?? draggingDetailId;
      if (!sourceDetailId || sourceDetailId === targetDetail.id) {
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
      const detailsWithoutSource = selectedDetails.filter(
        (detail) => detail.id !== sourceDetail.id,
      );
      const sortedSiblings = [...detailsWithoutSource].sort(
        (a, b) => Number(a.dataOrder ?? 0) - Number(b.dataOrder ?? 0),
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
      const orderedSiblings = [...sortedSiblings];
      orderedSiblings.splice(insertIndex, 0, sourceDetail);
      const nextOrders = new Map<string, number>();
      orderedSiblings.forEach((detail, index) => {
        nextOrders.set(detail.id, index + 1);
      });
      setDetails((previous) =>
        previous.map((detail) => {
          const nextOrder = nextOrders.get(detail.id);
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
        return nextDrafts;
      });
      setDraggingDetailId(null);
      draggingDetailIdRef.current = null;
      setDragTarget(null);
      notifySuccess('已更新明细排序。');
    },
    [draggingDetailId, notifySuccess, selectedDetails],
  );

  // ---------- Render ----------

  return (
    <section className="dictionary-page dictionary-management-page">
      <AdminSplitPane
        defaultLeftWidth={420}
        minLeftWidth={340}
        minRightWidth={620}
        resizerLabel="调整字典列表宽度"
      >
        {/* Left: Catalog List */}
        <div className="dictionary-catalog-list">
          <div className="dictionary-section-title">
            <span>字典列表</span>
            <div className="dictionary-menu-tools">
              <Button size="small" type="text" icon={<Plus size={14} />} />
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
                  catalogType: (value ?? '') as DictFilters['catalogType'],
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

          <div className="dictionary-catalog-table">
            <div className="dictionary-catalog-table__head">
              <span>字典名称</span>
              <span>类别形式</span>
            </div>
            <div className="dictionary-catalog-table__body">
              {filteredCatalogs.map((catalog) => {
                const selected = selectedCatalog?.id === catalog.id;
                return (
                  <div
                    key={catalog.id}
                    role="button"
                    tabIndex={0}
                    className={`dictionary-catalog-table__row ${
                      selected ? 'dictionary-catalog-table__row--selected' : ''
                    }`}
                    onClick={() => setSelectedId(catalog.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedId(catalog.id);
                      }
                    }}
                  >
                    <span className="dictionary-catalog-table__name">
                      <span>{catalog.catalogName}</span>
                    </span>
                    <span>{CATALOG_TYPE_LABELS[catalog.catalogType]}</span>
                  </div>
                );
              })}
              {filteredCatalogs.length === 0 && (
                <div className="dictionary-empty">没有匹配的数据字典。</div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Detail Panel */}
        <div className="dictionary-detail-panel">
          <div className="dictionary-detail-summary">
            {selectedCatalog ? (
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
                      onClick={saveCatalog}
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
                      title="复制字典编码"
                      className="dictionary-icon-button"
                      onClick={copyCatalogCode}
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
                          updateCatalogDraft({ catalogType: value as DictCatalogType })
                        }
                      />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="dictionary-detail-summary__name">
                      {selectedCatalog.catalogName}
                    </span>
                    <button
                      type="button"
                      title="编辑字典信息"
                      className="dictionary-icon-button"
                      onClick={startEditCatalog}
                    >
                      <Pencil size={13} />
                    </button>
                    {pendingDeleteCatalogId === selectedCatalog.id ? (
                      <>
                        <button
                          type="button"
                          title="确认删除字典"
                          className="dictionary-icon-button dictionary-icon-button--danger"
                          onClick={() => deleteCatalog(selectedCatalog)}
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          title="取消删除"
                          className="dictionary-icon-button"
                          onClick={() => setPendingDeleteCatalogId(null)}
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
                          setPendingDeleteCatalogId(selectedCatalog.id);
                          setCatalogDraft(null);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <span className="dictionary-detail-summary__id">
                      {selectedCatalog.catalogCode}
                    </span>
                    <button
                      type="button"
                      title="复制字典编码"
                      className="dictionary-icon-button"
                      onClick={copyCatalogCode}
                    >
                      <Copy size={13} />
                    </button>
                    <span className="dictionary-detail-summary__desc">
                      · {selectedCatalog.catalogDesc || '暂无描述'}
                    </span>
                    <span className="dictionary-detail-summary__category">
                      类别：{CATALOG_TYPE_LABELS[selectedCatalog.catalogType]}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <span className="dictionary-detail-summary__empty">暂无选中字典</span>
            )}
          </div>

          {selectedCatalog ? (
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
                className="dictionary-detail-table"
                data-testid="dictionary-detail-table"
              >
                <div className="dictionary-detail-table__head">
                  <span>名称</span>
                  <span>编码</span>
                  <span>附加代码</span>
                  <span>备注</span>
                  <span>启用</span>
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
                      {visibleDetailRows.map(({ detail, displayOrder }) => {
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
                                  : getDetailDropPosition(event, selectedCatalog.catalogType);
                              reorderDetail(detail, position);
                            }}
                            onDragEnd={endDetailDrag}
                          >
                            <span className="dictionary-detail-table__order">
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
                  {detailRows.length === 0 && (
                    <div className="dictionary-empty">当前字典还没有明细。</div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="dictionary-empty dictionary-empty--large">暂无数据字典。</div>
          )}
        </div>
      </AdminSplitPane>
    </section>
  );
}
