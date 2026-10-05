import { serializeDesignDocument } from '../design-document-save';
import type { DatabaseEditSessions } from '../edit-sessions';
import {
  assertWorkspaceWritable,
  EDITOR_UNSAVED_TAB_REASON,
  History,
  registerWorkspaceProtection,
} from '@shenbi/editor-core';
import {
  TableBatchPatchPanel,
  tableBatchLabels,
  type TableBatchAction,
} from './TableBatchPatchPanel';
import { DesignResourcePicker } from './DesignResourcePicker';
import { normalizeDatabaseIdentifier, tableIdentityKey } from '../table-identity';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dropdown, Modal } from 'antd';
import {
  ReactFlow,
  type Connection,
  type OnEdgesChange,
  type OnNodeDrag,
  type OnNodesChange,
  type ReactFlowInstance,
  type Viewport,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import {
  CanvasToolRail,
  CanvasZoomHud,
  TooltipButton,
  exportElementAsPng,
  useBackgroundTaskStore,
  type CanvasToolMode,
  type MinimapModel,
} from '@shenbi/editor-ui';
import type { MetadataColumnBehaviorPersistenceFields } from '@shenbi/schema';
import { resolveEditorDrawerHeight } from '@shenbi/editor-ui/editor-drawer';
import {
  Download,
  Filter,
  Focus,
  FolderPlus,
  GitCompareArrows,
  LayoutDashboard,
  ListChecks,
  LocateFixed,
  LoaderCircle,
  PlusSquare,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  applyPullToDocument,
  applyPushToRemoteSnapshot,
  buildDisplayNodes,
  compareDatabaseSchemas,
  createMockRemoteSnapshot,
  type FieldTypeLabelMap,
} from '../compare';
import { syncDocumentWithSchemaBundle } from '../adapters';
import { canPublishTable as canPublishTableByKind, canSyncMetadata } from '../compare-kind';
import { RelationEdge } from '../edges/RelationEdge';
import { RelationManager } from '../panels/RelationManager';
import {
  buildRelationPublishRows,
  updateDocumentRelation,
  type RelationPublishRow,
} from '../relation-properties';
import { resolveTableDataSource } from './er-table-data-source';
import type { TableDataPanelProps, TableDataLeaveGuard, TableDataRow } from './TableDataPanel';
import {
  ALL_DATABASE_GROUP_ID,
  createEmptyDatabaseDocument,
  getVisibleDatabaseGraph,
  normalizeDatabaseDocument,
} from '../document';
import { TableNode } from '../nodes/TableNode';
import {
  TableManager,
  type TableManagerEditState,
  type TableManagerProps,
} from '../panels/TableManager';
import { TableOperationPanel, type TableOperationPanelProps } from './TableOperationPanel';
import { addDesignMembers } from '../design-members';
import { readTableBusinessProperties, toTablePropertyValues } from '../table-properties';
import {
  buildTableOperationRows,
  normalizeTablePublishPreview,
  tableOperationKey,
  type TableOperation,
} from '../table-operations';
import {
  buildRelationNodeHighlightStateForEdges,
  getRelationSignature,
} from '../relation-highlight';
import { isMockDatabaseDocument, rehydrateMockDatabaseDocument } from '../mock-data';
import { useDatabaseErStore } from '../store';
import type {
  ColumnDef,
  DatabaseCompareResult,
  DatabaseSchemaBundle,
  DatabaseDiffScanResult,
  DatabaseERDisplayDocument,
  DatabaseERDocument,
  DatabaseResourceDraftOpenResult,
  DatabaseResourceSummary,
  DisplaySchemaStatus,
  DatabaseTableDataReadResult,
  MetadataTableSnapshot,
  MetadataRelationSnapshot,
  TablePropertyValues,
  DisplayTableNode,
  InteractiveRelationEdge,
  InteractiveTableNode,
  RelationEdge as PersistedRelationEdge,
  TableNode as PersistedTableNode,
} from '../types';
import { buildInteractiveRelationEdges, buildInteractiveTableNodes } from '../view-model';
import { buildCanvasBusyStatus, type CanvasBusyState } from './er-canvas-busy';
import { filterDatabaseGraphByTableSearch, normalizeTableSearchText } from './er-canvas-filter';
import {
  buildErTableFocusViewport,
  ER_TABLE_FOCUS_CONFIG,
  shouldHydrateDatabaseReveal,
} from './er-canvas-focus';
import { buildErMinimapModel } from './er-minimap';
import { buildErEmphasizedEdgeIds, shouldUpdateErMinimap } from './er-canvas-interaction';
import {
  buildErAutoLayout,
  buildErAutoLayoutViewport,
  toErAutoLayoutMeasurements,
} from './er-canvas-layout';
import {
  applyCanvasNodePositionsToDocument,
  collectProjectionPositionPersistItems,
  hasPersistentCanvasNodeChanges,
  syncCompareResultProjectionPositions,
} from './er-canvas-position';
import {
  shouldDeferInitialCompareDisplay,
  shouldRefreshLocodeResourceFromExternalContent,
  waitForErCanvasPaint,
  type ErCanvasResourceLoadState,
} from './er-canvas-startup';
import { ErCanvasLoadStatus } from './ErCanvasLoadStatus';
import '../styles/er.css';

export interface ERCanvasRendererProps {
  editSessions?: DatabaseEditSessions | undefined;
  context: CanvasRendererRenderContext;
}

const ER_NODE_TYPES = {
  table: TableNode,
};

const ER_EDGE_TYPES = {
  relation: RelationEdge,
};

const FIT_VIEW_MAX_ZOOM = 1;

function workingDesignContent(document: DatabaseERDocument): Record<string, unknown> {
  return document.docId || document.tableDesignSource
    ? serializeDesignDocument(document)
    : (document as unknown as Record<string, unknown>);
}

type ResourceHydrationResult = {
  kind: 'not-resource' | 'hydrated' | 'draft-only' | 'scan-failed';
  compareResult?: DatabaseCompareResult;
};
type ResourceHydrationOptions = {
  force?: boolean;
  preserveDocument?: boolean;
};
type StatusLegendItem = {
  status: DisplaySchemaStatus;
  label: string;
  description: string;
};

const STATUS_LEGEND_ITEMS: StatusLegendItem[] = [
  {
    status: 'synced',
    label: '已一致',
    description: '草稿、元数据、真实库已对齐。',
  },
  {
    status: 'local_only',
    label: '草稿新增',
    description: '仅草稿存在，待发布到真实库。',
  },
  {
    status: 'different',
    label: '有差异',
    description: '表或字段结构存在差异。',
  },
  {
    status: 'out_of_sync',
    label: '未对齐',
    description: '真实库或元数据单边存在，需要同步处理。',
  },
  {
    status: 'deleted_intent',
    label: '删除/缺失',
    description: '删除意图或真实库缺失。',
  },
];

const STATUS_LEGEND_PREVIEW_ITEMS = STATUS_LEGEND_ITEMS.slice(0, 3);

function StatusLegendControl() {
  const [open, setOpen] = useState(false);
  const panelId = 'er-status-legend-panel';

  const handleBlur = useCallback((event: React.FocusEvent<HTMLDivElement>) => {
    const nextTarget = event.relatedTarget;
    if (!nextTarget || !event.currentTarget.contains(nextTarget as Node)) {
      setOpen(false);
    }
  }, []);

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      setOpen(false);
    }
  }, []);

  return (
    <div
      className={`er-status-legend${open ? ' er-status-legend--open' : ''}`}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        className="er-status-legend__trigger"
        aria-label="状态颜色图例"
        aria-expanded={open}
        aria-controls={panelId}
        title="查看 ER 状态颜色说明"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="er-status-legend__preview" aria-hidden="true">
          {STATUS_LEGEND_PREVIEW_ITEMS.map((item) => (
            <span
              key={item.status}
              className={`er-status-legend__preview-dot er-status-legend__dot--${item.status}`}
            />
          ))}
        </span>
        <span className="er-status-legend__trigger-text">图例</span>
      </button>
      {open ? (
        <div
          id={panelId}
          className="er-status-legend__panel"
          role="region"
          aria-label="ER 状态颜色图例"
        >
          <div className="er-status-legend__heading">状态颜色</div>
          <ul className="er-status-legend__list">
            {STATUS_LEGEND_ITEMS.map((item) => (
              <li
                key={item.status}
                className={`er-status-legend__item er-status-legend__item--${item.status}`}
                data-testid={`er-status-legend-item-${item.status}`}
              >
                <span
                  className={`er-status-legend__item-dot er-status-legend__dot--${item.status}`}
                  aria-hidden="true"
                />
                <span className="er-status-legend__item-copy">
                  <span className="er-status-legend__item-label">{item.label}</span>
                  <span className="er-status-legend__item-description">{item.description}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function capInitialViewportZoom(viewport: Viewport): Viewport {
  if (viewport.zoom <= FIT_VIEW_MAX_ZOOM) {
    return viewport;
  }
  return {
    ...viewport,
    zoom: FIT_VIEW_MAX_ZOOM,
  };
}

function shouldIgnoreNodeSelection(eventTarget: EventTarget | null) {
  const target = eventTarget as HTMLElement | null;
  return Boolean(
    target?.closest('.er-table-node__action, .react-flow__handle, .er-table-node__row-handle'),
  );
}

function shouldRefreshTableReveal(
  compareResult: DatabaseCompareResult | undefined,
  tableName: string,
  resourceId?: string,
) {
  const tableKey = normalizeDatabaseIdentifier(tableName);
  const table = compareResult?.tables.find(
    (item) =>
      (!resourceId || item.resourceId === resourceId) &&
      normalizeDatabaseIdentifier(item.tableName) === tableKey,
  );
  return !table || table.displayStatus !== 'synced' || table.compareKind !== 'synced';
}

function isFieldTypeLabelMap(value: unknown): value is FieldTypeLabelMap {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value as Record<string, unknown>).every((item) => typeof item === 'string')
  );
}

function isDatabaseAiContextContent(
  value: unknown,
): value is { type: 'database-er-ai-context' | 'database-er-ai-table-context' } {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    ((value as { type?: unknown }).type === 'database-er-ai-context' ||
      (value as { type?: unknown }).type === 'database-er-ai-table-context')
  );
}

function canSyncMetadataFromNode(node: DisplayTableNode | null | undefined) {
  return Boolean(
    node &&
    canSyncMetadata(node.data.compareKind, node.data.physicalDriftStatus, node.data.publishStatus),
  );
}

function getNonSelectionChanges<T extends { type: string }>(changes: readonly T[]): T[] {
  return changes.filter((change) => change.type !== 'select');
}

function mergeRuntimeNodes(
  nextNodes: InteractiveTableNode[],
  previousNodes: InteractiveTableNode[],
  options: { preserveRemoteProjectionPosition?: boolean } = {},
): InteractiveTableNode[] {
  const previousNodeMap = new Map(previousNodes.map((node) => [node.id, node]));
  const preserveRemoteProjectionPosition = options.preserveRemoteProjectionPosition ?? true;
  return nextNodes.map((node) => {
    const previousNode = previousNodeMap.get(node.id);
    if (!previousNode) {
      return node;
    }

    return {
      ...node,
      ...(preserveRemoteProjectionPosition && node.data.isRemoteProjection
        ? { position: previousNode.position }
        : {}),
      ...(previousNode.width ? { width: previousNode.width } : {}),
      ...(previousNode.height ? { height: previousNode.height } : {}),
      ...(previousNode.measured ? { measured: previousNode.measured } : {}),
      ...(previousNode.dragging ? { dragging: previousNode.dragging } : {}),
    };
  });
}

function hasPersistentEdgeChanges(changes: readonly { type: string }[]) {
  return changes.some((change) => change.type !== 'select');
}

function areTemporarySearchNodeChanges(changes: readonly { type: string }[]) {
  return changes.every((change) => change.type === 'position' || change.type === 'dimensions');
}

function isSameTableName(first: string, second: string) {
  return normalizeDatabaseIdentifier(first) === normalizeDatabaseIdentifier(second);
}

function findPhysicalProjectionPosition(
  nodes: readonly InteractiveTableNode[],
  tableName: string,
  resourceId?: string,
) {
  return nodes.find(
    (node) =>
      node.data.isRemoteProjection &&
      node.data.projectionSource === 'physical' &&
      (!resourceId || node.data.resourceId === resourceId) &&
      isSameTableName(node.data.tableName, tableName),
  )?.position;
}

function scopeCompareResult(
  compareResult: DatabaseCompareResult,
  tableName?: string,
): DatabaseCompareResult {
  if (!tableName) {
    return compareResult;
  }
  const tables = compareResult.tables.filter((table) => table.tableName === tableName);
  const pushPreview = compareResult.pushPreview.filter((line) => line.includes(tableName));
  const pullPreview = compareResult.pullPreview.filter((line) => line.includes(tableName));
  return {
    ...compareResult,
    tables,
    pushPreview,
    pullPreview,
  };
}

function isEditableTarget(target: EventTarget | null) {
  const element = target instanceof HTMLElement ? target : document.activeElement;
  return (
    element instanceof HTMLElement &&
    (element.tagName === 'INPUT' ||
      element.tagName === 'TEXTAREA' ||
      element.tagName === 'SELECT' ||
      element.isContentEditable ||
      Boolean(element.closest('.er-table-data')))
  );
}

function isSameViewport(first: Viewport, second: Viewport) {
  return first.x === second.x && first.y === second.y && first.zoom === second.zoom;
}

const NEW_DRAFT_TABLE_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

interface NewDraftTableFormState {
  tableName: string;
  tableLabelName: string;
  tableComment: string;
  withPrimaryKey: boolean;
}

function createDefaultNewDraftTableForm(): NewDraftTableFormState {
  return {
    tableName: '',
    tableLabelName: '',
    tableComment: '',
    withPrimaryKey: true,
  };
}

function buildDefaultNewDraftTableColumns(withPrimaryKey: boolean): ColumnDef[] {
  if (!withPrimaryKey) {
    return [];
  }
  return [
    {
      name: 'ID',
      type: 'long',
      fieldType: 'long',
      label: 'ID',
      comment: 'ID',
      isPrimaryKey: true,
      notNull: true,
      autoIncrement: false,
    },
  ];
}

function validateNewDraftTableForm(
  form: NewDraftTableFormState,
  existingTableNames: ReadonlySet<string>,
): string | undefined {
  const tableName = form.tableName.trim();
  if (!tableName) {
    return '表名不能为空';
  }
  if (!NEW_DRAFT_TABLE_NAME_PATTERN.test(tableName)) {
    return '表名只能由字母、数字、下划线组成，并以字母开头';
  }
  if (existingTableNames.has(normalizeDatabaseIdentifier(tableName))) {
    return `表「${tableName}」已存在`;
  }
  if (!form.tableLabelName.trim()) {
    return '中文名不能为空';
  }
  return undefined;
}

export function ERCanvasRenderer({ context, editSessions }: ERCanvasRendererProps) {
  const fileId = context.file.id ?? '';
  const hasFileId = fileId.length > 0;
  const fallbackName = context.file.name ?? '未命名数据库';
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const reactFlowInstance = useRef<ReactFlowInstance<
    InteractiveTableNode,
    InteractiveRelationEdge
  > | null>(null);
  const runtimeReadyRef = useRef(context.canvasHost.interaction?.onRuntimeReady);
  const viewportRef = useRef<Viewport>({ x: 0, y: 0, zoom: 1 });
  const scheduledViewportFrameRef = useRef<number | null>(null);
  const pendingViewportRef = useRef<Viewport | null>(null);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const pendingCompareFitRef = useRef(false);
  const autoDiffFileIdsRef = useRef(new Set<string>());
  const mockHydratedFileIdsRef = useRef(new Set<string>());
  const resourceHydrationRef = useRef(new Map<string, Promise<ResourceHydrationResult>>());
  const resourceHydrationPreserveDocumentRef = useRef(new Map<string, boolean>());
  const locodeResourceFileIdsRef = useRef(new Set<string>());
  const externalResourceContentRef = useRef<unknown>(undefined);
  const externalResourceContentSeenRef = useRef(false);
  const isNodeDraggingRef = useRef(false);
  const isCanvasInteractingRef = useRef(false);
  const tableDesignPersistPromiseRef = useRef<Promise<void> | null>(null);
  const minimapModelRef = useRef<MinimapModel | undefined>(undefined);
  const hasPendingNodePositionCommitRef = useRef(false);
  const canvasBusyTokenRef = useRef(0);
  const wasTableSearchActiveRef = useRef(false);
  const tableSearchViewportSnapshotRef = useRef<Viewport | null>(null);
  const selectedNodeIdRef = useRef<string | null>(null);
  const tableDrawerHeightRef = useRef<number | undefined>(undefined);
  const tableFocusRequestIdRef = useRef(0);
  const rendererLifecycleRef = useRef(0);
  const resourceLoadTokenRef = useRef(0);
  const contextFileIsDirty = context.file.isDirty === true;
  const previousFileDirtyPropRef = useRef(contextFileIsDirty);
  const latestFileDirtyRef = useRef(contextFileIsDirty);
  const workingHistoryRef = useRef<{ fileId: string; history: History<string> } | null>(null);
  const lastHostEchoRef = useRef<{ fileId: string; content: string } | null>(null);
  const workingReplacementTokenRef = useRef(0);
  const getWorkingHistory = useCallback(
    (content: string) => {
      if (workingHistoryRef.current?.fileId !== fileId) {
        const history = new History(content);
        const snapshot = context.document?.getHistorySnapshot?.();
        if (snapshot?.current === content) history.importSnapshot(snapshot);
        workingHistoryRef.current = { fileId, history };
      }
      return workingHistoryRef.current.history;
    },
    [context.document, fileId],
  );
  const reportWorkingHistory = useCallback(
    (history: History<string>) => {
      context.document?.setHistorySnapshot?.(history.exportSnapshot());
      context.document?.reportUndoRedoState({
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
      });
    },
    [context.document],
  );
  if (previousFileDirtyPropRef.current !== contextFileIsDirty) {
    previousFileDirtyPropRef.current = contextFileIsDirty;
    latestFileDirtyRef.current = contextFileIsDirty;
  }

  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [activeTool, setActiveTool] = useState<CanvasToolMode>('select');
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const [showZoomMenu, setShowZoomMenu] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [tableDrawerHeight, setTableDrawerHeight] = useState<number | undefined>(undefined);
  const [selectedTableData, setSelectedTableData] = useState<DatabaseTableDataReadResult | null>(
    null,
  );
  const [selectedFreshMetadata, setSelectedFreshMetadata] = useState<{
    key: string;
    table: MetadataTableSnapshot | null;
  } | null>(null);
  const selectedDataMetadataCache = useRef<{
    key: string;
    reload: number;
    table: MetadataTableSnapshot | null;
  } | null>(null);
  const [selectedTableDataLoading, setSelectedTableDataLoading] = useState(false);
  const [selectedTableDataError, setSelectedTableDataError] = useState<string | undefined>();
  const [selectedTableDataPage, setSelectedTableDataPage] = useState({ pageNo: 1, pageSize: 20 });
  const [selectedTableDataFilters, setSelectedTableDataFilters] = useState<Record<string, unknown>>(
    {},
  );
  const [selectedTableDataReloadKey, setSelectedTableDataReloadKey] = useState(0);
  const [selectedTableDataActive, setSelectedTableDataActive] = useState(false);
  const [pendingConnection, setPendingConnection] = useState<Connection | null>(null);
  const [selectedRelationEdgeId, setSelectedRelationEdgeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [hoveredColumn, setHoveredColumn] = useState<{ nodeId: string; columnName: string } | null>(
    null,
  );
  const [isNodeDragging, setIsNodeDragging] = useState(false);
  const [isLocodeResourceFile, setIsLocodeResourceFile] = useState(false);
  const [tableSearchText, setTableSearchText] = useState('');
  const [temporarySearchPositions, setTemporarySearchPositions] = useState<
    Map<string, { x: number; y: number }>
  >(new Map());
  const [canvasBusyState, setCanvasBusyState] = useState<CanvasBusyState | null>(null);
  const [resourceLoadState, setResourceLoadState] = useState<ErCanvasResourceLoadState | null>(
    null,
  );
  const [initializedGraphFileId, setInitializedGraphFileId] = useState<string | null>(null);
  const [publishingTableName, setPublishingTableName] = useState<string | null>(null);
  const [fieldTypeLabels, setFieldTypeLabels] = useState<FieldTypeLabelMap>({});
  const [batchAction, setBatchAction] = useState<TableBatchAction>();
  const [resourcePickerOpen, setResourcePickerOpen] = useState(false);
  const [tableResourceOptions, setTableResourceOptions] = useState<DatabaseResourceSummary[]>([]);
  const [databaseFilter, setDatabaseFilter] = useState('');
  const [newTableResourceId, setNewTableResourceId] = useState('');
  const [newDraftTableModalOpen, setNewDraftTableModalOpen] = useState(false);
  const [newDraftTableForm, setNewDraftTableForm] = useState(createDefaultNewDraftTableForm);
  const [newDraftTableSubmitError, setNewDraftTableSubmitError] = useState<string | undefined>();
  const [isCreatingDraftTable, setIsCreatingDraftTable] = useState(false);
  const [missingDraftCreation, setMissingDraftCreation] = useState<{
    nodeId: string;
    busy: boolean;
    error?: string | undefined;
  } | null>(null);
  useEffect(() => {
    setNewDraftTableModalOpen(false);
    setNewTableResourceId('');
    setNewDraftTableSubmitError(undefined);
    setIsCreatingDraftTable(false);
    setMissingDraftCreation(null);
  }, [fileId]);
  const [pendingRelationAutoLayoutSignature, setPendingRelationAutoLayoutSignature] = useState<
    string | null
  >(null);
  const cancelPendingTableFocus = useCallback(() => {
    tableFocusRequestIdRef.current += 1;
  }, []);
  const dataLeaveGuard = useRef<TableDataLeaveGuard | null>(null);
  const registerDataLeaveGuard = useCallback((guard: TableDataLeaveGuard | null) => {
    dataLeaveGuard.current = guard;
  }, []);
  const updateSelectedNodeId = useCallback(async (nodeId: string | null) => {
    if (nodeId === selectedNodeIdRef.current) return;
    if (dataLeaveGuard.current && !(await dataLeaveGuard.current())) return;
    tableFocusRequestIdRef.current += 1;
    selectedNodeIdRef.current = nodeId;
    setSelectedNodeId(nodeId);
  }, []);
  const handleTableDrawerHeightChange = useCallback((height: number) => {
    if (!Number.isFinite(height) || height <= 0) {
      return;
    }
    tableDrawerHeightRef.current = height;
    setTableDrawerHeight((current) =>
      current !== undefined && Math.abs(current - height) < 0.5 ? current : height,
    );
  }, []);
  const isCanvasInteracting = isNodeDragging || isViewportPanning;
  const feedbackAccess = useMemo(
    () =>
      context.environment.pluginContext
        ? getPluginFeedbackAccess(context.environment.pluginContext)
        : undefined,
    [context.environment.pluginContext],
  );
  const commandAccess = useMemo(
    () =>
      context.environment.pluginContext
        ? getPluginCommandAccess(context.environment.pluginContext)
        : undefined,
    [context.environment.pluginContext],
  );
  const beginCanvasBusy = useCallback((message: string) => {
    const token = canvasBusyTokenRef.current + 1;
    canvasBusyTokenRef.current = token;
    setCanvasBusyState({ token, message });
    return token;
  }, []);
  const updateCanvasBusy = useCallback((token: number, message: string) => {
    setCanvasBusyState((current) => (current?.token === token ? { ...current, message } : current));
  }, []);
  const endCanvasBusy = useCallback((token: number) => {
    setCanvasBusyState((current) => (current?.token === token ? null : current));
  }, []);

  const currentDocument = useDatabaseErStore((state) =>
    hasFileId ? state.documentsByFileId[fileId] : undefined,
  );
  const compareResult = useDatabaseErStore((state) =>
    hasFileId ? state.compareResultsByFileId[fileId] : undefined,
  );
  const compareResultRef = useRef(compareResult);
  compareResultRef.current = compareResult;
  const selectedGroupId = useDatabaseErStore((state) =>
    hasFileId
      ? (state.selectedGroupByFileId[fileId] ?? ALL_DATABASE_GROUP_ID)
      : ALL_DATABASE_GROUP_ID,
  );
  const setDocument = useDatabaseErStore((state) => state.setDocument);
  const setSelectedGroup = useDatabaseErStore((state) => state.setSelectedGroup);
  const setActiveDatabaseId = useDatabaseErStore((state) => state.setActiveDatabaseId);
  const setCompareResult = useDatabaseErStore((state) => state.setCompareResult);
  const setFocusedCompareTable = useDatabaseErStore((state) => state.setFocusedCompareTable);
  const databaseDiffTask = useBackgroundTaskStore((state) => {
    if (!hasFileId) {
      return undefined;
    }
    return Object.values(state.tasks)
      .filter(
        (task) =>
          task.kind === 'database-diff' && task.fileId === fileId && task.status === 'running',
      )
      .sort((left, right) => right.updatedAt - left.updatedAt)[0];
  });

  useEffect(() => {
    isCanvasInteractingRef.current = isCanvasInteracting;
    if (isCanvasInteracting) {
      setHoveredColumn(null);
      setHoveredEdgeId(null);
    }
  }, [isCanvasInteracting]);

  const applyViewportState = useCallback((nextViewport: Viewport) => {
    viewportRef.current = nextViewport;
    setViewport((current) => (isSameViewport(current, nextViewport) ? current : nextViewport));
  }, []);

  const cancelScheduledViewportUpdate = useCallback(() => {
    if (scheduledViewportFrameRef.current !== null) {
      cancelAnimationFrame(scheduledViewportFrameRef.current);
      scheduledViewportFrameRef.current = null;
    }
    pendingViewportRef.current = null;
  }, []);

  const setViewportImmediately = useCallback(
    (nextViewport: Viewport) => {
      cancelScheduledViewportUpdate();
      applyViewportState(nextViewport);
    },
    [applyViewportState, cancelScheduledViewportUpdate],
  );

  const scheduleViewportUpdate = useCallback(
    (nextViewport: Viewport) => {
      pendingViewportRef.current = nextViewport;
      if (scheduledViewportFrameRef.current !== null) {
        return;
      }

      scheduledViewportFrameRef.current = requestAnimationFrame(() => {
        scheduledViewportFrameRef.current = null;
        const pendingViewport = pendingViewportRef.current;
        pendingViewportRef.current = null;
        if (pendingViewport) {
          applyViewportState(pendingViewport);
        }
      });
    },
    [applyViewportState],
  );

  useEffect(() => () => cancelScheduledViewportUpdate(), [cancelScheduledViewportUpdate]);

  useEffect(() => {
    tableFocusRequestIdRef.current += 1;
    selectedNodeIdRef.current = null;
    setSelectedNodeId(null);
    setSelectedRelationEdgeId(null);
    return () => {
      tableFocusRequestIdRef.current += 1;
      rendererLifecycleRef.current += 1;
      tableDesignPersistPromiseRef.current = null;
    };
  }, [fileId]);

  useEffect(() => {
    setActiveDatabaseId(hasFileId ? fileId : undefined);
  }, [fileId, hasFileId, setActiveDatabaseId]);

  useEffect(() => {
    let cancelled = false;
    void waitForErCanvasPaint().then(() => {
      if (!cancelled) setInitializedGraphFileId(fileId);
    });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  useEffect(() => {
    externalResourceContentSeenRef.current = false;
    externalResourceContentRef.current = undefined;
  }, [fileId]);

  useEffect(() => {
    const isKnownResourceFile =
      hasFileId &&
      (locodeResourceFileIdsRef.current.has(fileId) ||
        Boolean(currentDocument?.docId || currentDocument?.locodeResource?.serviceId));
    if (isKnownResourceFile) {
      locodeResourceFileIdsRef.current.add(fileId);
    }
    setIsLocodeResourceFile(isKnownResourceFile);
  }, [currentDocument?.docId, currentDocument?.locodeResource?.serviceId, fileId, hasFileId]);

  useEffect(() => {
    if (!hasFileId) {
      return;
    }
    if (
      isDatabaseAiContextContent(context.content) &&
      (locodeResourceFileIdsRef.current.has(fileId) ||
        Boolean(currentDocument?.docId || currentDocument?.locodeResource?.serviceId))
    ) {
      return;
    }
    let cancelled = false;
    const replacementToken = workingReplacementTokenRef.current;
    void waitForErCanvasPaint().then(() => {
      if (cancelled || workingReplacementTokenRef.current !== replacementToken) return;
      const normalized = normalizeDatabaseDocument(context.content, fallbackName);
      const stored = useDatabaseErStore.getState().documentsByFileId[fileId];
      const content = JSON.stringify(workingDesignContent(normalized));
      const historyAlreadyLoaded = workingHistoryRef.current?.fileId === fileId;
      const history = getWorkingHistory(content);
      if (
        lastHostEchoRef.current?.fileId === fileId &&
        lastHostEchoRef.current.content === content
      ) {
        reportWorkingHistory(history);
        return;
      }
      if (historyAlreadyLoaded && history.getCurrent() !== content) history.clear(content);
      reportWorkingHistory(history);
      setDocument(fileId, {
        ...normalized,
        ...(stored?.docId ? { docId: stored.docId } : {}),
        ...(stored?.localRevision !== undefined ? { localRevision: stored.localRevision } : {}),
        ...(stored?.protectionScope ? { protectionScope: stored.protectionScope } : {}),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    context.content,
    currentDocument?.locodeResource?.serviceId,
    fallbackName,
    fileId,
    getWorkingHistory,
    hasFileId,
    reportWorkingHistory,
    setDocument,
  ]);

  useEffect(() => {
    if (!hasFileId || !currentDocument || mockHydratedFileIdsRef.current.has(fileId)) {
      return;
    }

    mockHydratedFileIdsRef.current.add(fileId);

    if (!isMockDatabaseDocument(currentDocument)) {
      return;
    }

    const nextDocument = rehydrateMockDatabaseDocument(currentDocument);
    const remoteSnapshot = createMockRemoteSnapshot(nextDocument);
    setDocument(fileId, nextDocument);
    setCompareResult(fileId, compareDatabaseSchemas(nextDocument, remoteSnapshot));
    setFocusedCompareTable(fileId, undefined);
    autoDiffFileIdsRef.current.add(fileId);
    context.document?.replaceDocument?.(
      nextDocument.docId
        ? serializeDesignDocument(nextDocument)
        : (nextDocument as unknown as Record<string, unknown>),
    );
  }, [
    context.document,
    currentDocument,
    fileId,
    hasFileId,
    setCompareResult,
    setDocument,
    setFocusedCompareTable,
  ]);

  useEffect(() => {
    runtimeReadyRef.current = context.canvasHost.interaction?.onRuntimeReady;
  }, [context.canvasHost.interaction]);

  useEffect(() => {
    if (!commandAccess) {
      setFieldTypeLabels({});
      return;
    }
    let cancelled = false;
    const loadFieldTypeLabels = async () => {
      try {
        const result = await commandAccess.execute('locode.database.listFieldTypeLabels');
        if (!cancelled && isFieldTypeLabelMap(result)) {
          setFieldTypeLabels(result);
          return;
        }
        if (!cancelled) {
          setFieldTypeLabels({});
        }
      } catch {
        if (!cancelled) {
          setFieldTypeLabels({});
        }
      }
    };
    void loadFieldTypeLabels();
    return () => {
      cancelled = true;
    };
  }, [commandAccess]);

  const emptyDocument = useMemo(() => createEmptyDatabaseDocument(fallbackName), [fallbackName]);
  const document =
    currentDocument ??
    (hasFileId ? emptyDocument : normalizeDatabaseDocument(context.content, fallbackName));
  useEffect(() => {
    if (hasFileId) editSessions?.trackDesign(fileId, document);
  }, [editSessions, fileId, document, hasFileId]);
  const latestDocumentRef = useRef(document);
  useEffect(() => {
    latestDocumentRef.current = document;
  }, [document]);

  const shouldDeferDisplayCompare = shouldDeferInitialCompareDisplay({
    hasFileId,
    document,
    compareResult,
    hasAutoDiffRun: hasFileId && autoDiffFileIdsRef.current.has(fileId),
  });
  const isPreparingGraph =
    hasFileId && initializedGraphFileId !== fileId && !isMockDatabaseDocument(document);
  const deferDisplayNodes = shouldDeferDisplayCompare || isPreparingGraph;
  const editableVisibleGraph = useMemo(
    () => getVisibleDatabaseGraph(document, selectedGroupId),
    [document, selectedGroupId],
  );
  const displayDocument = useMemo<DatabaseERDisplayDocument>(
    () => ({
      ...document,
      edges: deferDisplayNodes ? [] : document.edges,
      nodes: deferDisplayNodes
        ? []
        : buildDisplayNodes(document, compareResult, { fieldTypeLabels }),
    }),
    [compareResult, document, fieldTypeLabels, deferDisplayNodes],
  );
  const activeDatabaseFilter =
    (document.resources?.length ?? 0) > 1 &&
    document.resources?.some((resource) => resource.resourceId === databaseFilter)
      ? databaseFilter
      : '';
  const groupedVisibleGraph = useMemo(() => {
    const grouped = getVisibleDatabaseGraph(displayDocument, selectedGroupId);
    if (!activeDatabaseFilter) return grouped;
    const nodes = grouped.nodes.filter((node) => node.data.resourceId === activeDatabaseFilter);
    const ids = new Set(nodes.map((node) => node.id));
    return {
      ...grouped,
      nodes,
      edges: grouped.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)),
    };
  }, [displayDocument, selectedGroupId, activeDatabaseFilter]);
  const normalizedTableSearchText = useMemo(
    () => normalizeTableSearchText(tableSearchText),
    [tableSearchText],
  );
  const filteredVisibleGraph = useMemo(
    () => filterDatabaseGraphByTableSearch(groupedVisibleGraph, normalizedTableSearchText),
    [groupedVisibleGraph, normalizedTableSearchText],
  );
  const isTableSearchActive = normalizedTableSearchText.length > 0;
  const searchRenderPositions = useMemo(() => {
    if (!isTableSearchActive) {
      return undefined;
    }
    if (filteredVisibleGraph.nodes.length === 0) {
      return new Map<string, { x: number; y: number }>();
    }

    const renderPositions = new Map<string, { x: number; y: number }>();
    const missingNodes: typeof filteredVisibleGraph.nodes = [];
    filteredVisibleGraph.nodes.forEach((node) => {
      const temporaryPosition = temporarySearchPositions.get(node.id);
      if (temporaryPosition) {
        renderPositions.set(node.id, temporaryPosition);
        return;
      }
      missingNodes.push(node);
    });

    if (missingNodes.length > 0) {
      const layoutResult = buildErAutoLayout(filteredVisibleGraph.nodes, {
        edges: filteredVisibleGraph.edges,
        viewportSize,
      });
      filteredVisibleGraph.nodes.forEach((node) => {
        if (!renderPositions.has(node.id)) {
          const position = layoutResult.positions.get(node.id);
          if (position) {
            renderPositions.set(node.id, position);
          }
        }
      });
    }

    return renderPositions;
  }, [filteredVisibleGraph.nodes, isTableSearchActive, temporarySearchPositions, viewportSize]);
  const visibleGraph = useMemo(() => {
    if (!isTableSearchActive || !searchRenderPositions) {
      return filteredVisibleGraph;
    }

    return {
      ...filteredVisibleGraph,
      nodes: filteredVisibleGraph.nodes.map((node) => {
        const temporaryPosition = searchRenderPositions.get(node.id);
        return temporaryPosition
          ? {
              ...node,
              position: { ...temporaryPosition },
            }
          : node;
      }),
    };
  }, [filteredVisibleGraph, isTableSearchActive, searchRenderPositions]);
  const visibleGraphRef = useRef(visibleGraph);
  visibleGraphRef.current = visibleGraph;
  const tableSearchResultCount = filteredVisibleGraph.nodes.length;
  const tableSearchTotalCount = groupedVisibleGraph.nodes.length;
  const tableSearchLayoutKey = useMemo(
    () =>
      isTableSearchActive
        ? filteredVisibleGraph.nodes
            .map((node) => `${node.id}:${node.data.columns?.length ?? 0}`)
            .join('|')
        : '',
    [filteredVisibleGraph.nodes, isTableSearchActive],
  );
  const visibleNodeIds = useMemo(
    () => new Set(visibleGraph.nodes.map((node) => node.id)),
    [visibleGraph.nodes],
  );
  const hoverEmphasizedEdgeIds = useMemo(
    () =>
      buildErEmphasizedEdgeIds({
        edges: visibleGraph.edges,
        hoveredColumn,
        hoveredEdgeId,
        isCanvasInteracting,
      }),
    [hoveredColumn, hoveredEdgeId, isCanvasInteracting, visibleGraph.edges],
  );
  const selectedRelationEdge = useMemo(
    () =>
      selectedRelationEdgeId
        ? (visibleGraph.edges.find((edge) => edge.id === selectedRelationEdgeId) ?? null)
        : null,
    [selectedRelationEdgeId, visibleGraph.edges],
  );
  const selectedRelationParent = selectedRelationEdge
    ? document.nodes.find((node) => node.id === selectedRelationEdge.source)
    : undefined;
  const selectedRelationChild = selectedRelationEdge
    ? document.nodes.find((node) => node.id === selectedRelationEdge.target)
    : undefined;
  const selectedNodeRelationEdges = useMemo(
    () =>
      selectedNodeId
        ? visibleGraph.edges.filter(
            (edge) => edge.source === selectedNodeId || edge.target === selectedNodeId,
          )
        : [],
    [selectedNodeId, visibleGraph.edges],
  );
  const relationFocusEdges = useMemo(
    () => (selectedRelationEdge ? [selectedRelationEdge] : selectedNodeRelationEdges),
    [selectedNodeRelationEdges, selectedRelationEdge],
  );
  const emphasizedEdgeIds = useMemo(() => {
    if (relationFocusEdges.length === 0) {
      return hoverEmphasizedEdgeIds;
    }
    const nextEdgeIds = new Set(hoverEmphasizedEdgeIds);
    relationFocusEdges.forEach((edge) => {
      nextEdgeIds.add(edge.id);
    });
    return nextEdgeIds;
  }, [hoverEmphasizedEdgeIds, relationFocusEdges]);
  const hasHoverFocus = emphasizedEdgeIds.size > 0;
  const relationNodeHighlightState = useMemo(
    () => buildRelationNodeHighlightStateForEdges(relationFocusEdges),
    [relationFocusEdges],
  );
  const selectedGroupName = useMemo(
    () =>
      selectedGroupId === ALL_DATABASE_GROUP_ID
        ? '全部'
        : (document.groups.find((group) => group.id === selectedGroupId)?.name ?? '未分组'),
    [document.groups, selectedGroupId],
  );
  const existingDraftTableNames = useMemo(() => {
    const tableNames = new Set<string>();
    const addTableName = (table: { tableName: string; resourceId?: string }) => {
      if (!newTableResourceId || table.resourceId === newTableResourceId) {
        tableNames.add(normalizeDatabaseIdentifier(table.tableName));
      }
    };
    document.nodes.forEach((node) => addTableName(node.data));
    compareResult?.tables.forEach(addTableName);
    compareResult?.draftSnapshot.tables.forEach(addTableName);
    compareResult?.metadataSnapshot.tables.forEach(addTableName);
    compareResult?.physicalDrift.tables.forEach(addTableName);
    return tableNames;
  }, [
    compareResult?.draftSnapshot.tables,
    compareResult?.metadataSnapshot.tables,
    compareResult?.physicalDrift.tables,
    compareResult?.tables,
    document.nodes,
    newTableResourceId,
  ]);
  const newDraftTableValidationError = useMemo(
    () => validateNewDraftTableForm(newDraftTableForm, existingDraftTableNames),
    [existingDraftTableNames, newDraftTableForm],
  );
  const hasNewDraftTableInput = Boolean(
    newDraftTableForm.tableName.trim() ||
    newDraftTableForm.tableLabelName.trim() ||
    newDraftTableForm.tableComment.trim(),
  );
  const newDraftTableVisibleError =
    newDraftTableSubmitError ?? (hasNewDraftTableInput ? newDraftTableValidationError : undefined);
  const effectivePan = isSpacePressed || activeTool === 'pan';
  const shouldUpdateMinimap = shouldUpdateErMinimap(isCanvasInteracting);
  const minimapModel = useMemo(() => {
    if (!shouldUpdateMinimap && minimapModelRef.current) {
      return minimapModelRef.current;
    }
    const nextModel = buildErMinimapModel({
      nodes: visibleGraph.nodes,
      viewport,
      viewportWidth: viewportSize.width,
      viewportHeight: viewportSize.height,
    });
    minimapModelRef.current = nextModel;
    return nextModel;
  }, [shouldUpdateMinimap, viewport, viewportSize.height, viewportSize.width, visibleGraph.nodes]);

  useEffect(() => {
    viewportRef.current = viewport;
    setZoom(viewport.zoom);
  }, [viewport]);

  useEffect(() => {
    if (selectedNodeId && !visibleNodeIds.has(selectedNodeId)) {
      updateSelectedNodeId(null);
    }
  }, [selectedNodeId, updateSelectedNodeId, visibleNodeIds]);

  useEffect(() => {
    if (
      selectedRelationEdgeId &&
      !visibleGraph.edges.some((edge) => edge.id === selectedRelationEdgeId)
    ) {
      setSelectedRelationEdgeId(null);
    }
  }, [selectedRelationEdgeId, visibleGraph.edges]);

  useEffect(() => {
    if (isTableSearchActive) {
      setPendingConnection(null);
    }
  }, [isTableSearchActive]);

  useEffect(() => {
    if (!pendingCompareFitRef.current || visibleGraph.nodes.length === 0) {
      return;
    }

    pendingCompareFitRef.current = false;
    void reactFlowInstance.current?.fitView({
      nodes: visibleGraph.nodes.map((node) => ({ id: node.id })),
      padding: 0.2,
      duration: 220,
      minZoom: 0.35,
      maxZoom: FIT_VIEW_MAX_ZOOM,
    });
  }, [visibleGraph.nodes]);

  const replaceDocument = useCallback(
    (
      nextDocument: DatabaseERDocument,
      options?: {
        markDirty?: boolean;
        recordHistory?: boolean;
        previousDocument?: DatabaseERDocument;
      },
    ) => {
      if (!hasFileId) {
        return;
      }
      if (options?.markDirty ?? true) {
        const scope = nextDocument.protectionScope;
        if (scope) assertWorkspaceWritable(scope, fileId);
      }
      const persistContent = workingDesignContent(nextDocument);
      const content = JSON.stringify(persistContent);
      const previous =
        options?.previousDocument ??
        useDatabaseErStore.getState().documentsByFileId[fileId] ??
        latestDocumentRef.current;
      const history = getWorkingHistory(JSON.stringify(workingDesignContent(previous)));
      if (options?.recordHistory === false) {
        history.replaceCurrent(content);
      } else if (options?.markDirty ?? true) {
        history.replaceCurrent(JSON.stringify(workingDesignContent(previous)));
        if (history.getCurrent() !== content) history.push(content);
      } else {
        history.replaceCurrent(content);
      }
      lastHostEchoRef.current = { fileId, content };
      workingReplacementTokenRef.current += 1;
      latestDocumentRef.current = nextDocument;
      setDocument(fileId, nextDocument);
      // 数据库设计文档在 hydrate 未完成时 docId 可能缺失，但 tableDesignSource 仍在：
      // 依据二者任一走标准序列化，避免把运行时画布文档原样写盘后失去设计文档身份。
      context.document?.replaceDocument?.(persistContent);
      reportWorkingHistory(history);
      if (options?.markDirty ?? true) {
        latestFileDirtyRef.current = true;
        context.document?.markDirty(true);
      }
    },
    [context.document, fileId, getWorkingHistory, hasFileId, reportWorkingHistory, setDocument],
  );

  const hydrateResourceDraft = useCallback(
    async (options?: ResourceHydrationOptions): Promise<ResourceHydrationResult> => {
      if (!hasFileId || !commandAccess) {
        return { kind: 'not-resource' };
      }

      const force = options?.force === true;
      const preserveDocument = options?.preserveDocument ?? latestFileDirtyRef.current;
      if (!force && currentDocument?.locodeResource?.serviceId && compareResult) {
        locodeResourceFileIdsRef.current.add(fileId);
        setIsLocodeResourceFile(true);
        return {
          kind: 'hydrated',
          compareResult,
        };
      }

      const hydrationKey = `${rendererLifecycleRef.current}:${force ? `${fileId}:force` : fileId}`;
      if (preserveDocument) {
        resourceHydrationPreserveDocumentRef.current.set(hydrationKey, true);
      }
      const inflight = resourceHydrationRef.current.get(hydrationKey);
      if (inflight) {
        return await inflight;
      }

      const request = (async (): Promise<ResourceHydrationResult> => {
        const lifecycleAtRequest = rendererLifecycleRef.current;
        const token = ++resourceLoadTokenRef.current;
        const isCurrentRequest = () =>
          rendererLifecycleRef.current === lifecycleAtRequest &&
          resourceLoadTokenRef.current === token;
        const updateLoadState = (status: ErCanvasResourceLoadState['status'], message?: string) => {
          if (isCurrentRequest())
            setResourceLoadState({ fileId, token, status, ...(message ? { message } : {}) });
        };
        updateLoadState('loading');
        try {
          await waitForErCanvasPaint();
          if (!isCurrentRequest()) return { kind: 'scan-failed' };
          const documentAtRequest = latestDocumentRef.current;
          const previousRelationSignature = getRelationSignature(documentAtRequest.edges);
          const result = (await commandAccess.execute('locode.database.openResourceDraft', {
            fileId,
            openTab: false,
          })) as DatabaseResourceDraftOpenResult | undefined;

          if (!isCurrentRequest()) {
            return { kind: 'scan-failed' };
          }

          if (!result) {
            if (
              latestDocumentRef.current.docId ||
              latestDocumentRef.current.locodeResource?.serviceId
            ) {
              updateLoadState('error', '共享表结构读取未返回结果，请重试');
              return { kind: 'scan-failed' };
            }
            updateLoadState('ready');
            locodeResourceFileIdsRef.current.delete(fileId);
            setIsLocodeResourceFile(false);
            return { kind: 'not-resource' };
          }

          // Cached commands can resolve synchronously. Paint the loading state before
          // comparing/projecting the full table and column set on the main thread.
          await waitForErCanvasPaint();
          if (!isCurrentRequest()) return { kind: 'scan-failed' };

          locodeResourceFileIdsRef.current.add(result.fileId);
          setIsLocodeResourceFile(true);
          const nextDocument = result.document;
          const preserveDocumentAtCommit =
            resourceHydrationPreserveDocumentRef.current.get(hydrationKey) === true ||
            latestFileDirtyRef.current ||
            Boolean(
              result.scanError &&
              (compareResultRef.current || latestDocumentRef.current.nodes.length > 0),
            );
          const documentAtCommit = latestDocumentRef.current;
          const comparisonDocument = preserveDocumentAtCommit
            ? {
                ...documentAtCommit,
                ...(!documentAtCommit.docId && nextDocument.docId
                  ? { docId: nextDocument.docId }
                  : {}),
                ...(documentAtCommit.localRevision === undefined &&
                nextDocument.localRevision !== undefined
                  ? { localRevision: nextDocument.localRevision }
                  : {}),
                ...(!documentAtCommit.protectionScope && nextDocument.protectionScope
                  ? { protectionScope: nextDocument.protectionScope }
                  : {}),
              }
            : nextDocument;
          let schemaBundle = result.schemaBundle;
          if (preserveDocumentAtCommit && schemaBundle && comparisonDocument.resources?.length) {
            const coveredResourceIds = new Set(
              schemaBundle.byResource
                ? Object.keys(schemaBundle.byResource)
                : [result.resource.serviceId],
            );
            const resourceIds = comparisonDocument.resources.map((ref) => ref.resourceId);
            // The file can still contain the saved single-database membership while the
            // dirty canvas has a newly created table in another database.
            if (resourceIds.some((resourceId) => !coveredResourceIds.has(resourceId))) {
              schemaBundle = (await commandAccess.execute(
                'locode.database.readCachedSchemaBundle',
                {
                  fileId,
                  resourceIds,
                },
              )) as DatabaseSchemaBundle | undefined;
              if (!isCurrentRequest()) return { kind: 'scan-failed' };
              if (latestDocumentRef.current !== documentAtCommit) {
                updateLoadState('ready');
                return { kind: 'scan-failed' };
              }
              if (!schemaBundle) throw new Error('共享表结构读取未返回结果，请重试');
            }
          }
          if (preserveDocumentAtCommit) setDocument(result.fileId, comparisonDocument);
          if (!preserveDocumentAtCommit) {
            setDocument(result.fileId, nextDocument);
            setActiveDatabaseId(result.fileId);
            setFocusedCompareTable(result.fileId, undefined);
            const nextRelationSignature = getRelationSignature(nextDocument.edges);
            if (
              force &&
              nextDocument.edges.length > 0 &&
              nextRelationSignature !== previousRelationSignature
            ) {
              setPendingRelationAutoLayoutSignature(nextRelationSignature);
            }
          }

          if (schemaBundle) {
            const nextCompareResult = compareDatabaseSchemas(
              comparisonDocument,
              schemaBundle.metadata,
              {
                draftSnapshot: schemaBundle.draft,
                physicalDrift: schemaBundle.physicalDrift,
                scannedAt: schemaBundle.scannedAt,
                debugDifferences: true,
                debugSource: `openResourceDraft:${result.schemaBundleSource ?? 'unknown'}`,
              },
            );
            setCompareResult(result.fileId, nextCompareResult);
            updateLoadState('ready');
            return {
              kind: 'hydrated',
              compareResult: nextCompareResult,
            };
          }

          if (result.scanError) {
            updateLoadState('error', result.scanError);
            feedbackAccess?.notifications?.warning?.(
              `物理表读取失败，可稍后重试：${result.scanError}`,
            );
            return { kind: 'scan-failed' };
          }
          updateLoadState('ready');
          return { kind: 'draft-only' };
        } catch (error) {
          if (!isCurrentRequest()) {
            return { kind: 'scan-failed' };
          }
          if (error instanceof Error && error.message.includes('Command not found')) {
            updateLoadState('ready');
            return { kind: 'not-resource' };
          }
          updateLoadState(
            'error',
            error instanceof Error && error.message ? error.message : '数据库资源读取失败',
          );
          feedbackAccess?.notifications?.warning?.(
            error instanceof Error && error.message
              ? `数据库资源读取失败：${error.message}`
              : '数据库资源读取失败',
          );
          return { kind: 'scan-failed' };
        }
      })();

      resourceHydrationRef.current.set(hydrationKey, request);

      try {
        return await request;
      } finally {
        if (resourceHydrationRef.current.get(hydrationKey) === request) {
          resourceHydrationRef.current.delete(hydrationKey);
          resourceHydrationPreserveDocumentRef.current.delete(hydrationKey);
        }
      }
    },
    [
      commandAccess,
      compareResult,
      context.file.isDirty,
      currentDocument?.locodeResource?.serviceId,
      feedbackAccess,
      fileId,
      hasFileId,
      setIsLocodeResourceFile,
      setActiveDatabaseId,
      setCompareResult,
      setDocument,
      setFocusedCompareTable,
    ],
  );

  useEffect(() => {
    if (!hasFileId) {
      return undefined;
    }
    if (!externalResourceContentSeenRef.current) {
      externalResourceContentSeenRef.current = true;
      externalResourceContentRef.current = context.content;
      return undefined;
    }
    if (
      !shouldRefreshLocodeResourceFromExternalContent({
        hasFileId,
        isLocodeResourceFile,
        hasCommandAccess: Boolean(commandAccess),
        content: context.content,
        previousContent: externalResourceContentRef.current,
      })
    ) {
      return undefined;
    }
    externalResourceContentRef.current = context.content;

    let cancelled = false;
    const refreshResourceState = async () => {
      const busyToken = beginCanvasBusy('加载数据库结构...');
      try {
        const hydrated = await hydrateResourceDraft({ force: true });
        if (!cancelled && hydrated.kind === 'hydrated') {
          autoDiffFileIdsRef.current.add(fileId);
        }
      } finally {
        endCanvasBusy(busyToken);
      }
    };

    void refreshResourceState();
    return () => {
      cancelled = true;
    };
  }, [
    commandAccess,
    context.content,
    beginCanvasBusy,
    endCanvasBusy,
    fileId,
    hasFileId,
    hydrateResourceDraft,
    isLocodeResourceFile,
  ]);

  const enqueueResourceDiffScan = useCallback(
    async (options?: {
      resourceId?: string;
      tableName?: string;
      force?: boolean;
      notifyOnFailure?: boolean;
      updateFocus?: boolean;
      syncDocument?: boolean;
      canCommitDocument?: () => boolean;
      preserveView?: boolean;
    }) => {
      if (!hasFileId || !commandAccess) {
        return undefined;
      }

      let scanResult: DatabaseDiffScanResult | undefined;
      try {
        scanResult = (await commandAccess.execute('locode.database.enqueueDiffScan', {
          fileId,
          resourceIds: options?.resourceId
            ? [options.resourceId]
            : latestDocumentRef.current.resources?.map((ref) => ref.resourceId),
          ...(options?.force ? { force: true } : {}),
        })) as DatabaseDiffScanResult | undefined;
      } catch (error) {
        if (options?.notifyOnFailure ?? true) {
          feedbackAccess?.notifications?.warning?.(
            error instanceof Error && error.message
              ? `数据库 Diff 失败：${error.message}`
              : '数据库 Diff 失败',
          );
        }
        return undefined;
      }

      if (!scanResult) {
        return undefined;
      }

      if (scanResult.status !== 'success') {
        if (options?.notifyOnFailure ?? true) {
          feedbackAccess?.notifications?.warning?.(`数据库 Diff 失败：${scanResult.message}`);
        }
        return undefined;
      }

      let schemaBundle: DatabaseSchemaBundle | undefined;
      try {
        schemaBundle = (await commandAccess.execute('locode.database.readCachedSchemaBundle', {
          fileId,
          resourceIds: latestDocumentRef.current.resources?.map((ref) => ref.resourceId),
        })) as DatabaseSchemaBundle | undefined;
      } catch (error) {
        if (options?.notifyOnFailure ?? true) {
          feedbackAccess?.notifications?.warning?.(
            error instanceof Error && error.message
              ? `数据库 Diff 结果读取失败：${error.message}`
              : '数据库 Diff 结果读取失败',
          );
        }
        return undefined;
      }

      if (!schemaBundle) {
        return undefined;
      }

      const canCommitResult = options?.canCommitDocument?.() ?? true;
      const shouldSyncDocument =
        canCommitResult && options?.syncDocument === true && !latestFileDirtyRef.current;
      const refreshedDocument = syncDocumentWithSchemaBundle(
        latestDocumentRef.current,
        schemaBundle,
      );
      const comparisonDocument = shouldSyncDocument
        ? refreshedDocument
        : {
            ...latestDocumentRef.current,
            ...(refreshedDocument.databaseType
              ? { databaseType: refreshedDocument.databaseType }
              : {}),
            ...(refreshedDocument.resources ? { resources: refreshedDocument.resources } : {}),
          };
      const nextResult = compareDatabaseSchemas(comparisonDocument, schemaBundle.metadata, {
        draftSnapshot: schemaBundle.draft,
        physicalDrift: schemaBundle.physicalDrift,
        scannedAt: schemaBundle.scannedAt,
        debugDifferences: true,
        debugSource: options?.force
          ? 'enqueueDiffScan(force=true)->readCachedSchemaBundle'
          : 'enqueueDiffScan(cache-or-scan)->readCachedSchemaBundle',
      });
      if (!canCommitResult) {
        return nextResult;
      }
      if (shouldSyncDocument) {
        setDocument(fileId, comparisonDocument);
      }
      setCompareResult(fileId, nextResult);
      if (options?.updateFocus ?? true) {
        setFocusedCompareTable(fileId, options?.tableName);
      }
      if (!options?.tableName && !options?.preserveView) {
        pendingCompareFitRef.current = true;
      }
      return nextResult;
    },
    [
      commandAccess,
      feedbackAccess,
      fileId,
      hasFileId,
      setCompareResult,
      setDocument,
      setFocusedCompareTable,
    ],
  );

  useEffect(() => {
    // Each activation reads shared drafts again, including files with a cached graph.
    autoDiffFileIdsRef.current.delete(fileId);
  }, [commandAccess, fileId]);

  useEffect(() => {
    if (currentDocument?.docId) {
      locodeResourceFileIdsRef.current.add(fileId);
      setIsLocodeResourceFile(true);
    }
    if (!hasFileId || !currentDocument || autoDiffFileIdsRef.current.has(fileId)) {
      return;
    }

    let cancelled = false;

    const syncCompareResult = async () => {
      if (!isMockDatabaseDocument(currentDocument)) {
        const busyToken = beginCanvasBusy('加载数据库结构...');
        try {
          const hydrated = await hydrateResourceDraft({ force: true });
          if (cancelled) {
            return;
          }
          if (hydrated.kind !== 'not-resource') {
            autoDiffFileIdsRef.current.add(fileId);
            return;
          }
        } finally {
          endCanvasBusy(busyToken);
        }
      }

      autoDiffFileIdsRef.current.add(fileId);
      setIsLocodeResourceFile(false);
      const metadataSnapshot =
        compareResult?.metadataSnapshot ?? createMockRemoteSnapshot(currentDocument);
      setCompareResult(
        fileId,
        compareDatabaseSchemas(currentDocument, metadataSnapshot, {
          ...(compareResult?.draftSnapshot ? { draftSnapshot: compareResult.draftSnapshot } : {}),
          ...(compareResult?.physicalDrift ? { physicalDrift: compareResult.physicalDrift } : {}),
          ...(compareResult?.scannedAt ? { scannedAt: compareResult.scannedAt } : {}),
        }),
      );
      setFocusedCompareTable(fileId, undefined);
    };

    void syncCompareResult();

    return () => {
      cancelled = true;
    };
  }, [
    compareResult?.draftSnapshot,
    compareResult?.metadataSnapshot,
    compareResult?.physicalDrift,
    compareResult?.scannedAt,
    compareResult,
    currentDocument,
    beginCanvasBusy,
    endCanvasBusy,
    fileId,
    hasFileId,
    hydrateResourceDraft,
    setIsLocodeResourceFile,
    setCompareResult,
    setFocusedCompareTable,
  ]);

  const hydrateResourceDraftRef = useRef(hydrateResourceDraft);
  hydrateResourceDraftRef.current = hydrateResourceDraft;
  useEffect(() => {
    if (!hasFileId || !isLocodeResourceFile) return;
    const refresh = () => void hydrateResourceDraftRef.current({ force: true });
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [fileId, hasFileId, isLocodeResourceFile]);

  const runDiff = useCallback(
    async (tableName?: string, options?: { forceRemoteScan?: boolean; resourceId?: string }) => {
      if (!hasFileId) {
        return undefined;
      }

      const busyToken = beginCanvasBusy(
        tableName ? `刷新表「${tableName}」差异...` : '刷新差异...',
      );
      try {
        setFocusedCompareTable(fileId, tableName);
        if (!tableName) {
          pendingCompareFitRef.current = true;
        }

        if (!isMockDatabaseDocument(document)) {
          const hydrated = await hydrateResourceDraft();
          if (hydrated.kind !== 'not-resource') {
            updateCanvasBusy(
              busyToken,
              tableName ? `扫描表「${tableName}」差异...` : '扫描数据库差异...',
            );
            const nextResult = await enqueueResourceDiffScan({
              ...(tableName ? { tableName } : {}),
              ...(options?.forceRemoteScan ? { force: true } : {}),
              ...(options?.resourceId ? { resourceId: options.resourceId } : {}),
            });
            if (nextResult) {
              return nextResult;
            }
            if (hydrated.kind === 'scan-failed') {
              return undefined;
            }
          }
        }

        const nextResult = compareDatabaseSchemas(
          document,
          compareResult?.metadataSnapshot ?? createMockRemoteSnapshot(document),
          {
            ...(compareResult?.draftSnapshot ? { draftSnapshot: compareResult.draftSnapshot } : {}),
            ...(compareResult?.physicalDrift ? { physicalDrift: compareResult.physicalDrift } : {}),
            ...(compareResult?.scannedAt ? { scannedAt: compareResult.scannedAt } : {}),
          },
        );
        setCompareResult(fileId, nextResult);
        return nextResult;
      } finally {
        endCanvasBusy(busyToken);
      }
    },
    [
      beginCanvasBusy,
      compareResult?.draftSnapshot,
      compareResult?.metadataSnapshot,
      compareResult?.physicalDrift,
      compareResult?.scannedAt,
      document,
      endCanvasBusy,
      enqueueResourceDiffScan,
      fileId,
      hasFileId,
      hydrateResourceDraft,
      setCompareResult,
      setFocusedCompareTable,
      updateCanvasBusy,
    ],
  );

  const tableEditStateRef = useRef<TableManagerEditState>({ dirty: false, saving: false });
  const refreshDesignProtectionRef = useRef<(() => void) | undefined>(undefined);
  const [designLocked, setDesignLocked] = useState(false);
  const reportTableEditState = useCallback((state: TableManagerEditState) => {
    tableEditStateRef.current = state;
    refreshDesignProtectionRef.current?.();
  }, []);
  useEffect(() => {
    if (!document.protectionScope || !hasFileId) return;
    const scope = document.protectionScope;
    const registration = registerWorkspaceProtection(scope, () => {
      const state = tableEditStateRef.current;
      const tableReason = state.saving
        ? '表字段正在保存，已跳过'
        : state.dirty
          ? '表编辑器有未保存或保存中的修改，已跳过'
          : undefined;
      const protectedFiles: Record<string, string> = {};
      if (latestFileDirtyRef.current) protectedFiles[fileId] = EDITOR_UNSAVED_TAB_REASON;
      if (tableReason) {
        protectedFiles[fileId] = tableReason;
        const node = latestDocumentRef.current.nodes.find(
          (item) => item.id === selectedNodeIdRef.current,
        );
        if (node?.data.resourceId)
          protectedFiles[`dbtable:${tableIdentityKey(node.data.resourceId, node.data.tableName)}`] =
            tableReason;
      }
      return protectedFiles;
    });
    refreshDesignProtectionRef.current = registration.refresh;
    const onStorage = () => {
      try {
        assertWorkspaceWritable(scope, fileId);
        setDesignLocked(false);
      } catch {
        setDesignLocked(true);
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('locode:workspace-maintenance', onStorage);
    onStorage();
    return () => {
      registration.dispose();
      refreshDesignProtectionRef.current = undefined;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('locode:workspace-maintenance', onStorage);
    };
  }, [document.protectionScope, fileId, hasFileId]);
  const resourceIdentity = `${fileId}:${document.resources?.map((ref) => ref.resourceId).join(',') ?? document.locodeResource?.serviceId ?? ''}`;
  const operationIdentity = `${fileId}:${document.docId ?? ''}`;
  const activeResourceRef = useRef(operationIdentity);
  activeResourceRef.current = operationIdentity;
  const publishRelation = useCallback(
    async (row: RelationPublishRow, identity: string): Promise<MetadataRelationSnapshot> => {
      if (!commandAccess || activeResourceRef.current !== identity || designLocked)
        throw new Error('设计文档已切换或锁定，请重新打开发布关联信息');
      if (row.disabledReason) throw new Error(row.disabledReason);
      const saved = (await commandAccess.execute('locode.database.saveMetadataRelation', {
        fileId,
        resourceId: row.resourceId,
        relationId: row.edge.data?.metadataRelationId,
        parentTableId: row.parentTableId,
        childTableId: row.childTableId,
        relationName: row.relationName,
        relationDetail: row.relationDetail,
        relationComment: row.edge.data?.relationComment,
      })) as { relation?: MetadataRelationSnapshot } | undefined;
      if (activeResourceRef.current !== identity)
        throw Object.assign(new Error('关联已发布，设计文档已切换，请在原文档刷新核对'), {
          committed: true,
        });
      if (!saved?.relation)
        throw Object.assign(new Error('关联已提交，但未取得发布结果，请刷新核对'), {
          committed: true,
        });
      return saved.relation;
    },
    [commandAccess, designLocked, fileId],
  );
  const acceptPublishedRelation = useCallback(
    (edgeId: string, relation: MetadataRelationSnapshot, identity: string) => {
      if (activeResourceRef.current !== identity) return;
      replaceDocument(
        updateDocumentRelation(latestDocumentRef.current, edgeId, {
          metadataRelationId: relation.relationId,
        }),
      );
    },
    [replaceDocument],
  );
  const [tableOperation, setTableOperation] = useState<Omit<
    TableOperationPanelProps,
    'onClose'
  > | null>(null);
  const tableOperationRef = useRef(tableOperation);
  tableOperationRef.current = tableOperation;
  const preparingTableOperationRef = useRef(false);
  const [preparingTableOperation, setPreparingTableOperation] = useState(false);
  useEffect(() => {
    activeResourceRef.current = operationIdentity;
    setTableOperation(null);
    tableEditStateRef.current = { dirty: false, saving: false };
    return () => {
      activeResourceRef.current = '';
    };
  }, [operationIdentity]);

  const openTableOperation = useCallback(
    async (operation: TableOperation, tableName?: string, resourceId?: string) => {
      if (preparingTableOperationRef.current || tableOperation) return;
      const identity = operationIdentity;
      const defaultResourceId =
        latestDocumentRef.current.resources?.length === 1
          ? latestDocumentRef.current.resources[0]!.resourceId
          : latestDocumentRef.current.locodeResource?.serviceId;
      const operationRows = (result: DatabaseCompareResult) =>
        buildTableOperationRows(result, operation).map((row) => {
          const owner = row.resourceId ?? defaultResourceId;
          return {
            ...row,
            ...(owner ? { resourceId: owner, key: tableOperationKey(row.tableName, owner) } : {}),
          };
        });
      const assertReady = () => {
        if (activeResourceRef.current !== identity)
          throw new Error('数据库资源已切换，请在当前资源重新操作。');
        if (tableEditStateRef.current.saving)
          throw new Error('表结构正在保存，请保存完成后再操作。');
        if (tableEditStateRef.current.dirty)
          throw new Error('表结构有未保存修改，请先在下方保存草稿，再进行同步或发布。');
      };
      try {
        assertReady();
        if (!hasFileId || !commandAccess) throw new Error('当前环境不支持数据库操作。');
        preparingTableOperationRef.current = true;
        setPreparingTableOperation(true);
        const read = async () => {
          assertReady();
          if (
            !latestDocumentRef.current.resources?.length &&
            !latestDocumentRef.current.locodeResource
          )
            return [];
          const result = await enqueueResourceDiffScan({
            force: true,
            updateFocus: false,
            preserveView: true,
            syncDocument: true,
            notifyOnFailure: false,
            canCommitDocument: () =>
              activeResourceRef.current === identity &&
              !tableEditStateRef.current.dirty &&
              !tableEditStateRef.current.saving,
          });
          assertReady();
          if (!result) throw new Error('数据库状态读取失败，请稍后刷新重试。');
          return operationRows(result);
        };
        const initialRows = await read();
        const resources =
          (
            (await commandAccess.execute('locode.database.listResources')) as
              | { resources: DatabaseResourceSummary[] }
              | undefined
          )?.resources ?? [];
        let didAssociate = false;
        assertReady();
        setTableOperation({
          operation,
          resourceName: latestDocumentRef.current.name,
          initialRows,
          resources,
          ...(tableName
            ? {
                initialTableKey: tableOperationKey(
                  tableName,
                  resourceId ??
                    latestDocumentRef.current.nodes.find(
                      (node) => node.id === selectedNodeIdRef.current,
                    )?.data.resourceId ??
                    defaultResourceId,
                ),
              }
            : {}),
          viewKeys: visibleGraphRef.current.nodes.map((node) =>
            tableOperationKey(node.data.tableName, node.data.resourceId ?? defaultResourceId),
          ),
          selectedKeys: latestCanvasNodesRef.current
            .filter((node) => node.selected || node.id === selectedNodeIdRef.current)
            .map((node) =>
              tableOperationKey(node.data.tableName, node.data.resourceId ?? defaultResourceId),
            ),
          service: {
            assertReady,
            read,
            readDatabase: async (id) => {
              assertReady();
              const rows = (await commandAccess.execute('locode.database.listPhysicalTables', {
                fileId,
                resourceId: id,
              })) as Array<{ tableName: string; label?: string }>;
              assertReady();
              return rows.map((table) => ({
                key: tableOperationKey(table.tableName, id),
                resourceId: id,
                tableName: table.tableName,
                label: table.label ?? '',
                associate: true,
                pendingDraft: false,
                status: '数据库物理表',
                eligible: true,
                reason: '',
              }));
            },
            preview: async (row) => {
              assertReady();
              if (operation === 'publish' && !row.tableId)
                throw new Error('没有可发布的表结构草稿。');
              return normalizeTablePublishPreview(
                await commandAccess.execute(
                  operation === 'revert'
                    ? 'locode.database.previewRevert'
                    : 'locode.database.previewPublishTableSql',
                  {
                    fileId,
                    resourceId: row.resourceId,
                    draftTableId: row.tableId,
                    metadataTableId: row.metadataTableId,
                    tableId: row.tableId,
                    tableName: row.tableName,
                  },
                ),
              );
            },
            write: async (row, preview) => {
              assertReady();
              const position = findPhysicalProjectionPosition(
                latestCanvasNodesRef.current,
                row.tableName,
                row.resourceId,
              );
              const written = await commandAccess.execute(
                operation === 'publish'
                  ? 'locode.database.publishTable'
                  : operation === 'revert'
                    ? 'locode.database.revertTable'
                    : 'locode.database.syncSingleTableMetadata',
                {
                  fileId,
                  resourceId: row.resourceId,
                  draftTableId: row.tableId,
                  metadataTableId: row.metadataTableId,
                  fingerprint: preview?.fingerprint,
                  tableName: row.tableName,
                  ...(row.associate ? { ensureDraft: true } : {}),
                  ...(operation === 'publish'
                    ? { tableId: row.tableId }
                    : position
                      ? { position }
                      : {}),
                },
              );
              if (row.associate) {
                try {
                  assertReady();
                  const resource = resources.find((item) => item.serviceId === row.resourceId);
                  if (!resource || !written)
                    throw new Error('反向工程已执行，设计关联结果读取失败，请刷新后核对');
                  const next = addDesignMembers(
                    latestDocumentRef.current,
                    resource,
                    [row.tableName],
                    written as DatabaseSchemaBundle,
                    selectedGroupId,
                  );
                  latestDocumentRef.current = next;
                  didAssociate = true;
                  replaceDocument(next, { markDirty: true });
                } catch (cause) {
                  throw Object.assign(
                    new Error(cause instanceof Error ? cause.message : String(cause)),
                    {
                      code: 'DATABASE_IMPORT_INCOMPLETE',
                    },
                  );
                }
              }
              return (await commandAccess.execute('locode.database.readCachedSchemaBundle', {
                fileId,
                resourceIds: latestDocumentRef.current.resources?.map((ref) => ref.resourceId),
              })) as DatabaseSchemaBundle | undefined;
            },
            accept: (bundle) => {
              assertReady();
              // Read the latest document after each response, preserving layout and other table updates.
              const next = syncDocumentWithSchemaBundle(latestDocumentRef.current, bundle);
              latestDocumentRef.current = next;
              replaceDocument(next, { markDirty: didAssociate });
              const result = compareDatabaseSchemas(next, bundle.metadata, {
                draftSnapshot: bundle.draft,
                physicalDrift: bundle.physicalDrift,
                scannedAt: bundle.scannedAt,
              });
              setCompareResult(fileId, result);
              return operationRows(result);
            },
          },
        });
      } catch (error) {
        feedbackAccess?.notifications?.warning?.(
          error instanceof Error ? error.message : String(error),
        );
      } finally {
        preparingTableOperationRef.current = false;
        setPreparingTableOperation(false);
      }
    },
    [
      commandAccess,
      enqueueResourceDiffScan,
      feedbackAccess,
      fileId,
      hasFileId,
      replaceDocument,
      operationIdentity,
      selectedGroupId,
      setCompareResult,
      tableOperation,
    ],
  );

  const executePull = useCallback(
    async (tableName?: string, resourceId?: string) => {
      if (!hasFileId) {
        return;
      }
      if (isLocodeResourceFile) {
        await openTableOperation('sync', tableName, resourceId);
        return;
      }
      const baseResult = await runDiff(tableName);
      if (!baseResult) {
        return;
      }
      const scopedResult = scopeCompareResult(baseResult, tableName);
      const nextDocument = applyPullToDocument(document, scopedResult);
      replaceDocument(nextDocument);
      const refreshedResult = compareDatabaseSchemas(nextDocument, baseResult.metadataSnapshot, {
        draftSnapshot: baseResult.draftSnapshot,
        physicalDrift: baseResult.physicalDrift,
        scannedAt: baseResult.scannedAt,
      });
      setCompareResult(fileId, refreshedResult);
      setFocusedCompareTable(fileId, undefined);
      feedbackAccess?.notifications?.success?.(
        tableName ? `已同步表「${tableName}」` : '已从已发布元数据同步 ER 结构',
      );
    },
    [
      openTableOperation,
      document,
      feedbackAccess,
      fileId,
      hasFileId,
      isLocodeResourceFile,
      replaceDocument,
      runDiff,
      setCompareResult,
      setFocusedCompareTable,
    ],
  );

  const executePush = useCallback(
    async (tableName?: string, resourceId?: string) => {
      if (!hasFileId) {
        return;
      }
      if (isLocodeResourceFile) {
        await openTableOperation('publish', tableName, resourceId);
        return;
      }
      setPublishingTableName(tableName ?? null);
      try {
        const baseResult = await runDiff(tableName);
        if (!baseResult) {
          return;
        }
        const scopedResult = scopeCompareResult(baseResult, tableName);
        const nextRemoteSnapshot = applyPushToRemoteSnapshot(
          document,
          baseResult.metadataSnapshot,
          scopedResult,
        );
        const refreshedResult = compareDatabaseSchemas(document, nextRemoteSnapshot, {
          draftSnapshot: baseResult.draftSnapshot,
          physicalDrift: baseResult.physicalDrift,
          scannedAt: baseResult.scannedAt,
        });
        setCompareResult(fileId, refreshedResult);
        setFocusedCompareTable(fileId, undefined);
        feedbackAccess?.notifications?.success?.(
          tableName ? `已发布表「${tableName}」` : '已将 ER 变更发布到真实库',
        );
      } finally {
        setPublishingTableName(null);
      }
    },
    [
      document,
      feedbackAccess,
      fileId,
      hasFileId,
      isLocodeResourceFile,
      openTableOperation,
      runDiff,
      setCompareResult,
      setFocusedCompareTable,
    ],
  );

  const executeMetadataSync = useCallback(
    (tableName: string, resourceId?: string) => openTableOperation('sync', tableName, resourceId),
    [openTableOperation],
  );

  const runDiffRef = useRef(runDiff);
  const executePullRef = useRef(executePull);
  const executePushRef = useRef(executePush);

  useEffect(() => {
    runDiffRef.current = runDiff;
    executePullRef.current = executePull;
    executePushRef.current = executePush;
  }, [executePull, executePush, runDiff]);

  const focusTableNodeInVisibleArea = useCallback(
    async (
      nodeId: string,
      options: { select?: boolean; requestId?: number } = {},
    ): Promise<'focused' | 'not-found' | 'superseded'> => {
      const requestId = options.requestId ?? tableFocusRequestIdRef.current + 1;
      if (options.requestId === undefined) {
        tableFocusRequestIdRef.current = requestId;
      } else if (tableFocusRequestIdRef.current !== requestId) {
        return 'superseded';
      }

      if (options.select) {
        if (selectedNodeIdRef.current !== nodeId && dataLeaveGuard.current) {
          if (!(await dataLeaveGuard.current()) || tableFocusRequestIdRef.current !== requestId)
            return 'superseded';
        }
        selectedNodeIdRef.current = nodeId;
        setSelectedNodeId(nodeId);
      }
      if (tableDrawerHeightRef.current === undefined) {
        const initialHeight = resolveEditorDrawerHeight();
        tableDrawerHeightRef.current = initialHeight;
        setTableDrawerHeight(initialHeight);
      }

      for (let frame = 0; frame < 16; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (tableFocusRequestIdRef.current !== requestId) {
          return 'superseded';
        }
        if (selectedNodeIdRef.current !== nodeId) {
          continue;
        }

        const instance = reactFlowInstance.current;
        const runtimeNode = instance?.getNode(nodeId);
        if (!instance || !runtimeNode) {
          continue;
        }
        const measuredWidth = runtimeNode.measured?.width ?? runtimeNode.width;
        const measuredHeight = runtimeNode.measured?.height ?? runtimeNode.height;
        if (
          typeof measuredWidth !== 'number' ||
          !Number.isFinite(measuredWidth) ||
          measuredWidth <= 0 ||
          typeof measuredHeight !== 'number' ||
          !Number.isFinite(measuredHeight) ||
          measuredHeight <= 0
        ) {
          continue;
        }
        const bounds = instance.getNodesBounds([runtimeNode]);
        const wrapperRect = reactFlowWrapper.current?.getBoundingClientRect();
        const focusViewportSize = {
          width: wrapperRect?.width || viewportSize.width,
          height: wrapperRect?.height || viewportSize.height,
        };
        if (focusViewportSize.width <= 0 || focusViewportSize.height <= 0) {
          continue;
        }
        const nextViewport = buildErTableFocusViewport({
          bounds,
          viewportSize: focusViewportSize,
          drawerHeight: tableDrawerHeightRef.current ?? 0,
        });
        if (!nextViewport) {
          return 'focused';
        }

        void Promise.resolve(
          instance.setViewport(nextViewport, { duration: ER_TABLE_FOCUS_CONFIG.duration }),
        ).catch(() => undefined);
        setViewportImmediately(nextViewport);
        return 'focused';
      }
      return tableFocusRequestIdRef.current === requestId ? 'not-found' : 'superseded';
    },
    [setViewportImmediately, viewportSize.height, viewportSize.width],
  );

  const handleHoverColumn = useCallback((nodeId: string, columnName: string | null) => {
    if (isCanvasInteractingRef.current) {
      return;
    }
    setHoveredColumn((current) => {
      if (!columnName) {
        return current === null ? current : null;
      }
      if (current?.nodeId === nodeId && current.columnName === columnName) {
        return current;
      }
      return { nodeId, columnName };
    });
  }, []);

  const handleEditTable = useCallback(
    (nodeId: string) => {
      void focusTableNodeInVisibleArea(nodeId, { select: true });
    },
    [focusTableNodeInVisibleArea],
  );

  const handleDiffTable = useCallback((tableName: string, resourceId?: string) => {
    void runDiffRef.current(tableName, {
      forceRemoteScan: true,
      ...(resourceId ? { resourceId } : {}),
    });
  }, []);

  const handlePullTable = useCallback((tableName: string, resourceId?: string) => {
    void executePullRef.current(tableName, resourceId);
  }, []);

  const handlePushTable = useCallback((tableName: string, resourceId?: string) => {
    void executePushRef.current(tableName, resourceId);
  }, []);

  const handleSyncMetadataTable = useCallback(
    (tableName: string, resourceId?: string) => {
      void executeMetadataSync(tableName, resourceId);
    },
    [executeMetadataSync],
  );

  const interactiveNodes = useMemo<InteractiveTableNode[]>(
    () =>
      buildInteractiveTableNodes(
        visibleGraph.nodes.map((node) => ({
          ...node,
          selected: node.id === selectedNodeId,
          data: {
            ...node.data,
            ...(node.data.isReadonly ? { isReadonly: true } : {}),
            ...(isCanvasInteracting ? { isInteractionLocked: true } : {}),
          },
        })),
        {
          hoveredColumn: isCanvasInteracting ? null : hoveredColumn,
          onHoverColumn: handleHoverColumn,
          onEditTable: handleEditTable,
          onDiffTable: handleDiffTable,
          onPullTable: handlePullTable,
          onPushTable: handlePushTable,
          ...(isLocodeResourceFile ? { onSyncMetadata: handleSyncMetadataTable } : {}),
          publishingTableName,
          relationHighlightedNodeIds: relationNodeHighlightState.highlightedNodeIds,
          relationHighlightedColumnNamesByNodeId:
            relationNodeHighlightState.columnHighlightsByNodeId,
        },
      ),
    [
      handleDiffTable,
      handleEditTable,
      handleHoverColumn,
      handlePullTable,
      handlePushTable,
      handleSyncMetadataTable,
      hoveredColumn,
      isCanvasInteracting,
      isLocodeResourceFile,
      publishingTableName,
      relationNodeHighlightState,
      selectedNodeId,
      visibleGraph.nodes,
    ],
  );
  const interactiveEdges = useMemo<InteractiveRelationEdge[]>(
    () =>
      buildInteractiveRelationEdges(visibleGraph.edges, {
        emphasizedEdgeIds,
        hasHoverFocus,
        nodes: visibleGraph.nodes,
      }),
    [emphasizedEdgeIds, hasHoverFocus, visibleGraph.edges, visibleGraph.nodes],
  );
  const [canvasNodes, setCanvasNodes] = useState<InteractiveTableNode[]>(interactiveNodes);
  const latestCanvasNodesRef = useRef<InteractiveTableNode[]>(canvasNodes);
  const selectedVisibleNodes = useMemo(
    () =>
      selectedNodeId && visibleNodeIds.has(selectedNodeId)
        ? canvasNodes.filter((node) => node.id === selectedNodeId)
        : [],
    [canvasNodes, selectedNodeId, visibleNodeIds],
  );

  useEffect(() => {
    setCanvasNodes((previousNodes) => {
      const nextNodes = mergeRuntimeNodes(interactiveNodes, previousNodes, {
        preserveRemoteProjectionPosition: !isTableSearchActive,
      });
      latestCanvasNodesRef.current = nextNodes;
      return nextNodes;
    });
  }, [interactiveNodes, isTableSearchActive]);

  const getCurrentDesignDocument = useCallback(() => {
    const current =
      useDatabaseErStore.getState().documentsByFileId[fileId] ??
      normalizeDatabaseDocument(context.content, fallbackName);
    return isTableSearchActive
      ? current
      : applyCanvasNodePositionsToDocument(current, latestCanvasNodesRef.current);
  }, [context.content, fallbackName, fileId, isTableSearchActive]);

  useEffect(() => {
    if (!hasFileId || !context.document) return;
    let active = true;
    const assertReplaceable = () => {
      if (!active) throw new Error('数据库设计文件已切换，请重新打开版本管理');
      if (context.surface.readOnly || designLocked)
        throw new Error('当前数据库设计文件只读，不能替换正文');
      if (tableEditStateRef.current.dirty || tableEditStateRef.current.saving)
        throw new Error('请先在表编辑器中保存或撤销字段及数据修改，再替换设计文件');
      if (tableDesignPersistPromiseRef.current)
        throw new Error('数据库设计文件正在保存，请完成后再替换正文');
      const scope = getCurrentDesignDocument().protectionScope;
      if (scope) assertWorkspaceWritable(scope, fileId);
    };
    const applyWorkingContent = (content: object | string, recordHistory: boolean) => {
      assertReplaceable();
      const isDesignContent =
        content &&
        typeof content === 'object' &&
        'type' in content &&
        content.type === 'database-er-module-table-design' &&
        'format' in content &&
        content.format === 'unified' &&
        'version' in content &&
        content.version === 2;
      const isLocalHistory =
        !recordHistory &&
        content &&
        typeof content === 'object' &&
        'nodes' in content &&
        Array.isArray(content.nodes) &&
        'edges' in content &&
        Array.isArray(content.edges);
      if (!isDesignContent && !isLocalHistory) {
        throw new Error('数据库设计正文格式无效');
      }
      const current = getCurrentDesignDocument();
      const normalized = normalizeDatabaseDocument(content, fallbackName);
      const next = {
        ...normalized,
        ...(current.docId ? { docId: current.docId } : {}),
        ...(current.localRevision !== undefined ? { localRevision: current.localRevision } : {}),
        ...(current.protectionScope ? { protectionScope: current.protectionScope } : {}),
        ...(current.locodeResource ? { locodeResource: current.locodeResource } : {}),
      };
      // Canvas positions belong to the body being replaced. A synchronous read
      // after import must not project those old positions onto the new body.
      latestCanvasNodesRef.current = [];
      replaceDocument(next, { markDirty: true, recordHistory, previousDocument: current });
    };
    const unregisterWorking = context.document.registerWorkingDocumentHandlers?.({
      get: () => {
        if (!active) throw new Error('数据库设计文件已切换，请重新打开版本管理');
        return workingDesignContent(getCurrentDesignDocument());
      },
      replace: (content) => applyWorkingContent(content, true),
    });
    const traverseHistory = (direction: 'undo' | 'redo') => {
      assertReplaceable();
      const current = JSON.stringify(workingDesignContent(getCurrentDesignDocument()));
      const history = getWorkingHistory(current);
      history.replaceCurrent(current);
      const next = history[direction]();
      if (next !== undefined) applyWorkingContent(JSON.parse(next) as object, false);
      reportWorkingHistory(history);
    };
    const unregisterUndo = context.document.onUndoRequest?.(() => traverseHistory('undo'));
    const unregisterRedo = context.document.onRedoRequest?.(() => traverseHistory('redo'));
    return () => {
      active = false;
      unregisterWorking?.();
      unregisterUndo?.();
      unregisterRedo?.();
    };
  }, [
    context.document,
    context.surface.readOnly,
    designLocked,
    fallbackName,
    fileId,
    getCurrentDesignDocument,
    getWorkingHistory,
    hasFileId,
    replaceDocument,
    reportWorkingHistory,
  ]);

  useEffect(() => {
    if (!hasFileId || !isLocodeResourceFile || !commandAccess || !context.document?.onSaveRequest) {
      return undefined;
    }
    return context.document.onSaveRequest(() => {
      if (tableEditStateRef.current.dirty || tableEditStateRef.current.saving)
        throw new Error('请先在表编辑器中保存或撤销字段及数据修改，再保存设计文件');
      if (tableDesignPersistPromiseRef.current) {
        return tableDesignPersistPromiseRef.current;
      }

      const sourceDocument = latestDocumentRef.current;
      const lifecycleAtSave = rendererLifecycleRef.current;
      const documentForPersist = getCurrentDesignDocument();
      const positions = isTableSearchActive
        ? []
        : collectProjectionPositionPersistItems(latestCanvasNodesRef.current);

      const persistPromise = Promise.resolve(
        commandAccess.execute('locode.database.persistTableDesign', {
          fileId,
          document: documentForPersist,
          ...(positions.length > 0 ? { positions } : {}),
        }),
      )
        .then((value) => {
          const result = value as
            | { localRevision?: number; content?: Record<string, unknown> }
            | undefined;
          const savedDocument = {
            ...documentForPersist,
            ...(result?.localRevision !== undefined ? { localRevision: result.localRevision } : {}),
            ...(result?.content ? { tableDesignSource: result.content } : {}),
          };
          if (rendererLifecycleRef.current !== lifecycleAtSave) return;
          const changedDuringSave = latestDocumentRef.current !== sourceDocument;
          const nextDocument = changedDuringSave
            ? {
                ...latestDocumentRef.current,
                ...(result?.localRevision !== undefined
                  ? { localRevision: result.localRevision }
                  : {}),
                ...(result?.content ? { tableDesignSource: result.content } : {}),
              }
            : savedDocument;
          setDocument(fileId, nextDocument);
          latestDocumentRef.current = nextDocument;
          const content = JSON.stringify(workingDesignContent(nextDocument));
          lastHostEchoRef.current = { fileId, content };
          const history = getWorkingHistory(content);
          history.replaceCurrent(content);
          reportWorkingHistory(history);
          // The host already acknowledged the canonical VFS payload; do not replace it with renderer state.
          latestFileDirtyRef.current = changedDuringSave;
          context.document?.markDirty(changedDuringSave);
        })
        .catch((error) => {
          feedbackAccess?.notifications?.warning?.(
            error instanceof Error && error.message
              ? `布局保存失败：${error.message}`
              : '布局保存失败',
          );
          throw error;
        })
        .finally(() => {
          if (tableDesignPersistPromiseRef.current === persistPromise)
            tableDesignPersistPromiseRef.current = null;
        });
      tableDesignPersistPromiseRef.current = persistPromise;
      return persistPromise;
    });
  }, [
    commandAccess,
    context.document,
    feedbackAccess,
    fileId,
    getCurrentDesignDocument,
    getWorkingHistory,
    hasFileId,
    isLocodeResourceFile,
    isTableSearchActive,
    reportWorkingHistory,
    setDocument,
  ]);

  const fitTemporarySearchLayout = useCallback(
    (
      layoutResult: ReturnType<typeof buildErAutoLayout>,
      nodes: typeof filteredVisibleGraph.nodes,
      duration = 180,
    ) => {
      requestAnimationFrame(() => {
        if (preparingTableOperationRef.current || tableOperationRef.current) return;
        const nextViewport = buildErAutoLayoutViewport({
          bounds: layoutResult.bounds,
          viewportSize,
          safeMargins: layoutResult.safeMargins,
          maxZoom: FIT_VIEW_MAX_ZOOM,
        });

        if (nextViewport) {
          void reactFlowInstance.current?.setViewport(nextViewport, { duration });
          setViewportImmediately(nextViewport);
          return;
        }

        void reactFlowInstance.current?.fitView({
          nodes: nodes.map((node) => ({ id: node.id })),
          padding: 0.2,
          duration,
          maxZoom: FIT_VIEW_MAX_ZOOM,
        });
      });
    },
    [setViewportImmediately, viewportSize],
  );

  const applyTemporarySearchLayout = useCallback(
    (options: { duration?: number; hasBottomDrawer?: boolean } = {}) => {
      if (!isTableSearchActive || filteredVisibleGraph.nodes.length === 0) {
        setTemporarySearchPositions(new Map());
        return;
      }

      const layoutResult = buildErAutoLayout(filteredVisibleGraph.nodes, {
        edges: filteredVisibleGraph.edges,
        measurements: toErAutoLayoutMeasurements(latestCanvasNodesRef.current),
        viewportSize,
        hasBottomDrawer: Boolean(options.hasBottomDrawer),
      });
      setTemporarySearchPositions(new Map(layoutResult.positions));
      fitTemporarySearchLayout(layoutResult, filteredVisibleGraph.nodes, options.duration);
    },
    [filteredVisibleGraph.nodes, fitTemporarySearchLayout, isTableSearchActive, viewportSize],
  );

  useEffect(() => {
    const wasTableSearchActive = wasTableSearchActiveRef.current;
    if (isTableSearchActive && !wasTableSearchActive) {
      tableSearchViewportSnapshotRef.current = viewportRef.current;
    }

    if (!isTableSearchActive && wasTableSearchActive) {
      setTemporarySearchPositions(new Map());
      const snapshot =
        tableSearchViewportSnapshotRef.current ??
        (document.viewport ? capInitialViewportZoom(document.viewport) : null);
      tableSearchViewportSnapshotRef.current = null;
      if (snapshot) {
        void reactFlowInstance.current?.setViewport(snapshot, { duration: 0 });
        setViewportImmediately(snapshot);
      }
    }

    wasTableSearchActiveRef.current = isTableSearchActive;
  }, [document.viewport, isTableSearchActive, setViewportImmediately]);

  const appliedSearchLayoutKeyRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!isTableSearchActive) {
      appliedSearchLayoutKeyRef.current = undefined;
      return;
    }
    const key = `${normalizedTableSearchText}:${selectedGroupId}:${tableSearchLayoutKey}:${viewportSize.width}:${viewportSize.height}`;
    if (appliedSearchLayoutKeyRef.current === key) return;
    appliedSearchLayoutKeyRef.current = key;
    if (preparingTableOperation || tableOperation) return;
    applyTemporarySearchLayout({ duration: 180 });
  }, [
    applyTemporarySearchLayout,
    isTableSearchActive,
    normalizedTableSearchText,
    selectedGroupId,
    tableSearchLayoutKey,
    viewportSize,
    preparingTableOperation,
    tableOperation,
  ]);

  useEffect(() => {
    const instance = reactFlowInstance.current;
    if (!instance || !document.viewport || isTableSearchActive) {
      return;
    }

    const nextViewport = capInitialViewportZoom(document.viewport);
    const current = viewportRef.current;
    if (
      current.x === nextViewport.x &&
      current.y === nextViewport.y &&
      current.zoom === nextViewport.zoom
    ) {
      return;
    }

    void instance.setViewport(nextViewport, { duration: 0 });
    setViewportImmediately(nextViewport);
  }, [document.viewport, fileId, isTableSearchActive, setViewportImmediately]);

  useEffect(() => {
    const element = reactFlowWrapper.current;
    if (!element) {
      return;
    }

    const updateSize = () => {
      setViewportSize({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!showZoomMenu) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.canvas-zoom-hud')) {
        setShowZoomMenu(false);
      }
    };

    globalThis.document.addEventListener('mousedown', handleClickOutside);
    return () => {
      globalThis.document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showZoomMenu]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.code === 'Escape') {
        updateSelectedNodeId(null);
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) {
          setIsSpacePressed(true);
        }
        return;
      }

      if (event.code === 'KeyV') {
        setActiveTool('select');
        return;
      }

      if (event.code === 'KeyH') {
        setActiveTool('pan');
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        if (!isEditableTarget(event.target)) {
          event.preventDefault();
        }
        setIsSpacePressed(false);
      }
    };

    const handleBlur = () => {
      setIsSpacePressed(false);
      setIsViewportPanning(false);
      isCanvasInteractingRef.current = isNodeDraggingRef.current;
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', handleBlur, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', handleBlur, true);
    };
  }, [updateSelectedNodeId]);

  const commitCanvasNodePositions = useCallback(
    (nextCanvasNodes: InteractiveTableNode[], options?: { markDirty?: boolean }) => {
      if (!hasFileId || isTableSearchActive) {
        return;
      }

      const nextDocument = applyCanvasNodePositionsToDocument(document, nextCanvasNodes);
      if (nextDocument !== document) {
        setDocument(fileId, nextDocument);
        if (options?.markDirty ?? true) {
          if (!isLocodeResourceFile) {
            context.document?.replaceDocument?.(
              nextDocument.docId || nextDocument.tableDesignSource
                ? serializeDesignDocument(nextDocument)
                : (nextDocument as unknown as Record<string, unknown>),
            );
          }
          latestFileDirtyRef.current = true;
          context.document?.markDirty(true);
        }
      }
      let hasPersistablePositionChange = nextDocument !== document;
      if (compareResult) {
        const nextCompareResult = syncCompareResultProjectionPositions(
          compareResult,
          nextCanvasNodes,
        );
        if (nextCompareResult !== compareResult) {
          setCompareResult(fileId, nextCompareResult);
          hasPersistablePositionChange = true;
        }
      }
      if (
        isLocodeResourceFile &&
        !document.docId &&
        commandAccess &&
        hasPersistablePositionChange
      ) {
        const positions = collectProjectionPositionPersistItems(nextCanvasNodes);
        if (positions.length > 0) {
          void Promise.resolve(
            commandAccess.execute('locode.database.persistProjectionPositions', {
              fileId,
              positions,
            }),
          ).catch(() => undefined);
        }
      }
    },
    [
      commandAccess,
      compareResult,
      context.document,
      document,
      fileId,
      hasFileId,
      isLocodeResourceFile,
      isTableSearchActive,
      setCompareResult,
      setDocument,
    ],
  );

  const onNodesChange: OnNodesChange<InteractiveTableNode> = useCallback(
    (changes) => {
      const nonSelectionChanges = getNonSelectionChanges(changes);
      if (nonSelectionChanges.length === 0) {
        return;
      }

      if (isTableSearchActive && !areTemporarySearchNodeChanges(nonSelectionChanges)) {
        return;
      }

      const nextCanvasNodes = applyNodeChanges(
        nonSelectionChanges,
        latestCanvasNodesRef.current,
      ) as InteractiveTableNode[];
      latestCanvasNodesRef.current = nextCanvasNodes;
      setCanvasNodes(nextCanvasNodes);

      if (isTableSearchActive) {
        setTemporarySearchPositions((current) => {
          const nextPositions = new Map(current);
          const visibleIds = new Set(visibleGraph.nodes.map((node) => node.id));
          nextCanvasNodes.forEach((node) => {
            if (visibleIds.has(node.id)) {
              nextPositions.set(node.id, { ...node.position });
            }
          });
          return nextPositions;
        });
        return;
      }

      if (!hasPersistentCanvasNodeChanges(nonSelectionChanges)) {
        return;
      }
      if (isNodeDraggingRef.current) {
        hasPendingNodePositionCommitRef.current = true;
        return;
      }

      commitCanvasNodePositions(nextCanvasNodes);
    },
    [commitCanvasNodePositions, isTableSearchActive, visibleGraph.nodes],
  );

  const onNodeDragStart: OnNodeDrag<InteractiveTableNode> = useCallback(() => {
    cancelPendingTableFocus();
    isNodeDraggingRef.current = true;
    isCanvasInteractingRef.current = true;
    hasPendingNodePositionCommitRef.current = false;
    setHoveredColumn(null);
    setHoveredEdgeId(null);
    setIsNodeDragging(true);
  }, [cancelPendingTableFocus]);

  const onNodeDragStop: OnNodeDrag<InteractiveTableNode> = useCallback(() => {
    const nextCanvasNodes = latestCanvasNodesRef.current;
    isNodeDraggingRef.current = false;
    isCanvasInteractingRef.current = false;
    setIsNodeDragging(false);

    if (isTableSearchActive) {
      hasPendingNodePositionCommitRef.current = false;
      setTemporarySearchPositions((current) => {
        const nextPositions = new Map(current);
        const visibleIds = new Set(visibleGraph.nodes.map((node) => node.id));
        nextCanvasNodes.forEach((node) => {
          if (visibleIds.has(node.id)) {
            nextPositions.set(node.id, { ...node.position });
          }
        });
        return nextPositions;
      });
      return;
    }

    if (hasPendingNodePositionCommitRef.current) {
      hasPendingNodePositionCommitRef.current = false;
      commitCanvasNodePositions(nextCanvasNodes);
    }
  }, [commitCanvasNodePositions, isTableSearchActive, visibleGraph.nodes]);

  const onEdgesChange: OnEdgesChange<InteractiveRelationEdge> = useCallback(
    (changes) => {
      const nonSelectionChanges = getNonSelectionChanges(changes);
      if (nonSelectionChanges.length === 0) {
        return;
      }
      if (isTableSearchActive) {
        return;
      }
      const nextVisibleEdges = applyEdgeChanges(
        nonSelectionChanges,
        editableVisibleGraph.edges,
      ) as InteractiveRelationEdge[];
      const nextVisibleEdgeMap = new Map(
        nextVisibleEdges.map((edge: InteractiveRelationEdge) => [edge.id, edge]),
      );
      const nextDocument = {
        ...document,
        edges: document.edges
          .filter(
            (edge: PersistedRelationEdge) =>
              nextVisibleEdgeMap.has(edge.id) ||
              !editableVisibleGraph.edges.some(
                (item: PersistedRelationEdge) => item.id === edge.id,
              ),
          )
          .map((edge: PersistedRelationEdge) => {
            const nextEdge = nextVisibleEdgeMap.get(edge.id);
            return nextEdge
              ? {
                  ...edge,
                  source: nextEdge.source,
                  target: nextEdge.target,
                  ...(nextEdge.sourceHandle ? { sourceHandle: nextEdge.sourceHandle } : {}),
                  ...(nextEdge.targetHandle ? { targetHandle: nextEdge.targetHandle } : {}),
                }
              : edge;
          }),
      };

      setDocument(fileId, nextDocument);
      if (hasPersistentEdgeChanges(nonSelectionChanges)) {
        context.document?.replaceDocument?.(
          nextDocument.docId || nextDocument.tableDesignSource
            ? serializeDesignDocument(nextDocument)
            : (nextDocument as unknown as Record<string, unknown>),
        );
        latestFileDirtyRef.current = true;
        context.document?.markDirty(true);
      }
    },
    [
      context.document,
      document,
      editableVisibleGraph.edges,
      fileId,
      isTableSearchActive,
      replaceDocument,
      setDocument,
    ],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (isTableSearchActive || designLocked) return;
      const source = document.nodes.find((node) => node.id === connection.source);
      const target = document.nodes.find((node) => node.id === connection.target);
      if (source?.data.resourceId !== target?.data.resourceId) {
        feedbackAccess?.notifications?.warning?.('跨库连线只能作为显示信息，不能新增物理关系');
        return;
      }
      setPendingConnection(connection);
    },
    [isTableSearchActive, designLocked, document.nodes, feedbackAccess],
  );

  const confirmConnection = (relationType: '1:1' | '1:N' | 'N:1' | 'N:N') => {
    if (!pendingConnection || isTableSearchActive) {
      setPendingConnection(null);
      return;
    }
    replaceDocument({
      ...document,
      edges: addEdge(
        {
          ...pendingConnection,
          id: `relation_${Date.now()}`,
          type: 'relation',
          data: { relationType },
        },
        document.edges,
      ) as PersistedRelationEdge[],
    });
    setPendingConnection(null);
  };

  const handleZoomIn = useCallback(() => {
    cancelPendingTableFocus();
    reactFlowInstance.current?.zoomIn();
  }, [cancelPendingTableFocus]);

  const handleZoomOut = useCallback(() => {
    cancelPendingTableFocus();
    reactFlowInstance.current?.zoomOut();
  }, [cancelPendingTableFocus]);

  const handleZoomTo = useCallback(
    (nextScale: number) => {
      cancelPendingTableFocus();
      reactFlowInstance.current?.zoomTo(nextScale);
      setShowZoomMenu(false);
    },
    [cancelPendingTableFocus],
  );

  const handleFitCurrentView = useCallback(() => {
    cancelPendingTableFocus();
    if (visibleGraph.nodes.length === 0) {
      setShowZoomMenu(false);
      return;
    }
    void reactFlowInstance.current?.fitView({
      nodes: visibleGraph.nodes.map((node) => ({ id: node.id })),
      padding: 0.2,
      duration: 200,
      maxZoom: FIT_VIEW_MAX_ZOOM,
    });
    setShowZoomMenu(false);
  }, [cancelPendingTableFocus, visibleGraph.nodes]);

  const handleCenterCurrentView = useCallback(() => {
    handleFitCurrentView();
  }, [handleFitCurrentView]);

  const handleFocusSelection = useCallback(() => {
    const selectedNode = selectedVisibleNodes.at(0);
    if (!selectedNode) {
      return;
    }
    void focusTableNodeInVisibleArea(selectedNode.id);
  }, [focusTableNodeInVisibleArea, selectedVisibleNodes]);

  const revealDatabaseTarget = useCallback(
    async (
      target:
        | { kind: 'database-table'; tableName: string; tableId?: string; resourceId?: string }
        | {
            kind: 'database-relation';
            sourceTable: string;
            targetTable: string;
            resourceId?: string;
          },
    ): Promise<'revealed' | 'not-found'> => {
      const focusRequestId = tableFocusRequestIdRef.current + 1;
      tableFocusRequestIdRef.current = focusRequestId;
      setTableSearchText('');
      if (target.resourceId) setDatabaseFilter(target.resourceId);
      if (hasFileId) {
        setSelectedGroup(fileId, ALL_DATABASE_GROUP_ID);
      }
      const shouldHydrateReveal = shouldHydrateDatabaseReveal({
        isLocodeResourceFile,
        hasDocumentResourceRef: Boolean(
          currentDocument?.docId || currentDocument?.locodeResource?.serviceId,
        ),
        isAiContextContent: isDatabaseAiContextContent(context.content),
      });
      if (shouldHydrateReveal) {
        const hydrated = await hydrateResourceDraft({
          force: true,
          preserveDocument: context.file.isDirty === true,
        });
        if (tableFocusRequestIdRef.current !== focusRequestId) {
          return 'revealed';
        }
        if (
          target.kind === 'database-table' &&
          shouldRefreshTableReveal(
            hydrated.kind === 'hydrated' ? hydrated.compareResult : compareResultRef.current,
            target.tableName,
            target.resourceId,
          )
        ) {
          await enqueueResourceDiffScan({
            tableName: target.tableName,
            ...(target.resourceId ? { resourceId: target.resourceId } : {}),
            force: true,
            notifyOnFailure: false,
            updateFocus: false,
            syncDocument: true,
            canCommitDocument: () => tableFocusRequestIdRef.current === focusRequestId,
          });
          if (tableFocusRequestIdRef.current !== focusRequestId) {
            return 'revealed';
          }
        }
      }

      for (let frame = 0; frame < 16; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (tableFocusRequestIdRef.current !== focusRequestId) {
          return 'revealed';
        }
        const graph = visibleGraphRef.current;
        if (target.kind === 'database-table') {
          const tableKey = normalizeDatabaseIdentifier(target.tableName);
          const tableNameById = target.tableId
            ? compareResultRef.current?.tables.find(
                (item) =>
                  item.metadataTableId === target.tableId || item.draftTableId === target.tableId,
              )?.tableName
            : undefined;
          const candidates = graph.nodes.filter(
            (item) =>
              (!target.resourceId || item.data.resourceId === target.resourceId) &&
              normalizeDatabaseIdentifier(item.data.tableName) === tableKey,
          );
          if (!target.resourceId && !target.tableId && candidates.length !== 1) return 'not-found';
          const node =
            (target.tableId
              ? graph.nodes.find(
                  (item) =>
                    (!target.resourceId || item.data.resourceId === target.resourceId) &&
                    (item.id === target.tableId ||
                      item.data.draftTableId === target.tableId ||
                      item.data.metadataTableId === target.tableId ||
                      (candidates.length === 1 &&
                        tableNameById &&
                        normalizeDatabaseIdentifier(item.data.tableName) ===
                          normalizeDatabaseIdentifier(tableNameById))),
                )
              : undefined) ?? (candidates.length === 1 ? candidates[0] : undefined);
          if (!node) continue;

          setSelectedRelationEdgeId(null);
          if (hasFileId) {
            setFocusedCompareTable(fileId, node.data.tableName);
          }
          const outcome = await focusTableNodeInVisibleArea(node.id, {
            select: true,
            requestId: focusRequestId,
          });
          return outcome === 'not-found' ? 'not-found' : 'revealed';
        }

        const sourceKey = normalizeDatabaseIdentifier(target.sourceTable);
        const targetKey = normalizeDatabaseIdentifier(target.targetTable);
        const sources = graph.nodes.filter(
          (item) =>
            (!target.resourceId || item.data.resourceId === target.resourceId) &&
            normalizeDatabaseIdentifier(item.data.tableName) === sourceKey,
        );
        const targets = graph.nodes.filter(
          (item) =>
            (!target.resourceId || item.data.resourceId === target.resourceId) &&
            normalizeDatabaseIdentifier(item.data.tableName) === targetKey,
        );
        const sourceNode = sources.length === 1 ? sources[0] : undefined;
        const targetNode = targets.length === 1 ? targets[0] : undefined;
        if (!sourceNode || !targetNode) continue;
        const edge = graph.edges.find(
          (item) =>
            (item.source === sourceNode.id && item.target === targetNode.id) ||
            (item.source === targetNode.id && item.target === sourceNode.id),
        );
        if (!edge) continue;

        if (dataLeaveGuard.current && !(await dataLeaveGuard.current())) return 'not-found';
        selectedNodeIdRef.current = null;
        setSelectedNodeId(null);
        setSelectedRelationEdgeId(edge.id);
        requestAnimationFrame(() => {
          if (tableFocusRequestIdRef.current !== focusRequestId) {
            return;
          }
          void reactFlowInstance.current?.fitView({
            nodes: [{ id: sourceNode.id }, { id: targetNode.id }],
            padding: 0.3,
            duration: 240,
            minZoom: 0.35,
            maxZoom: FIT_VIEW_MAX_ZOOM,
          });
        });
        return 'revealed';
      }
      return 'not-found';
    },
    [
      fileId,
      enqueueResourceDiffScan,
      focusTableNodeInVisibleArea,
      hasFileId,
      hydrateResourceDraft,
      isLocodeResourceFile,
      context.file.isDirty,
      context.content,
      currentDocument?.locodeResource?.serviceId,
      setFocusedCompareTable,
      setSelectedGroup,
      updateSelectedNodeId,
    ],
  );

  useEffect(() => {
    runtimeReadyRef.current?.({
      zoomIn: handleZoomIn,
      zoomOut: handleZoomOut,
      fitCanvas: handleFitCurrentView,
      centerCanvas: handleCenterCurrentView,
      focusSelection: handleFocusSelection,
      revealTarget: (target) => {
        if (target.kind !== 'database-table' && target.kind !== 'database-relation') {
          return 'unsupported';
        }
        return revealDatabaseTarget(target);
      },
      getScale: () => viewportRef.current.zoom,
      exportImage: (fileName: string) => exportElementAsPng(reactFlowWrapper.current, fileName),
    });
    return () => {
      runtimeReadyRef.current?.(null);
    };
  }, [
    handleCenterCurrentView,
    handleFitCurrentView,
    handleFocusSelection,
    revealDatabaseTarget,
    handleZoomIn,
    handleZoomOut,
  ]);

  const getNewDraftTablePosition = useCallback(() => {
    const wrapperRect = reactFlowWrapper.current?.getBoundingClientRect();
    const wrapperWidth = wrapperRect?.width ?? (viewportSize.width || 960);
    const wrapperHeight = wrapperRect?.height ?? (viewportSize.height || 640);
    const screenPoint = {
      x: (wrapperRect?.left ?? 0) + wrapperWidth / 2,
      y: (wrapperRect?.top ?? 0) + wrapperHeight / 2,
    };
    return (
      reactFlowInstance.current?.screenToFlowPosition(screenPoint) ?? {
        x: viewport.x * -1 + 240,
        y: viewport.y * -1 + 180,
      }
    );
  }, [viewport.x, viewport.y, viewportSize.height, viewportSize.width]);

  const handleCreateDraftTableSubmit = useCallback(async () => {
    if (isCreatingDraftTable) return;
    const validationError = validateNewDraftTableForm(newDraftTableForm, existingDraftTableNames);
    if (validationError) {
      setNewDraftTableSubmitError(validationError);
      return;
    }
    if (!hasFileId) {
      setNewDraftTableSubmitError('当前文件未初始化，暂时无法创建表结构草稿。');
      return;
    }
    if (!commandAccess) {
      setNewDraftTableSubmitError('当前工作区命令不可用，请稍后重试。');
      return;
    }

    const resource = tableResourceOptions.find((item) => item.serviceId === newTableResourceId);
    if (!resource) {
      setNewDraftTableSubmitError('请选择新表所属数据库');
      return;
    }
    const identity = operationIdentity;
    const lifecycle = rendererLifecycleRef.current;
    const isCurrentFile = () =>
      activeResourceRef.current === identity && rendererLifecycleRef.current === lifecycle;
    const tableName = normalizeDatabaseIdentifier(newDraftTableForm.tableName);
    const tableLabelName = newDraftTableForm.tableLabelName.trim();
    const tableComment = newDraftTableForm.tableComment.trim();
    const position = getNewDraftTablePosition();
    const columns = buildDefaultNewDraftTableColumns(newDraftTableForm.withPrimaryKey);
    let creationCommitted = false;

    setIsCreatingDraftTable(true);
    setNewDraftTableSubmitError(undefined);
    try {
      const scope = latestDocumentRef.current.protectionScope;
      if (scope) assertWorkspaceWritable(scope, fileId);
      let schemaBundle = (await commandAccess.execute('locode.database.createDraftTable', {
        fileId,
        resourceId: newTableResourceId,
        tableName,
        tableLabelName,
        ...(tableComment ? { tableComment } : {}),
        columns,
        position,
      })) as DatabaseSchemaBundle | undefined;
      creationCommitted = true;
      if (!isCurrentFile()) return;
      if (!schemaBundle) {
        throw new Error('表结构草稿已创建，但差异结果刷新失败，请手动重新 Diff。');
      }

      const baseDocument = latestDocumentRef.current;
      let memberDocument = addDesignMembers(
        baseDocument,
        resource,
        [tableName],
        schemaBundle,
        selectedGroupId,
      );
      if (memberDocument.resources!.length > 1) {
        schemaBundle = (await commandAccess.execute('locode.database.readCachedSchemaBundle', {
          fileId,
          resourceIds: memberDocument.resources!.map((ref) => ref.resourceId),
        })) as DatabaseSchemaBundle | undefined;
        if (!isCurrentFile()) return;
        if (!schemaBundle) throw new Error('草稿已创建，但读取设计数据库失败，请刷新后核对');
        memberDocument = addDesignMembers(
          latestDocumentRef.current,
          resource,
          [tableName],
          schemaBundle,
          selectedGroupId,
        );
      }
      const nextDocument = syncDocumentWithSchemaBundle(
        {
          ...memberDocument,
          nodes: memberDocument.nodes.map((node) =>
            node.data.resourceId === newTableResourceId &&
            normalizeDatabaseIdentifier(node.data.tableName) === tableName
              ? { ...node, position }
              : node,
          ),
        },
        schemaBundle,
      );
      replaceDocument(nextDocument, { markDirty: true });
      const refreshedResult = compareDatabaseSchemas(nextDocument, schemaBundle.metadata, {
        draftSnapshot: schemaBundle.draft,
        physicalDrift: schemaBundle.physicalDrift,
        scannedAt: schemaBundle.scannedAt,
        debugDifferences: true,
        debugSource: 'createDraftTable',
      });
      setCompareResult(fileId, refreshedResult);
      setFocusedCompareTable(fileId, tableName);

      const nextNode = nextDocument.nodes.find(
        (node: PersistedTableNode) =>
          node.data.resourceId === newTableResourceId &&
          normalizeDatabaseIdentifier(node.data.tableName) ===
            normalizeDatabaseIdentifier(tableName),
      );
      if (nextNode) {
        void focusTableNodeInVisibleArea(nextNode.id, { select: true });
      } else {
        updateSelectedNodeId(null);
      }

      setNewDraftTableModalOpen(false);
      setNewDraftTableForm(createDefaultNewDraftTableForm());
      feedbackAccess?.notifications?.success?.(`已创建表「${tableName}」结构草稿。`);
    } catch (error) {
      if (!isCurrentFile()) return;
      if (
        creationCommitted ||
        (error && typeof error === 'object' && 'committed' in error && error.committed === true)
      ) {
        setNewDraftTableModalOpen(false);
        setNewDraftTableForm(createDefaultNewDraftTableForm());
        feedbackAccess?.notifications?.warning?.(
          error instanceof Error ? error.message : '草稿已创建，请刷新查看',
        );
        return;
      }
      const message =
        error instanceof Error && error.message ? error.message : '创建表结构草稿失败';
      setNewDraftTableSubmitError(message);
      feedbackAccess?.notifications?.error?.(`创建表结构草稿失败：${message}`);
    } finally {
      if (isCurrentFile()) setIsCreatingDraftTable(false);
    }
  }, [
    commandAccess,
    existingDraftTableNames,
    feedbackAccess,
    fileId,
    focusTableNodeInVisibleArea,
    getNewDraftTablePosition,
    hasFileId,
    isCreatingDraftTable,
    newDraftTableForm,
    newTableResourceId,
    operationIdentity,
    selectedGroupId,
    replaceDocument,
    setCompareResult,
    setFocusedCompareTable,
    tableResourceOptions,
    updateSelectedNodeId,
  ]);

  const handleCreateNewTable = useCallback(() => {
    if (isLocodeResourceFile) {
      setNewDraftTableForm(createDefaultNewDraftTableForm());
      setNewDraftTableSubmitError(undefined);
      setNewDraftTableModalOpen(true);
      return;
    }
    const nextTableId = `table_${Date.now()}`;
    replaceDocument({
      ...document,
      nodes: [
        ...document.nodes,
        {
          id: nextTableId,
          type: 'table',
          position: { x: viewport.x * -1 + 240, y: viewport.y * -1 + 180 },
          data: {
            tableName: 'NEW_TABLE',
            groupIds: selectedGroupId === ALL_DATABASE_GROUP_ID ? [] : [selectedGroupId],
            columns: [
              { name: 'ID', type: 'INT', isPrimaryKey: true, syncState: 'added', comment: '主键' },
            ],
            syncState: 'added',
          },
        },
      ],
    });
    void focusTableNodeInVisibleArea(nextTableId, { select: true });
  }, [
    document,
    focusTableNodeInVisibleArea,
    isLocodeResourceFile,
    replaceDocument,
    selectedGroupId,
    viewport.x,
    viewport.y,
  ]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      if (isLocodeResourceFile) {
        return;
      }
      const tableName = event.dataTransfer.getData('application/shenbi-table-name');
      const droppedTableName = normalizeDatabaseIdentifier(tableName) || 'NEW_TABLE';
      if (
        !reactFlowWrapper.current ||
        document.nodes.some((node: PersistedTableNode) => node.data.tableName === droppedTableName)
      ) {
        return;
      }

      const position = reactFlowInstance.current?.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      }) ?? { x: 160, y: 160 };

      replaceDocument({
        ...document,
        nodes: [
          ...document.nodes,
          {
            id: `table_${Date.now()}`,
            type: 'table',
            position,
            data: {
              tableName: droppedTableName,
              groupIds: selectedGroupId === ALL_DATABASE_GROUP_ID ? [] : [selectedGroupId],
              columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true, syncState: 'added' }],
              syncState: 'added',
            },
          },
        ],
      });
    },
    [document, isLocodeResourceFile, replaceDocument, selectedGroupId],
  );

  const handleUpdateColumns = useCallback(
    (nodeId: string, nextColumns: ColumnDef[]) => {
      const target = document.nodes.find((node) => node.id === nodeId);
      if (
        isLocodeResourceFile &&
        !compareResult?.tables.some(
          (table) =>
            table.resourceId === target?.data.resourceId &&
            normalizeDatabaseIdentifier(table.tableName) ===
              normalizeDatabaseIdentifier(target?.data.tableName ?? ''),
        )
      )
        return;
      replaceDocument({
        ...document,
        nodes: document.nodes.map((node: PersistedTableNode) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  columns: nextColumns,
                },
              }
            : node,
        ),
      });
    },
    [document, replaceDocument, isLocodeResourceFile, compareResult?.tables],
  );

  const handleSaveColumns = useCallback(
    async (nodeId: string, nextColumns: ColumnDef[], expectedFingerprint: string) => {
      if (!isLocodeResourceFile) {
        handleUpdateColumns(nodeId, nextColumns);
        return;
      }
      if (!hasFileId) {
        throw new Error('当前文件未初始化，暂时无法保存表结构。');
      }
      if (!commandAccess) {
        throw new Error('当前工作区命令不可用，请稍后重试。');
      }

      const targetNode = document.nodes.find((node: PersistedTableNode) => node.id === nodeId);
      const tableName = targetNode?.data.tableName ?? '';
      const resourceId = targetNode?.data.resourceId;
      if (!tableName) {
        throw new Error('缺少需要保存的表名。');
      }

      const compareTable = compareResult?.tables.find(
        (table) =>
          table.resourceId === resourceId &&
          normalizeDatabaseIdentifier(table.tableName) === normalizeDatabaseIdentifier(tableName),
      );
      if (!compareTable?.draftTableId) {
        throw new Error(`表「${tableName}」没有表结构草稿，请先同步到元数据或创建草稿表。`);
      }

      let schemaBundle = (await commandAccess.execute('locode.database.saveDraftTableColumns', {
        fileId,
        resourceId,
        tableName,
        columns: nextColumns,
        expectedFingerprint,
      })) as DatabaseSchemaBundle | undefined;
      if (!schemaBundle) {
        throw new Error('表结构草稿已保存，但差异结果刷新失败，请手动重新 Diff。');
      }

      if (document.resources?.length)
        schemaBundle = (await commandAccess.execute('locode.database.readCachedSchemaBundle', {
          fileId,
          resourceIds: document.resources.map((ref) => ref.resourceId),
        })) as DatabaseSchemaBundle;
      const nextDocument = syncDocumentWithSchemaBundle(document, schemaBundle);
      replaceDocument(nextDocument, { markDirty: false });
      const refreshedResult = compareDatabaseSchemas(nextDocument, schemaBundle.metadata, {
        draftSnapshot: schemaBundle.draft,
        physicalDrift: schemaBundle.physicalDrift,
        scannedAt: schemaBundle.scannedAt,
        debugDifferences: true,
        debugSource: 'saveDraftTableColumns',
      });
      setCompareResult(fileId, refreshedResult);
      setFocusedCompareTable(fileId, tableName);
      feedbackAccess?.notifications?.success?.(`已保存表「${tableName}」结构草稿。`);
      return schemaBundle.draft.tables.find((table) => table.id === compareTable.draftTableId)
        ?.draftFingerprint;
    },
    [
      commandAccess,
      compareResult?.tables,
      document,
      feedbackAccess,
      fileId,
      handleUpdateColumns,
      hasFileId,
      isLocodeResourceFile,
      replaceDocument,
      setCompareResult,
      setFocusedCompareTable,
    ],
  );

  const handleUpdateTableName = useCallback(
    (nodeId: string, name: string) => {
      const target = document.nodes.find((node) => node.id === nodeId);
      if (
        isLocodeResourceFile &&
        !compareResult?.tables.some(
          (table) =>
            table.resourceId === target?.data.resourceId &&
            normalizeDatabaseIdentifier(table.tableName) ===
              normalizeDatabaseIdentifier(target?.data.tableName ?? ''),
        )
      )
        return;
      replaceDocument({
        ...document,
        nodes: document.nodes.map((node: PersistedTableNode) =>
          node.id === nodeId
            ? {
                ...node,
                data: {
                  ...node.data,
                  tableName: name.toUpperCase(),
                },
              }
            : node,
        ),
      });
    },
    [document, replaceDocument, isLocodeResourceFile, compareResult?.tables],
  );

  const applyVisibleAutoLayout = useCallback(
    (options?: { duration?: number }) => {
      if (visibleGraph.nodes.length === 0) {
        return false;
      }

      const duration = options?.duration ?? 220;

      const layoutResult = buildErAutoLayout(visibleGraph.nodes, {
        edges: visibleGraph.edges,
        measurements: toErAutoLayoutMeasurements(latestCanvasNodesRef.current),
        viewportSize,
        hasBottomDrawer: Boolean(selectedNodeId),
      });

      const nextCanvasNodes = latestCanvasNodesRef.current.map((node) => {
        const position = layoutResult.positions.get(node.id);
        return position
          ? {
              ...node,
              position: { ...position },
            }
          : node;
      });
      latestCanvasNodesRef.current = nextCanvasNodes;
      setCanvasNodes(nextCanvasNodes);

      const nextDocument = {
        ...document,
        nodes: document.nodes.map((node: PersistedTableNode) =>
          layoutResult.positions.has(node.id)
            ? {
                ...node,
                position: { ...(layoutResult.positions.get(node.id) ?? node.position) },
              }
            : node,
        ),
      };
      if (isLocodeResourceFile) {
        commitCanvasNodePositions(nextCanvasNodes);
      } else {
        replaceDocument(nextDocument);
      }

      requestAnimationFrame(() => {
        const nextViewport = buildErAutoLayoutViewport({
          bounds: layoutResult.bounds,
          viewportSize,
          safeMargins: layoutResult.safeMargins,
          maxZoom: FIT_VIEW_MAX_ZOOM,
        });

        if (nextViewport) {
          void reactFlowInstance.current?.setViewport(nextViewport, { duration });
          setViewportImmediately(nextViewport);
          return;
        }

        void reactFlowInstance.current?.fitView({
          nodes: visibleGraph.nodes.map((node) => ({ id: node.id })),
          padding: selectedNodeId ? 0.28 : 0.2,
          duration,
          maxZoom: FIT_VIEW_MAX_ZOOM,
        });
      });
      return true;
    },
    [
      commitCanvasNodePositions,
      document,
      isLocodeResourceFile,
      replaceDocument,
      selectedNodeId,
      setViewportImmediately,
      visibleGraph.edges,
      visibleGraph.nodes,
      viewportSize,
    ],
  );

  const handleAutoLayout = useCallback(() => {
    cancelPendingTableFocus();
    if (isTableSearchActive) {
      applyTemporarySearchLayout({
        duration: 220,
        hasBottomDrawer: Boolean(selectedNodeId),
      });
      return;
    }

    applyVisibleAutoLayout({ duration: 220 });
  }, [
    applyVisibleAutoLayout,
    applyTemporarySearchLayout,
    cancelPendingTableFocus,
    isTableSearchActive,
    selectedNodeId,
  ]);

  useEffect(() => {
    if (!pendingRelationAutoLayoutSignature || isTableSearchActive) {
      return;
    }
    if (getRelationSignature(visibleGraph.edges) !== pendingRelationAutoLayoutSignature) {
      return;
    }

    setPendingRelationAutoLayoutSignature(null);
    applyVisibleAutoLayout({ duration: 220 });
  }, [
    applyVisibleAutoLayout,
    isTableSearchActive,
    pendingRelationAutoLayoutSignature,
    visibleGraph.edges,
  ]);

  const railActions = useMemo(
    () => [
      {
        id: 'auto-layout',
        title: isTableSearchActive ? '整理当前搜索结果' : '自动布局',
        icon: <LayoutDashboard size={14} />,
        disabled: isTableSearchActive
          ? tableSearchResultCount === 0
          : visibleGraph.nodes.length === 0,
        onClick: handleAutoLayout,
      },
      {
        id: 'fit',
        title: 'Fit View (Shift+1)',
        icon: <Focus size={14} />,
        onClick: handleFitCurrentView,
      },
      {
        id: 'center',
        title: 'Center Stage (Shift+2)',
        icon: <LocateFixed size={14} />,
        onClick: handleCenterCurrentView,
      },
      {
        id: 'focus-selection',
        title: 'Focus Selected Node (Shift+3)',
        icon: <span className="canvas-tool-rail__focus-dot" aria-hidden="true" />,
        disabled: selectedVisibleNodes.length === 0,
        onClick: handleFocusSelection,
      },
    ],
    [
      handleAutoLayout,
      handleCenterCurrentView,
      handleFitCurrentView,
      handleFocusSelection,
      isTableSearchActive,
      selectedVisibleNodes.length,
      tableSearchResultCount,
      visibleGraph.nodes.length,
    ],
  );

  const selectedNode = useMemo(
    () =>
      selectedNodeId
        ? (displayDocument.nodes.find((node: DisplayTableNode) => node.id === selectedNodeId) ??
          null)
        : null,
    [displayDocument.nodes, selectedNodeId],
  );
  const selectedDocumentNode = useMemo(
    () =>
      selectedNodeId
        ? (document.nodes.find((node: PersistedTableNode) => node.id === selectedNodeId) ?? null)
        : null,
    [document.nodes, selectedNodeId],
  );
  const selectedCompareTable = useMemo(
    () =>
      selectedNode
        ? (compareResult?.tables.find(
            (table) =>
              table.resourceId === selectedNode.data.resourceId &&
              normalizeDatabaseIdentifier(table.tableName) ===
                normalizeDatabaseIdentifier(selectedNode.data.tableName),
          ) ?? null)
        : null,
    [compareResult?.tables, selectedNode],
  );
  const selectedDataSource = useMemo(
    () =>
      resolveTableDataSource(
        selectedNode?.data.resourceId && compareResult?.byResource
          ? compareResult.byResource[selectedNode.data.resourceId]
          : compareResult,
        selectedNode?.data.tableName ?? '',
      ),
    [compareResult, selectedNode?.data.tableName, selectedNode?.data.resourceId],
  );
  const selectedDataSourceKey = `${resourceIdentity}:${selectedNode?.id ?? ''}:${normalizeDatabaseIdentifier(selectedNode?.data.tableName ?? '')}`;
  const freshMetadataChecked = selectedFreshMetadata?.key === selectedDataSourceKey;
  const selectedMetadataTable = freshMetadataChecked
    ? selectedFreshMetadata.table
    : (selectedDataSource.metadata ?? null);
  const selectedMetadataTableId = selectedMetadataTable?.id?.trim() ?? '';
  useEffect(() => {
    if ((!selectedNodeId && !newDraftTableModalOpen) || !isLocodeResourceFile || !commandAccess)
      return;
    let cancelled = false;
    void Promise.resolve(commandAccess.execute('locode.database.listResources'))
      .then((value) => {
        if (!cancelled)
          setTableResourceOptions(
            (value as { resources?: DatabaseResourceSummary[] } | undefined)?.resources ?? [],
          );
      })
      .catch((error: unknown) => {
        if (!cancelled)
          feedbackAccess?.notifications?.warning?.(
            error instanceof Error ? error.message : String(error),
          );
      });
    return () => {
      cancelled = true;
    };
  }, [
    selectedNodeId,
    newDraftTableModalOpen,
    fileId,
    isLocodeResourceFile,
    commandAccess,
    feedbackAccess,
  ]);
  const selectedDraftTable = compareResult?.draftSnapshot.tables.find(
    (table) => table.id === selectedCompareTable?.draftTableId,
  );
  const selectedTableProperties = selectedNode
    ? {
        ...toTablePropertyValues(
          selectedNode.data.publishStatus === 'N' && !selectedMetadataTable
            ? (selectedDraftTable ?? selectedNode.data)
            : (selectedMetadataTable ?? selectedDraftTable ?? selectedNode.data),
        ),
        ...(selectedNode.data.resourceId ? { resourceId: selectedNode.data.resourceId } : {}),
      }
    : undefined;
  const isSelectedOrphanReference = Boolean(
    isLocodeResourceFile &&
    document.docId &&
    selectedDocumentNode &&
    compareResult &&
    !selectedCompareTable &&
    !selectedMetadataTableId,
  );
  const isCreatingMissingDraft = Boolean(missingDraftCreation?.busy);
  const selectedResourceComparison = selectedNode?.data.resourceId
    ? (compareResult?.byResource?.[selectedNode.data.resourceId] ?? compareResult)
    : compareResult;
  const hasSelectedPhysicalTable = Boolean(
    selectedResourceComparison?.physicalDrift.tables.some(
      (table) =>
        table.physicalTable &&
        normalizeDatabaseIdentifier(table.tableName) ===
          normalizeDatabaseIdentifier(selectedNode?.data.tableName ?? ''),
    ),
  );
  const handleRemoveOrphanReference = useCallback(() => {
    if (
      !isSelectedOrphanReference ||
      !selectedDocumentNode ||
      designLocked ||
      isCreatingMissingDraft
    )
      return;
    try {
      const source = latestDocumentRef.current;
      replaceDocument({
        ...source,
        nodes: source.nodes.filter((node) => node.id !== selectedDocumentNode.id),
        edges: source.edges.filter(
          (edge) =>
            edge.source !== selectedDocumentNode.id && edge.target !== selectedDocumentNode.id,
        ),
      });
      updateSelectedNodeId(null);
    } catch (error) {
      feedbackAccess?.notifications?.error?.(
        error instanceof Error ? error.message : String(error),
      );
    }
  }, [
    isSelectedOrphanReference,
    selectedDocumentNode,
    designLocked,
    isCreatingMissingDraft,
    replaceDocument,
    updateSelectedNodeId,
    feedbackAccess,
  ]);
  const handleCreateMissingDraft = useCallback(async () => {
    if (
      !isSelectedOrphanReference ||
      !selectedDocumentNode ||
      !commandAccess ||
      designLocked ||
      isCreatingMissingDraft ||
      hasSelectedPhysicalTable ||
      (selectedDocumentNode.data.tableType !== undefined &&
        selectedDocumentNode.data.tableType !== 'T')
    )
      return;
    const node = selectedDocumentNode;
    const identity = operationIdentity;
    const lifecycle = rendererLifecycleRef.current;
    const isCurrentFile = () =>
      activeResourceRef.current === identity && rendererLifecycleRef.current === lifecycle;
    setMissingDraftCreation({ nodeId: node.id, busy: true });
    try {
      let bundle = (await commandAccess.execute('locode.database.createDraftTable', {
        fileId,
        resourceId: node.data.resourceId,
        tableName: node.data.tableName,
        tableLabelName:
          typeof node.data.tableLabelName === 'string'
            ? node.data.tableLabelName.trim() || node.data.tableName
            : node.data.tableName,
        tableComment: node.data.tableComment,
        columns: node.data.columns,
        indexes: node.data.indexes,
        position: node.position,
        ...readTableBusinessProperties(node.data),
      })) as DatabaseSchemaBundle | undefined;
      if (!isCurrentFile()) return;
      if (!bundle) throw new Error('草稿已创建，但读取结果失败，请刷新后核对，不要重复创建。');
      const source = latestDocumentRef.current;
      if (source.resources && source.resources.length > 1) {
        bundle = (await commandAccess.execute('locode.database.readCachedSchemaBundle', {
          fileId,
          resourceIds: source.resources.map((resource) => resource.resourceId),
        })) as DatabaseSchemaBundle | undefined;
        if (!isCurrentFile()) return;
        if (!bundle) throw new Error('草稿已创建，但读取结果失败，请刷新后核对，不要重复创建。');
      }
      const createdDraft = bundle.draft.tables.find(
        (table) =>
          (table.resourceId ?? bundle.draft.id) === node.data.resourceId &&
          normalizeDatabaseIdentifier(table.tableName) ===
            normalizeDatabaseIdentifier(node.data.tableName),
      );
      if (!createdDraft?.id || !createdDraft.draftFingerprint || createdDraft.publishStatus !== 'N')
        throw new Error('草稿已创建，但读取结果未确认新建状态，请刷新后核对，不要重复创建。');
      const next = syncDocumentWithSchemaBundle(latestDocumentRef.current, bundle);
      replaceDocument(next, { markDirty: true });
      setCompareResult(
        fileId,
        compareDatabaseSchemas(next, bundle.metadata, {
          draftSnapshot: bundle.draft,
          physicalDrift: bundle.physicalDrift,
          scannedAt: bundle.scannedAt,
        }),
      );
      setMissingDraftCreation(null);
      feedbackAccess?.notifications?.success?.('共享草稿已创建，可以修改表结构和属性。');
    } catch (error) {
      if (!isCurrentFile()) return;
      setMissingDraftCreation({
        nodeId: node.id,
        busy: false,
        error: error instanceof Error ? error.message : '创建共享草稿失败，请刷新后核对。',
      });
    }
  }, [
    isSelectedOrphanReference,
    selectedDocumentNode,
    commandAccess,
    designLocked,
    isCreatingMissingDraft,
    hasSelectedPhysicalTable,
    operationIdentity,
    fileId,
    replaceDocument,
    setCompareResult,
    feedbackAccess,
  ]);
  const handleSaveTableProperties = useCallback(
    async (values: TablePropertyValues, expectedFingerprint: string) => {
      if (!commandAccess || !selectedNode || !hasFileId)
        throw new Error('当前环境不支持保存表属性');
      if (!selectedCompareTable) throw new Error('共享草稿不存在，请先创建共享草稿。');
      const identity = operationIdentity;
      const sourceResourceId = selectedNode.data.resourceId ?? document.locodeResource?.serviceId;
      const targetResourceId = values.resourceId ?? sourceResourceId;
      const bundle = (await commandAccess.execute('locode.database.saveTableProperties', {
        fileId,
        resourceId: sourceResourceId,
        tableName: selectedNode.data.tableName,
        draftTableId: selectedCompareTable?.draftTableId,
        metadataTableId: selectedMetadataTableId || undefined,
        values,
        expectedFingerprint,
      })) as DatabaseSchemaBundle | undefined;
      if (activeResourceRef.current !== identity)
        throw new Error('表属性已保存，请在原设计文件重新读取');
      if (!bundle) throw new Error('表属性已保存，但读取结果失败，请刷新后核对');
      const source = latestDocumentRef.current;
      const resource = tableResourceOptions.find((item) => item.serviceId === targetResourceId);
      const identityChanged =
        targetResourceId !== sourceResourceId ||
        normalizeDatabaseIdentifier(values.tableName) !==
          normalizeDatabaseIdentifier(selectedNode.data.tableName);
      const nextSource = {
        ...source,
        ...(resource && !source.resources?.some((item) => item.resourceId === targetResourceId)
          ? {
              resources: [
                ...(source.resources ?? []),
                { resourceId: resource.serviceId, resourceName: resource.serviceName },
              ],
            }
          : {}),
        nodes: source.nodes.map((node) =>
          node.id === selectedNode.id
            ? {
                ...node,
                data: {
                  ...node.data,
                  tableName: normalizeDatabaseIdentifier(values.tableName),
                  ...(targetResourceId ? { resourceId: targetResourceId } : {}),
                },
              }
            : node,
        ),
      };
      const next = syncDocumentWithSchemaBundle(nextSource, bundle);
      latestDocumentRef.current = next;
      replaceDocument(next, { markDirty: identityChanged });
      setCompareResult(
        fileId,
        compareDatabaseSchemas(next, bundle.metadata, {
          draftSnapshot: bundle.draft,
          physicalDrift: bundle.physicalDrift,
          scannedAt: bundle.scannedAt,
        }),
      );
      setSelectedFreshMetadata(null);
      return bundle.draft.tables.find((table) => table.id === selectedCompareTable?.draftTableId)
        ?.draftFingerprint;
    },
    [
      commandAccess,
      selectedNode,
      hasFileId,
      operationIdentity,
      document.locodeResource?.serviceId,
      fileId,
      selectedCompareTable?.draftTableId,
      selectedCompareTable,
      selectedMetadataTableId,
      tableResourceOptions,
      replaceDocument,
      setCompareResult,
    ],
  );
  const handleConfigureMetadataColumn = useCallback(
    async (column: ColumnDef, values: MetadataColumnBehaviorPersistenceFields) => {
      if (!hasFileId || !selectedNode || !selectedMetadataTableId) {
        throw new Error('当前字段尚未纳入元数据，暂时无法保存配置。');
      }
      if (!selectedCompareTable) throw new Error('共享草稿不存在，请先创建共享草稿。');
      if (!commandAccess) {
        throw new Error('当前工作区命令不可用，请稍后重试。');
      }
      if (!column.raw) {
        throw new Error('缺少元数据字段的完整原始快照，为避免覆盖结构信息已停止保存。');
      }

      let schemaBundle = (await commandAccess.execute('locode.database.updateMetadataColumn', {
        fileId,
        resourceId: selectedNode.data.resourceId,
        tableName: selectedNode.data.tableName,
        tableId: selectedMetadataTableId,
        columnName: column.name,
        original: { ...column.raw },
        values,
      })) as DatabaseSchemaBundle | undefined;
      if (!schemaBundle) {
        throw new Error('字段配置已保存，但元数据详情刷新失败，请重新打开数据库资源。');
      }

      if (document.resources?.length)
        schemaBundle = (await commandAccess.execute('locode.database.readCachedSchemaBundle', {
          fileId,
          resourceIds: document.resources.map((ref) => ref.resourceId),
        })) as DatabaseSchemaBundle;
      const nextDocument = syncDocumentWithSchemaBundle(document, schemaBundle);
      replaceDocument(nextDocument, { markDirty: false });
      const refreshedResult = compareDatabaseSchemas(nextDocument, schemaBundle.metadata, {
        draftSnapshot: schemaBundle.draft,
        physicalDrift: schemaBundle.physicalDrift,
        scannedAt: schemaBundle.scannedAt,
        debugDifferences: true,
        debugSource: 'updateMetadataColumn',
      });
      setCompareResult(fileId, refreshedResult);
      setFocusedCompareTable(fileId, selectedNode.data.tableName);
      feedbackAccess?.notifications?.success?.(`已保存字段「${column.name}」元数据配置。`);
    },
    [
      commandAccess,
      document,
      feedbackAccess,
      fileId,
      hasFileId,
      replaceDocument,
      selectedMetadataTableId,
      selectedNode,
      selectedCompareTable,
      setCompareResult,
      setFocusedCompareTable,
    ],
  );
  const canSyncSelectedNodeMetadata = useMemo(
    () => Boolean(isLocodeResourceFile && canSyncMetadataFromNode(selectedNode)),
    [isLocodeResourceFile, selectedNode],
  );
  const canPublishSelectedTable = useMemo(() => {
    if (!selectedNode) {
      return false;
    }
    if (!isLocodeResourceFile) {
      return Boolean(selectedNode.data.compareKind !== 'synced');
    }
    return Boolean(
      selectedCompareTable?.draftTableId &&
      canPublishTableByKind(selectedNode.data.compareKind, selectedNode.data.publishStatus),
    );
  }, [isLocodeResourceFile, selectedCompareTable?.draftTableId, selectedNode]);
  const selectedTablePublishDisabledReason = useMemo(() => {
    if (!selectedNode) {
      return undefined;
    }
    if (!isLocodeResourceFile) {
      return selectedNode.data.compareKind === 'synced' ? '当前表没有待发布差异。' : undefined;
    }
    if (!selectedCompareTable?.draftTableId) {
      return '当前表没有表结构草稿，请先同步到元数据或创建草稿表。';
    }
    if (selectedNode.data.publishStatus !== 'N' && selectedNode.data.publishStatus !== 'W') {
      return '当前表结构草稿没有待发布变更。';
    }
    if (!canPublishTableByKind(selectedNode.data.compareKind, selectedNode.data.publishStatus)) {
      return '当前表结构状态不支持发布。';
    }
    return undefined;
  }, [isLocodeResourceFile, selectedCompareTable?.draftTableId, selectedNode]);

  useEffect(() => {
    setSelectedTableDataPage({ pageNo: 1, pageSize: 20 });
    setSelectedTableDataFilters({});
    setSelectedTableData(null);
    setSelectedFreshMetadata(null);
    setSelectedTableDataReloadKey(0);
    setSelectedTableDataActive(false);
  }, [selectedNode?.id]);

  useEffect(() => {
    let cancelled = false;

    if (!selectedNodeId || !selectedTableDataActive || !isLocodeResourceFile) {
      setSelectedTableData(null);
      setSelectedTableDataLoading(false);
      setSelectedTableDataError(undefined);
      return () => {
        cancelled = true;
      };
    }

    if (
      !commandAccess ||
      !(selectedNode?.data.resourceId ?? document.locodeResource?.serviceId) ||
      !selectedNode?.data.tableName
    ) {
      setSelectedTableData(null);
      setSelectedTableDataLoading(false);
      setSelectedTableDataError('当前数据库数据服务不可用，请重新打开资源。');
      return () => {
        cancelled = true;
      };
    }

    setSelectedTableDataLoading(true);
    setSelectedTableDataError(undefined);
    const readTableDataTask = (async () => {
      // Stored table-design snapshots can predate metadata registration. Resolve
      // from the live directory without syncing schema or saving any document.
      const cached = selectedDataMetadataCache.current;
      const metadata =
        cached?.key === selectedDataSourceKey && cached.reload === selectedTableDataReloadKey
          ? cached.table
          : ((await commandAccess.execute('locode.database.resolveTableDataSource', {
              resourceId: selectedNode!.data.resourceId ?? document.locodeResource!.serviceId,
              tableName: selectedNode.data.tableName,
            })) as MetadataTableSnapshot | null | undefined);
      if (cancelled) return null;
      if (metadata === undefined) throw new Error('当前服务未提供元数据查询结果，请刷新后重试。');
      selectedDataMetadataCache.current = {
        key: selectedDataSourceKey,
        reload: selectedTableDataReloadKey,
        table: metadata,
      };
      setSelectedFreshMetadata({ key: selectedDataSourceKey, table: metadata });
      if (!metadata?.id?.trim()) {
        throw new Error(
          '已检查后台，当前表尚未登记有效元数据。可检查并同步元数据；这不代表表内没有数据。',
        );
      }
      return (await commandAccess.execute('locode.database.readTableData', {
        tableId: metadata.id,
        resourceId: selectedNode!.data.resourceId ?? document.locodeResource!.serviceId,
        tableName: metadata.tableName,
        filters: selectedTableDataFilters,
        pageNo: selectedTableDataPage.pageNo,
        pageSize: selectedTableDataPage.pageSize,
      })) as DatabaseTableDataReadResult | null;
    })();

    void readTableDataTask
      .then((payload: DatabaseTableDataReadResult | null) => {
        if (cancelled) {
          return;
        }
        const nextPayload = (payload ?? null) as DatabaseTableDataReadResult | null;
        setSelectedTableData(nextPayload);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setSelectedTableData(null);
        setSelectedTableDataError(error instanceof Error ? error.message : '读取表数据失败');
      })
      .finally(() => {
        if (cancelled) {
          return;
        }
        setSelectedTableDataLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    commandAccess,
    isLocodeResourceFile,
    selectedDataSourceKey,
    selectedNodeId,
    selectedTableDataActive,
    document.locodeResource?.serviceId,
    selectedNode?.data.tableName,
    selectedTableDataFilters,
    selectedTableDataPage.pageNo,
    selectedTableDataPage.pageSize,
    selectedTableDataReloadKey,
  ]);

  const refreshSelectedTableData = useCallback(() => {
    setSelectedTableDataReloadKey((current) => current + 1);
  }, []);

  const handleSelectedTableDataQueryChange = useCallback<
    NonNullable<TableDataPanelProps['onQueryChange']>
  >((query) => {
    setSelectedTableData(null);
    setSelectedTableDataPage({ pageNo: query.pageNo, pageSize: query.pageSize });
    setSelectedTableDataFilters(query.filters);
  }, []);

  const selectedTableDataActions = useMemo<TableManagerProps['tableDataActions']>(() => {
    const resourceId = selectedNode?.data.resourceId ?? document.locodeResource?.serviceId;
    const tableName = selectedMetadataTable?.tableName;
    if (
      !isLocodeResourceFile ||
      !selectedMetadataTableId ||
      !resourceId ||
      !tableName ||
      !selectedNode ||
      !commandAccess ||
      !freshMetadataChecked
    )
      return undefined;
    const identity = operationIdentity;
    const nodeId = selectedNode.id;
    const mutate = async (command: string, payload: Record<string, unknown>) => {
      if (activeResourceRef.current !== identity || selectedNodeIdRef.current !== nodeId) {
        throw new Error('当前表已切换，请在当前表重新操作。');
      }
      return await commandAccess.execute(command, {
        resourceId,
        tableName,
        tableId: selectedMetadataTableId,
        ...payload,
      });
    };
    return {
      onQueryChange: handleSelectedTableDataQueryChange,
      readOnly:
        selectedMetadataTable?.accessType === 'R' ||
        selectedMetadataTable?.accessType === 'S' ||
        Boolean(
          selectedMetadataTable?.tableType &&
          !['T', 'TABLE'].includes(selectedMetadataTable.tableType.toUpperCase()),
        ),
      onCreate: async (values) => {
        const created = await mutate('locode.database.createTableData', { values });
        return created && typeof created === 'object' && !Array.isArray(created)
          ? (created as TableDataRow)
          : undefined;
      },
      onUpdate: async (primaryKey, values) => {
        await mutate('locode.database.updateTableData', { primaryKey, values });
      },
      onDelete: async (primaryKey) => {
        await mutate('locode.database.deleteTableData', { primaryKey });
      },
    };
  }, [
    commandAccess,
    document.locodeResource?.serviceId,
    handleSelectedTableDataQueryChange,
    isLocodeResourceFile,
    operationIdentity,
    selectedMetadataTableId,
    selectedMetadataTable,
    freshMetadataChecked,
    selectedNode,
  ]);

  const pushPreviewCount =
    isLocodeResourceFile && compareResult
      ? buildTableOperationRows(compareResult, 'publish').filter((row) => row.eligible).length
      : (compareResult?.pushPreview.length ?? 0);
  const pullPreviewCount =
    isLocodeResourceFile && compareResult
      ? buildTableOperationRows(compareResult, 'sync').filter((row) => row.eligible).length
      : (compareResult?.pullPreview.length ?? 0);
  const activeDiffCount =
    compareResult?.tables.filter((table) => table.status !== 'synced').length ?? 0;
  const createTableTitle = isLocodeResourceFile ? '创建表结构草稿' : '新建表';
  const pullTitle = isLocodeResourceFile
    ? '按分组或数据库，将真实结构更新到元数据，保留已有设计草稿'
    : '同步真实库结构到画布';
  const pushTitle = isLocodeResourceFile ? '选择表，批量发布表结构草稿' : '发布画布结构到真实库';
  const canvasBusyStatus = useMemo(
    () => buildCanvasBusyStatus(databaseDiffTask, canvasBusyState),
    [canvasBusyState, databaseDiffTask],
  );

  return (
    <div
      ref={reactFlowWrapper}
      className={`er-canvas${isViewportPanning ? ' er-canvas--panning' : effectivePan ? ' canvas-cursor-grab' : ''}${isNodeDragging ? ' er-canvas--node-dragging' : ''}${isCanvasInteracting ? ' er-canvas--interacting' : ''}`}
    >
      <div className="canvas-toolbar-layer">
        <CanvasToolRail
          activeTool={activeTool}
          spacePanActive={isSpacePressed}
          focusSelectionDisabled={selectedVisibleNodes.length === 0}
          onSelectTool={() => setActiveTool('select')}
          onPanTool={() => setActiveTool('pan')}
          onFit={handleFitCurrentView}
          onCenter={handleCenterCurrentView}
          onFocusSelection={handleFocusSelection}
          actions={railActions}
        />
        <div className="er-canvas__topbar">
          <div className="er-canvas__actions" role="toolbar" aria-label="表结构操作">
            <TooltipButton
              label="Diff"
              tooltipLabel="Diff：比较设计、元数据和真实数据库结构"
              className="canvas-chrome-button"
              disabled={preparingTableOperation || Boolean(tableOperation)}
              onClick={() => {
                void runDiff(undefined, { forceRemoteScan: true });
              }}
            >
              <GitCompareArrows size={16} />
            </TooltipButton>
            <TooltipButton
              label="新建表"
              tooltipLabel={`新建表：${createTableTitle}`}
              className="canvas-chrome-button"
              disabled={designLocked || preparingTableOperation || Boolean(tableOperation)}
              onClick={handleCreateNewTable}
            >
              <PlusSquare size={16} />
            </TooltipButton>
            <TooltipButton
              label={`反向工程${isLocodeResourceFile && pullPreviewCount > 0 ? ` (${pullPreviewCount})` : ''}`}
              tooltipLabel={`反向工程：${pullTitle}`}
              className="canvas-chrome-button"
              disabled={preparingTableOperation || Boolean(tableOperation)}
              onClick={() => {
                void executePull();
              }}
            >
              <Download size={16} />
            </TooltipButton>
            <TooltipButton
              label="撤销变更"
              tooltipLabel="撤销变更：选择表，将设计草稿恢复为已发布的元数据"
              className="canvas-chrome-button"
              disabled={designLocked || preparingTableOperation || Boolean(tableOperation)}
              onClick={() => void openTableOperation('revert')}
            >
              <RotateCcw size={16} />
            </TooltipButton>
            <TooltipButton
              label={`发布${pushPreviewCount > 0 ? ` (${pushPreviewCount})` : ''}`}
              tooltipLabel={`发布：${pushTitle}；同一窗口可切换发布关联信息`}
              className="canvas-chrome-button"
              disabled={designLocked || preparingTableOperation || Boolean(tableOperation)}
              onClick={() => {
                void executePush();
              }}
            >
              <Upload size={16} />
            </TooltipButton>
            {isLocodeResourceFile && (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: Object.entries(tableBatchLabels).map(([key, label]) => ({ key, label })),
                  onClick: ({ key }) => setBatchAction(key as TableBatchAction),
                }}
              >
                <TooltipButton
                  label="批量操作"
                  tooltipLabel="批量操作：设置当前视图中的表属性、字段属性，添加或删除字段"
                  className="canvas-chrome-button"
                  disabled={designLocked || preparingTableOperation || Boolean(tableOperation)}
                >
                  <ListChecks size={16} />
                </TooltipButton>
              </Dropdown>
            )}
            {isLocodeResourceFile && (
              <TooltipButton
                label="添加数据库 / 表"
                tooltipLabel="添加表到设计文件：选择数据库中的已有表，加入当前分组"
                className="canvas-chrome-button"
                disabled={designLocked || preparingTableOperation || Boolean(tableOperation)}
                onClick={() => setResourcePickerOpen(true)}
              >
                <FolderPlus size={16} />
              </TooltipButton>
            )}
          </div>
          {isLocodeResourceFile && (document.resources?.length ?? 0) > 1 && (
            <Dropdown
              trigger={['click']}
              menu={{
                selectable: true,
                selectedKeys: [activeDatabaseFilter],
                items: [
                  { key: '', label: '全部数据库' },
                  ...(document.resources ?? []).map((ref) => ({
                    key: ref.resourceId,
                    label: `${ref.resourceName}${ref.available === false ? '（不可用）' : ''}`,
                  })),
                ],
                onClick: ({ key }) => setDatabaseFilter(key),
              }}
            >
              <TooltipButton
                label="数据库筛选"
                tooltipLabel={`数据库筛选：${document.resources?.find((ref) => ref.resourceId === activeDatabaseFilter)?.resourceName ?? '全部数据库'}；筛选画布及当前视图的操作范围`}
                className={`canvas-chrome-button${activeDatabaseFilter ? ' canvas-chrome-button--active' : ''}`}
              >
                <Filter size={16} />
              </TooltipButton>
            </Dropdown>
          )}
          <div className="er-canvas__table-search" role="search">
            <Search size={15} aria-hidden="true" />
            <input
              className="er-canvas__table-search-input"
              aria-label="搜索表"
              placeholder="搜索表"
              value={tableSearchText}
              onChange={(event) => setTableSearchText(event.target.value)}
            />
            {isTableSearchActive ? (
              <span className="er-canvas__table-search-count">
                {tableSearchResultCount}/{tableSearchTotalCount}
              </span>
            ) : null}
            {isTableSearchActive ? (
              <button
                type="button"
                className="er-canvas__table-search-clear"
                aria-label="清空表搜索"
                onClick={() => setTableSearchText('')}
              >
                <X size={14} />
              </button>
            ) : null}
          </div>
          <div className="er-canvas__status">
            <span className="er-canvas__group-label" title={`当前分组：${selectedGroupName}`}>
              当前分组：{selectedGroupName}
            </span>
            {compareResult ? (
              <span className="er-canvas__pending-badge">
                {isLocodeResourceFile
                  ? `${activeDiffCount} 项元数据未对齐`
                  : `${activeDiffCount} 项差异 / ${pullPreviewCount} 项可同步 / ${pushPreviewCount} 项可发布`}
              </span>
            ) : null}
          </div>
          {canvasBusyStatus ? (
            <div className="er-canvas__busy-status" role="status" aria-live="polite">
              <LoaderCircle size={15} className="er-canvas__busy-status-icon" />
              <span className="er-canvas__busy-status-text">{canvasBusyStatus.message}</span>
              {canvasBusyStatus.progressText ? (
                <span className="er-canvas__busy-status-count">
                  {canvasBusyStatus.progressText}
                </span>
              ) : null}
              {canvasBusyStatus.progressPercent !== undefined ? (
                <span className="er-canvas__busy-progress" aria-hidden="true">
                  <span
                    className="er-canvas__busy-progress-fill"
                    style={{ width: `${canvasBusyStatus.progressPercent}%` }}
                  />
                </span>
              ) : null}
            </div>
          ) : null}
          <StatusLegendControl />
        </div>
      </div>

      <ErCanvasLoadStatus
        name={fallbackName}
        loading={
          deferDisplayNodes ||
          (resourceLoadState?.fileId === fileId && resourceLoadState.status === 'loading')
        }
        error={
          resourceLoadState?.fileId === fileId && resourceLoadState.status === 'error'
            ? resourceLoadState.message
            : undefined
        }
        hasContent={displayDocument.nodes.length > 0}
        empty={
          hasFileId &&
          !deferDisplayNodes &&
          displayDocument.nodes.length === 0 &&
          (Boolean(compareResult) || autoDiffFileIdsRef.current.has(fileId))
        }
        onRetry={() => {
          void (async () => {
            const token = beginCanvasBusy('重新加载数据库结构...');
            try {
              await hydrateResourceDraft({ force: true });
              autoDiffFileIdsRef.current.add(fileId);
            } finally {
              endCanvasBusy(token);
            }
          })();
        }}
      />
      <ReactFlow
        className="canvas-grid"
        nodes={canvasNodes}
        edges={interactiveEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        onDragOver={onDragOver}
        onDrop={onDrop}
        nodeTypes={ER_NODE_TYPES}
        edgeTypes={ER_EDGE_TYPES}
        onInit={(instance) => {
          reactFlowInstance.current = instance;
          requestAnimationFrame(() => {
            if (document.viewport) {
              const initialViewport = capInitialViewportZoom(document.viewport);
              void instance.setViewport(initialViewport, { duration: 0 });
              setViewportImmediately(initialViewport);
            } else if (visibleGraph.nodes.length > 0) {
              void instance.fitView({
                nodes: visibleGraph.nodes.map((node) => ({ id: node.id })),
                padding: 0.2,
                duration: 0,
                maxZoom: FIT_VIEW_MAX_ZOOM,
              });
              setViewportImmediately(instance.toObject().viewport);
            }
          });
        }}
        onNodeClick={(event, node) => {
          if (shouldIgnoreNodeSelection(event.target)) {
            return;
          }
          setSelectedRelationEdgeId(null);
          void focusTableNodeInVisibleArea(node.id, { select: true });
        }}
        onPaneClick={() => {
          updateSelectedNodeId(null);
          setSelectedRelationEdgeId(null);
        }}
        onEdgeClick={(event, edge) => {
          event.stopPropagation();
          updateSelectedNodeId(null);
          setSelectedRelationEdgeId((current) => (current === edge.id ? null : edge.id));
        }}
        onEdgeMouseEnter={(_, edge) => {
          if (!isCanvasInteractingRef.current) {
            setHoveredEdgeId(edge.id);
          }
        }}
        onEdgeMouseLeave={() => {
          if (!isCanvasInteractingRef.current) {
            setHoveredEdgeId(null);
          }
        }}
        onMove={(_, nextViewport) => {
          scheduleViewportUpdate(nextViewport);
        }}
        onMoveStart={(event) => {
          if (event) {
            cancelPendingTableFocus();
          }
          if (effectivePan) {
            isCanvasInteractingRef.current = true;
            setHoveredColumn(null);
            setHoveredEdgeId(null);
            setIsViewportPanning(true);
          }
        }}
        onMoveEnd={(_, nextViewport) => {
          isCanvasInteractingRef.current = isNodeDraggingRef.current;
          setIsViewportPanning(false);
          setViewportImmediately(nextViewport);
          if (isTableSearchActive) {
            return;
          }
          replaceDocument(
            {
              ...document,
              viewport: nextViewport,
            },
            { markDirty: false },
          );
        }}
        snapToGrid
        snapGrid={[16, 16]}
        deleteKeyCode={isTableSearchActive ? null : ['Backspace', 'Delete']}
        multiSelectionKeyCode="Shift"
        proOptions={{ hideAttribution: true }}
        nodesDraggable={!effectivePan}
        nodesConnectable={!isTableSearchActive}
        elementsSelectable={!effectivePan}
        selectionOnDrag={!effectivePan}
        selectNodesOnDrag={!effectivePan}
        panOnDrag={effectivePan ? [0, 1] : [1]}
        onlyRenderVisibleElements
      >
        <CanvasZoomHud
          onMinimapViewportChange={({ x, y }) => {
            const instance = reactFlowInstance.current;
            if (!instance) return;
            const zoom = instance.getZoom();
            const nextViewport = { x: -x * zoom, y: -y * zoom, zoom };
            void instance.setViewport(nextViewport, { duration: 0 });
            setViewportImmediately(nextViewport);
          }}
          className="nopan"
          scale={zoom}
          showMinimap
          menuOpen={showZoomMenu}
          menuRef={zoomMenuRef}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onToggleMenu={() => setShowZoomMenu((prev) => !prev)}
          onSelectScale={handleZoomTo}
          onFit={handleFitCurrentView}
          {...(minimapModel ? { minimapModel } : {})}
        />
      </ReactFlow>

      {isTableSearchActive && tableSearchResultCount === 0 ? (
        <div className="er-canvas__search-empty" role="status">
          没有匹配的表
        </div>
      ) : null}

      {pendingConnection && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.3)',
            zIndex: 1001,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
          onClick={() => setPendingConnection(null)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              background: 'var(--color-surface)',
              borderRadius: '8px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
              minWidth: '240px',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '15px' }}>选择关系类型</h3>
            <p style={{ margin: 0, fontSize: '12px', color: 'var(--color-text-muted)' }}>
              {pendingConnection.source} → {pendingConnection.target}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {(['1:1', '1:N', 'N:1', 'N:N'] as const).map((relationType) => (
                <button
                  key={relationType}
                  onClick={() => confirmConnection(relationType)}
                  style={{
                    padding: '10px',
                    border: '1px solid var(--color-border)',
                    borderRadius: '6px',
                    background: 'var(--color-surface-sunken)',
                    color: 'var(--color-text)',
                    cursor: 'pointer',
                    fontWeight: 600,
                    fontSize: '14px',
                  }}
                >
                  {relationType}
                </button>
              ))}
            </div>
            <button
              onClick={() => setPendingConnection(null)}
              style={{
                padding: '6px',
                background: 'transparent',
                border: 'none',
                color: 'var(--color-text-muted)',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {batchAction && compareResult && commandAccess && (
        <TableBatchPatchPanel
          action={batchAction}
          rows={buildTableOperationRows(compareResult, 'publish').filter((row) =>
            visibleGraphRef.current.nodes.some(
              (node) => tableOperationKey(node.data.tableName, node.data.resourceId) === row.key,
            ),
          )}
          execute={async (payload) => commandAccess.execute('locode.database.batchPatch', payload)}
          onClose={() => setBatchAction(undefined)}
          onWritten={async () => {
            await enqueueResourceDiffScan({ force: true, syncDocument: true, preserveView: true });
          }}
        />
      )}
      {resourcePickerOpen && commandAccess && (
        <DesignResourcePicker
          execute={commandAccess.execute}
          onClose={() => setResourcePickerOpen(false)}
          onAdd={(resource, names, bundle) => {
            replaceDocument(
              addDesignMembers(latestDocumentRef.current, resource, names, bundle, selectedGroupId),
            );
          }}
        />
      )}
      <Modal
        title="新建表结构草稿"
        open={newDraftTableModalOpen}
        okText="创建草稿"
        cancelText="取消"
        confirmLoading={isCreatingDraftTable}
        closable={!isCreatingDraftTable}
        maskClosable={!isCreatingDraftTable}
        okButtonProps={{
          disabled: Boolean(newDraftTableValidationError) || isCreatingDraftTable,
        }}
        onCancel={() => {
          if (isCreatingDraftTable) {
            return;
          }
          setNewDraftTableModalOpen(false);
          setNewDraftTableSubmitError(undefined);
        }}
        onOk={() => {
          void handleCreateDraftTableSubmit();
        }}
      >
        <div className="er-new-table-modal">
          <label className="er-new-table-modal__field">
            <span>数据库</span>
            <select
              className="er-new-table-modal__input"
              aria-label="新表所属数据库"
              value={newTableResourceId}
              onChange={(event) => setNewTableResourceId(event.target.value)}
            >
              <option value="">请选择数据库</option>
              {tableResourceOptions.map((resource) => (
                <option key={resource.serviceId} value={resource.serviceId}>
                  {resource.serviceName}
                </option>
              ))}
            </select>
          </label>
          <label className="er-new-table-modal__field">
            <span>表名</span>
            <input
              className="er-new-table-modal__input"
              value={newDraftTableForm.tableName}
              autoFocus
              autoComplete="off"
              placeholder="users"
              onChange={(event) => {
                setNewDraftTableSubmitError(undefined);
                setNewDraftTableForm((current) => ({
                  ...current,
                  tableName: event.target.value.toUpperCase(),
                }));
              }}
            />
          </label>
          <label className="er-new-table-modal__field">
            <span>中文名</span>
            <input
              className="er-new-table-modal__input"
              value={newDraftTableForm.tableLabelName}
              autoComplete="off"
              placeholder="用户表"
              onChange={(event) => {
                setNewDraftTableSubmitError(undefined);
                setNewDraftTableForm((current) => ({
                  ...current,
                  tableLabelName: event.target.value,
                }));
              }}
            />
          </label>
          <label className="er-new-table-modal__field er-new-table-modal__field--wide">
            <span>备注</span>
            <textarea
              className="er-new-table-modal__textarea"
              value={newDraftTableForm.tableComment}
              placeholder="可选"
              onChange={(event) => {
                setNewDraftTableSubmitError(undefined);
                setNewDraftTableForm((current) => ({
                  ...current,
                  tableComment: event.target.value,
                }));
              }}
            />
          </label>
          <label className="er-new-table-modal__checkbox">
            <input
              type="checkbox"
              checked={newDraftTableForm.withPrimaryKey}
              onChange={(event) => {
                setNewDraftTableSubmitError(undefined);
                setNewDraftTableForm((current) => ({
                  ...current,
                  withPrimaryKey: event.target.checked,
                }));
              }}
            />
            <span>自动生成主键字段 ID</span>
          </label>
          {newDraftTableVisibleError ? (
            <div className="er-new-table-modal__error">{newDraftTableVisibleError}</div>
          ) : null}
        </div>
      </Modal>

      {tableOperation && (
        <TableOperationPanel
          {...tableOperation}
          relationPublish={
            tableOperation.operation === 'publish' && commandAccess
              ? {
                  rows: buildRelationPublishRows(
                    document,
                    compareResult?.metadataSnapshot.tables ?? [],
                  ),
                  onPublish: async (row) => {
                    tableOperation.service.assertReady();
                    return publishRelation(row, operationIdentity);
                  },
                  onPublished: (edgeId, relation) =>
                    acceptPublishedRelation(edgeId, relation, operationIdentity),
                }
              : undefined
          }
          onClose={() => setTableOperation(null)}
        />
      )}

      {selectedRelationEdge && selectedRelationParent && selectedRelationChild && (
        <RelationManager
          key={`${fileId}:${selectedRelationEdge.id}`}
          edge={selectedRelationEdge}
          parent={selectedRelationParent}
          child={selectedRelationChild}
          readOnly={designLocked}
          initialHeight={tableDrawerHeight}
          onHeightChange={handleTableDrawerHeightChange}
          onClose={() => setSelectedRelationEdgeId(null)}
          publishDisabledReason={
            buildRelationPublishRows(document, compareResult?.metadataSnapshot.tables ?? []).find(
              (row) => row.edge.id === selectedRelationEdge.id,
            )?.disabledReason
          }
          onPublish={
            isLocodeResourceFile && commandAccess
              ? async () => {
                  const row = buildRelationPublishRows(
                    latestDocumentRef.current,
                    compareResultRef.current?.metadataSnapshot.tables ?? [],
                  ).find((item) => item.edge.id === selectedRelationEdge.id);
                  if (!row) throw new Error('关联已移除，请重新选择关联');
                  const relation = await publishRelation(row, operationIdentity);
                  acceptPublishedRelation(row.edge.id, relation, operationIdentity);
                }
              : undefined
          }
          onSave={(values) =>
            replaceDocument(
              updateDocumentRelation(latestDocumentRef.current, selectedRelationEdge.id, values),
            )
          }
        />
      )}

      {selectedNode ? (
        <TableManager
          key={`${fileId}:${selectedNode.id}`}
          editSession={editSessions?.acquire(
            fileId,
            selectedNode.data.resourceId ?? document.locodeResource?.serviceId ?? '',
            selectedNode.data.tableName,
            document.protectionScope,
          )}
          documentNode={selectedDocumentNode}
          displayNode={selectedNode}
          readOnly={
            designLocked ||
            Boolean(selectedNode.data.isReadonly) ||
            (isLocodeResourceFile && !selectedCompareTable)
          }
          missingDraftActions={
            isSelectedOrphanReference
              ? {
                  creating: isCreatingMissingDraft,
                  disabled: designLocked || !commandAccess,
                  error:
                    missingDraftCreation?.nodeId === selectedNode.id
                      ? missingDraftCreation.error
                      : undefined,
                  createDisabledReason: hasSelectedPhysicalTable
                    ? '物理表已存在，请使用已有的同步或反向工程流程。'
                    : selectedDocumentNode?.data.tableType !== undefined &&
                        selectedDocumentNode.data.tableType !== 'T'
                      ? '该引用不是普通表，不能直接创建表结构草稿。'
                      : undefined,
                  onCreate: handleCreateMissingDraft,
                  onRemove: handleRemoveOrphanReference,
                }
              : undefined
          }
          tableDataMode={isLocodeResourceFile ? 'remote' : 'mock'}
          tableDataResult={selectedTableData}
          tableDataLoading={selectedTableDataLoading}
          tableDataError={selectedTableDataError}
          hasRemoteTableDataSource={Boolean(selectedMetadataTableId) || selectedTableDataLoading}
          tableDataUnavailableReason={selectedTableDataError ?? selectedDataSource.reason}
          tableDataActions={selectedTableDataActions}
          metadataColumns={selectedMetadataTable?.columns}
          tableProperties={selectedTableProperties}
          resourceName={
            document.resources?.find((item) => item.resourceId === selectedNode.data.resourceId)
              ?.resourceName ??
            document.locodeResource?.serviceName ??
            selectedNode.data.resourceId ??
            ''
          }
          resourceOptions={tableResourceOptions}
          canEditTableIdentity={selectedNode.data.publishStatus === 'N' && !selectedMetadataTableId}
          onSaveProperties={isLocodeResourceFile ? handleSaveTableProperties : undefined}
          onConfigureMetadataColumn={
            selectedMetadataTableId ? handleConfigureMetadataColumn : undefined
          }
          onRefreshTableData={isLocodeResourceFile ? refreshSelectedTableData : undefined}
          onTableDataTabActiveChange={isLocodeResourceFile ? setSelectedTableDataActive : undefined}
          showMetadataSyncAction={canSyncSelectedNodeMetadata}
          initialHeight={tableDrawerHeight}
          onHeightChange={handleTableDrawerHeightChange}
          onClose={() => updateSelectedNodeId(null)}
          onUpdateColumns={handleUpdateColumns}
          onUpdateTableName={handleUpdateTableName}
          fieldTypeLabels={fieldTypeLabels}
          onSaveColumns={handleSaveColumns}
          onEditStateChange={reportTableEditState}
          onDataLeaveGuardChange={registerDataLeaveGuard}
          canSaveColumns={!isLocodeResourceFile || Boolean(selectedCompareTable?.draftTableId)}
          saveDisabledReason={
            isLocodeResourceFile && !selectedCompareTable?.draftTableId
              ? '当前表没有表结构草稿，请先同步到元数据或创建草稿表。'
              : undefined
          }
          onPublishTable={() =>
            executePush(selectedNode.data.tableName, selectedNode.data.resourceId)
          }
          canPublishTable={canPublishSelectedTable}
          isPublishingTable={publishingTableName === selectedNode.data.tableName}
          publishDisabledReason={selectedTablePublishDisabledReason}
          {...(canSyncSelectedNodeMetadata
            ? {
                onSyncMetadata: () => {
                  void executeMetadataSync(
                    selectedNode.data.tableName,
                    selectedNode.data.resourceId,
                  );
                },
              }
            : {})}
        />
      ) : null}
    </div>
  );
}
