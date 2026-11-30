import { createPortal } from 'react-dom';
import type {
  FSTreeNode,
  DocType,
  FileContent,
  RecycleFileMetadata,
  RecycleFileTarget,
  SharedFileTreeInspectionResult,
  SharedFileTreeSyncMode,
  WorkspaceSyncDetails,
} from '@shenbi/editor-core';
import { toWorkspaceRelativePath } from '@shenbi/editor-core';
import { useTranslation } from '@shenbi/i18n';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  CloudCog,
  CloudDownload,
  CloudUpload,
  Copy,
  FilePlus,
  Filter,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GitMerge,
  Loader2,
  LocateFixed,
  Pencil,
  RefreshCw,
  RotateCcw,
  Skull,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CREATABLE_TYPES,
  FILTERABLE_TYPES,
  getExplorerEntry,
  getExplorerTypeOrder,
  getFileColor,
  getFileIcon,
  nodeMatchesExplorerEntry,
  type ExplorerTypeEntry,
} from './explorer-type-registry';
import { supportsFileReferences, type FileReferenceReport } from './file-references';
import { FloatingTooltip, TooltipButton } from './FloatingTooltip';
import {
  ReferencesDialog,
  type FileReferenceRequestTarget,
  type ReferencesDialogState,
} from './ReferencesDialog';
import './i18n';
import { ApiTaskTypeBadge } from './ApiTaskTypeBadge';
import {
  WorkspaceReconciliationDialog,
  type WorkspaceReconciliationProps,
} from './WorkspaceReconciliationDialog';
import { LocalConflictFileDialog } from './LocalConflictFileDialog';
import { SyncConflictList, type ConflictResolver } from './SyncConflictList';

export type FileExplorerOpenTrigger = 'singleClick' | 'doubleClick' | 'manual';
export type FileExplorerTreeLoadState = 'loading' | 'ready' | 'error';

/**
 * Node metadata passed alongside open / database callbacks so host code can
 * route special file types (e.g. `db` table-design documents) without another
 * tree lookup. `remoteId` is only present when the tree node itself carries it.
 */
export interface FileExplorerOpenNodeInfo {
  fileId: string;
  fileName?: string | undefined;
  filePath?: string | undefined;
  docType?: DocType | undefined;
  remoteId?: string | undefined;
}

function toOpenNodeInfo(node: {
  id: string;
  name: string;
  path: string;
  docType?: DocType | undefined;
}): FileExplorerOpenNodeInfo {
  const remoteId = (node as { remoteId?: unknown }).remoteId;
  return {
    fileId: node.id,
    fileName: node.name,
    filePath: node.path,
    ...(node.docType ? { docType: node.docType } : {}),
    ...(typeof remoteId === 'string' && remoteId ? { remoteId } : {}),
  };
}

export interface FileExplorerProps {
  modelBackend?: PluginBackendService | undefined;
  tree: FSTreeNode[];
  treeLoadState?: FileExplorerTreeLoadState | undefined;
  activeFileId: string | undefined;
  readOnly?: boolean | undefined;
  visibleDocTypes?: readonly DocType[] | undefined;
  emptyText?: string | undefined;
  renderNodeMeta?: ((node: FSTreeNode) => React.ReactNode) | undefined;
  toolbarExtra?: React.ReactNode;
  fileOpenTrigger?: FileExplorerOpenTrigger | undefined;
  onVisibleFileOrderChange?: ((fileIds: string[]) => void) | undefined;
  recycleBin?: FileExplorerRecycleBinProps | undefined;
  dirtyFileIds?: Set<string> | undefined;
  savingFileIds?: Set<string> | undefined;
  problemCountByFileId?: Record<string, number> | undefined;
  statusText?: string | undefined;
  canSaveActiveFile?: boolean | undefined;
  onSaveActiveFile?: (() => void) | undefined;
  initialExpandedIds?: string[] | undefined;
  initialFocusedId?: string | undefined;
  onExpandedIdsChange?: ((expandedIds: string[]) => void) | undefined;
  onFocusedIdChange?: ((focusedId: string | undefined) => void) | undefined;
  onSelectFile?: ((fileId: string) => void) | undefined;
  onOpenFile: (fileId: string, node?: FileExplorerOpenNodeInfo) => void;
  onCreateFile: (
    parentId: string | null,
    name: string,
    docType: DocType,
    content?: Record<string, unknown>,
  ) => void;
  onCreateDirectory: (parentId: string | null, name: string) => void;
  onDeleteNode: (nodeId: string) => void | Promise<void>;
  onDeleteNodes?: ((nodeIds: string[]) => void | Promise<void>) | undefined;
  onRenameNode: (nodeId: string, newName: string) => void;
  onRefresh: () => void;
  onMoveNode?:
    | ((
        nodeId: string,
        newParentId: string | null,
        afterNodeId: string | null,
      ) => void | Promise<void>)
    | undefined;
  onCopyNode?:
    | ((nodeId: string, targetParentId: string | null) => void | Promise<void>)
    | undefined;
  sharedFileTreeInspection?: SharedFileTreeInspectionResult | undefined;
  sharedFileTreeInspectionLoading?: boolean | undefined;
  sharedFileTreeInspectionError?: string | undefined;
  onInspectSharedFileTree?: (() => Promise<SharedFileTreeInspectionResult | undefined>) | undefined;
  onSyncSharedFileTree?: ((mode: SharedFileTreeSyncMode) => void | Promise<void>) | undefined;
  onClearLocalDatabases?: (() => void | Promise<void>) | undefined;
  recoveryWorkspaceId?: string | undefined;
  recoveryApplicationName?: string | undefined;
  onInspectRemoteFiles?: WorkspaceReconciliationProps['onInspectRemoteFiles'];
  onRecoverRemoteFiles?: WorkspaceReconciliationProps['onRecoverRemoteFiles'];
  onReadLocalConflictFile?: ((conflictId: string) => Promise<FileContent>) | undefined;
  workspaceSyncDetails?: WorkspaceSyncDetails | undefined;
  workspaceSyncLoading?: boolean | undefined;
  workspaceSyncError?: string | undefined;
  onRefreshWorkspaceSync?: (() => Promise<WorkspaceSyncDetails | undefined>) | undefined;
  onRetrySyncOperation?: ((operationId: string) => Promise<void>) | undefined;
  onDiscardSyncOperation?: ((operationId: string) => Promise<void>) | undefined;
  onOpenSyncRecovery?: ((fileId?: string) => void) | undefined;
  onResolveWorkspaceConflict?: ConflictResolver | undefined;
  confirmDelete?: ((message: string) => boolean | Promise<boolean>) | undefined;
  /**
   * 「引用来源」：提供时，右键菜单对 page/mobile/api/flow 文件展示定位入口，
   * 宿主负责调用 collectFileReferences 扫描并返回报告。
   */
  onLocateReferences?:
    | ((target: FileReferenceRequestTarget) => Promise<FileReferenceReport>)
    | undefined;
  /** 查找当前文件直接调用的接口。 */
  onLocateApiReferences?:
    | ((target: FileReferenceRequestTarget) => Promise<FileReferenceReport>)
    | undefined;
  onLocatePageReferences?:
    | ((target: FileReferenceRequestTarget) => Promise<FileReferenceReport>)
    | undefined;
  onLocateFlowReferences?:
    | ((target: FileReferenceRequestTarget) => Promise<FileReferenceReport>)
    | undefined;
  dialogPortal?: React.ReactNode;
}

export interface FileExplorerRecycleBinProps {
  files: RecycleFileMetadata[];
  loading?: boolean | undefined;
  error?: string | undefined;
  onRefresh?: (() => void | Promise<void>) | undefined;
  onRestore?: ((targets: RecycleFileTarget[]) => void | Promise<void>) | undefined;
  onDelete?: ((targets: RecycleFileTarget[]) => void | Promise<void>) | undefined;
  onClear?: (() => void | Promise<void>) | undefined;
}

type ExplorerNodeKind = 'normal' | 'recycle-root' | 'recycle-file' | 'recycle-status';
type RecycleStatusKind = 'loading' | 'empty' | 'error';

interface ExplorerTreeNode extends FSTreeNode {
  explorerKind?: ExplorerNodeKind | undefined;
  recycleTarget?: RecycleFileTarget | undefined;
  recycleStatus?: RecycleStatusKind | undefined;
  children?: ExplorerTreeNode[] | undefined;
}

type VisibleTreeRow =
  | { kind: 'node'; node: ExplorerTreeNode; depth: number }
  | { kind: 'empty-directory'; parentId: string; depth: number };

type SelectionKind = 'normal' | 'recycle';

const RECYCLE_ROOT_ID = '__locode_recycle_bin__';
const SHARED_FILE_TREE_SYNC_DROPDOWN_WIDTH = 453;
const RECYCLE_STATUS_PREFIX = `${RECYCLE_ROOT_ID}:status:`;

function getExplorerNodeKind(node: ExplorerTreeNode | null | undefined): ExplorerNodeKind {
  return node?.explorerKind ?? 'normal';
}

function isRecycleNode(node: ExplorerTreeNode | null | undefined): boolean {
  return getExplorerNodeKind(node).startsWith('recycle-');
}

/** Design files use the normal VFS lifecycle; connection management is independent. */
function isViewOnlyDatabaseNode(_node: ExplorerTreeNode | null | undefined): boolean {
  return false;
}

function isSelectableNodeKind(kind: ExplorerNodeKind): boolean {
  return kind === 'normal' || kind === 'recycle-file';
}

function getSelectionKind(node: ExplorerTreeNode): SelectionKind | undefined {
  const kind = getExplorerNodeKind(node);
  if (kind === 'normal') {
    return 'normal';
  }
  if (kind === 'recycle-file') {
    return 'recycle';
  }
  return undefined;
}

function getRecycleNodeId(file: RecycleFileTarget): string {
  return `${RECYCLE_ROOT_ID}:${file.docType}:${encodeURIComponent(file.id)}`;
}

function RecycleBinIcon({
  size = 18,
  className,
  style,
}: {
  size?: number | string;
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M7.9 3.9h8.2l1.15 2.7H6.75L7.9 3.9Z"
        fill="#dbeafe"
        stroke="#2563eb"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M6.55 7.15h10.9l-.95 12.35c-.05.72-.65 1.27-1.37 1.27H8.87c-.72 0-1.32-.55-1.37-1.27L6.55 7.15Z"
        fill="#bfdbfe"
        stroke="#1d4ed8"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M8.2 7.2h7.6l-.68 11.55H8.88L8.2 7.2Z" fill="#eff6ff" opacity="0.72" />
      <path
        d="m10.22 10.9 1.02-1.78 1.05 1.78"
        stroke="#16a34a"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.23 9.12c1.2-.18 2.38.42 2.96 1.48"
        stroke="#16a34a"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="m15.24 13.15 1.04 1.77h-2.04"
        stroke="#16a34a"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.28 14.92c-.72.97-1.98 1.38-3.13 1.04"
        stroke="#16a34a"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="M9.62 14.92H7.58l1.04-1.77"
        stroke="#16a34a"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.58 14.92a3.17 3.17 0 0 1 .44-3.11"
        stroke="#16a34a"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
    </svg>
  );
}

type DropZone = 'before' | 'after' | 'inside';

interface DragState {
  dragNodeId: string;
  targetNodeId: string | null;
  zone: DropZone;
}

interface CreatingState {
  parentId: string | null;
  type: 'file' | 'directory';
  docType?: DocType | undefined;
}

interface DirectoryActionState {
  mode: 'move' | 'copy';
  nodeIds: string[];
  requestedCount: number;
  sourceName: string;
  selectedParentId: string | null;
}

interface DirectoryPickerOption {
  id: string | null;
  name: string;
  depth: number;
}

type FileExplorerFilterType = 'all' | (string & {});
type FileExplorerSortBy = 'name' | 'type' | 'updatedAt';

const SORT_FIELDS: { key: FileExplorerSortBy; labelKey: string; labelZh: string }[] = [
  { key: 'name', labelKey: 'sort.name', labelZh: '文件名' },
  { key: 'type', labelKey: 'sort.type', labelZh: '类型' },
  { key: 'updatedAt', labelKey: 'sort.time', labelZh: '修改时间' },
];

// ─── File type definitions ───────────────────────────────────────────────────
// All file-type menu/filter/icon metadata now lives in explorer-type-registry.ts.

// db files are visible in the tree again; locode database draft snapshots
// (`__db_resource__*`) are hidden upstream by synced-vfs
// (isLocodeDatabaseSnapshotFileName) before the tree reaches this plugin.
const HIDDEN_EXPLORER_DOC_TYPES = new Set<DocType>();

function filterHiddenExplorerNodes(
  nodes: FSTreeNode[],
  visibleDocTypes?: ReadonlySet<DocType> | undefined,
): FSTreeNode[] {
  return nodes.flatMap((node) => {
    if (node.type === 'directory') {
      const rawChildren = node.children ?? [];
      const visibleChildren = filterHiddenExplorerNodes(rawChildren, visibleDocTypes);
      if (visibleDocTypes && visibleChildren.length === 0) {
        return [];
      }
      return [{ ...node, ...(node.children ? { children: visibleChildren } : {}) }];
    }

    if (node.docType && HIDDEN_EXPLORER_DOC_TYPES.has(node.docType)) {
      return [];
    }
    if (visibleDocTypes && (!node.docType || !visibleDocTypes.has(node.docType))) {
      return [];
    }

    return [node];
  });
}

function sortRecycleFiles(
  files: RecycleFileMetadata[],
  sortBy: FileExplorerSortBy,
  sortOrder: 'asc' | 'desc',
): RecycleFileMetadata[] {
  return [...files].sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'name') {
      cmp = a.name.localeCompare(b.name);
    } else if (sortBy === 'type') {
      cmp = getExplorerTypeOrder(a.docType) - getExplorerTypeOrder(b.docType);
      if (cmp === 0) cmp = a.name.localeCompare(b.name);
    } else {
      cmp = (a.updatedAt ?? 0) - (b.updatedAt ?? 0);
      if (cmp === 0) cmp = a.name.localeCompare(b.name);
    }
    return sortOrder === 'asc' ? cmp : -cmp;
  });
}

// Reusable context menu item with inline hover
function MenuItemBtn({
  children,
  onClick,
  danger,
  disabled,
  checked,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean | undefined;
  checked?: boolean | undefined;
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      role={checked === undefined ? undefined : 'menuitemradio'}
      aria-checked={checked}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex',
        width: '100%',
        alignItems: 'center',
        gap: 8,
        padding: '5px 12px',
        fontSize: 12,
        border: 'none',
        cursor: disabled ? 'default' : 'pointer',
        textAlign: 'left',
        opacity: disabled ? 0.5 : 1,
        color: disabled
          ? 'var(--color-text-secondary)'
          : hover
            ? 'var(--color-text-primary)'
            : danger
              ? 'var(--color-danger)'
              : 'var(--color-text-secondary)',
        background: hover ? 'var(--color-hover-bg)' : 'transparent',
        transition: 'background 0.1s, color 0.1s',
        whiteSpace: 'nowrap',
      }}
    >
      {children}
    </button>
  );
}

function DocTypeDropdown({
  top,
  left,
  onSelect,
  onClose,
}: {
  top: number;
  left: number;
  onSelect: (entry: ExplorerTypeEntry) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useTranslation('pluginFiles');

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    // Delay so that the opening click doesn't immediately close the dropdown
    const raf = requestAnimationFrame(() => {
      document.addEventListener('mousedown', handleClick);
    });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [onClose]);

  const translateEntry = (entry: ExplorerTypeEntry) => {
    const resolved = t(entry.labelKey);
    return resolved === entry.labelKey ? entry.labelZh : resolved;
  };

  return (
    <div
      ref={ref}
      style={{
        position: 'fixed',
        zIndex: 2000,
        minWidth: 160,
        borderRadius: 5,
        border: '1px solid var(--color-border-ide)',
        background: 'var(--color-bg-panel)',
        padding: '4px 0',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        top,
        left,
      }}
    >
      {CREATABLE_TYPES.map((entry) => (
        <MenuItemBtn
          key={entry.key}
          onClick={() => {
            onSelect(entry);
            onClose();
          }}
        >
          <entry.icon size={16} style={{ color: entry.color, flexShrink: 0, minWidth: 24 }} />
          <span>{translateEntry(entry)}</span>
        </MenuItemBtn>
      ))}
    </div>
  );
}

// ─── View filter dropdown ─────────────────────────────────────────────────────

function FilterDropdown({
  top,
  left,
  filterType,
  setFilterType,
  visibleDocTypes,
  onClose,
  t,
}: {
  top: number;
  left: number;
  filterType: FileExplorerFilterType;
  setFilterType: (ft: FileExplorerFilterType) => void;
  visibleDocTypes?: ReadonlySet<FileExplorerFilterType> | undefined;
  onClose: () => void;
  t: (key: string, _def: string) => string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const raf = requestAnimationFrame(() => {
      document.addEventListener('mousedown', handleClick);
    });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      style={{
        position: 'fixed',
        zIndex: 50,
        minWidth: 160,
        borderRadius: 5,
        border: '1px solid var(--color-border-ide)',
        background: 'var(--color-bg-panel)',
        padding: '4px 0',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        top,
        left,
      }}
    >
      <div
        style={{
          padding: '4px 12px',
          fontSize: 10,
          fontWeight: 600,
          color: 'var(--text-secondary)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        }}
      >
        {t('filter.view', '视图过滤')}
      </div>
      <MenuItemBtn
        onClick={() => {
          setFilterType('all');
        }}
      >
        <span style={{ width: 14 }}>
          {filterType === 'all' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span style={{ width: 14 }} />
        <span>{t('filter.all', '全部')}</span>
      </MenuItemBtn>
      {FILTERABLE_TYPES.filter((entry) => !visibleDocTypes || visibleDocTypes.has(entry.key)).map(
        (entry) => (
          <MenuItemBtn
            key={entry.key}
            onClick={() => {
              setFilterType(entry.key);
            }}
          >
            <span style={{ width: 14 }}>
              {filterType === entry.key && <Check size={14} color="var(--color-primary)" />}
            </span>
            <entry.icon size={16} style={{ color: entry.color, flexShrink: 0 }} />
            <span>{t(entry.labelKey, entry.labelZh)}</span>
          </MenuItemBtn>
        ),
      )}
    </div>
  );
}

function SortDropdown({
  top,
  left,
  sortBy,
  sortOrder,
  onSelect,
  onClose,
  triggerRef,
  t,
}: {
  top: number;
  left: number;
  sortBy: FileExplorerSortBy;
  sortOrder: 'asc' | 'desc';
  onSelect: (field: FileExplorerSortBy) => void;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  t: (key: string, fallback: string) => string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !triggerRef.current?.contains(target)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, triggerRef]);

  const DirectionIcon = sortOrder === 'asc' ? ArrowUp : ArrowDown;
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={t('sort.field', '文件排序')}
      style={{
        position: 'fixed',
        zIndex: 50,
        minWidth: 180,
        borderRadius: 5,
        border: '1px solid var(--color-border-ide)',
        background: 'var(--color-bg-panel)',
        padding: '4px 0',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        top,
        left,
      }}
    >
      {SORT_FIELDS.map((field) => (
        <MenuItemBtn
          key={field.key}
          checked={sortBy === field.key}
          onClick={() => onSelect(field.key)}
        >
          <span style={{ width: 14 }}>
            {sortBy === field.key && <Check size={14} color="var(--color-primary)" />}
          </span>
          <span>{t(field.labelKey, field.labelZh)}</span>
          {sortBy === field.key && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 2, marginLeft: 'auto' }}>
              <DirectionIcon size={14} />
              {sortOrder === 'asc' ? t('sort.asc', '升序') : t('sort.desc', '降序')}
            </span>
          )}
        </MenuItemBtn>
      ))}
      <div
        style={{ padding: '4px 12px', maxWidth: 200, fontSize: 10, color: 'var(--text-secondary)' }}
      >
        {t('sort.hint', '选择新字段升序排列，再次选择当前字段切换升降序。')}
      </div>
    </div>
  );
}

function SharedFileTreeSyncDropdown({
  tree,
  top,
  left,
  syncing,
  inspection,
  inspectionLoading,
  inspectionError,
  workspaceSyncDetails,
  workspaceSyncLoading,
  workspaceSyncError,
  onRefreshWorkspaceSync,
  onRetrySyncOperation,
  onDiscardSyncOperation,
  onResolveWorkspaceConflict,
  onOpenSyncRecovery,
  confirmAction,
  onSelect,
  onRecoverFiles,
  onViewLocalConflict,
  onClearLocalDatabases,
  onClose,
  triggerRef,
  t,
}: {
  tree: FSTreeNode[];
  top: number;
  left: number;
  syncing: boolean;
  inspection?: SharedFileTreeInspectionResult | undefined;
  inspectionLoading?: boolean | undefined;
  inspectionError?: string | undefined;
  workspaceSyncDetails?: WorkspaceSyncDetails | undefined;
  workspaceSyncLoading?: boolean | undefined;
  workspaceSyncError?: string | undefined;
  onRefreshWorkspaceSync?: (() => Promise<WorkspaceSyncDetails | undefined>) | undefined;
  onRetrySyncOperation?: ((operationId: string) => Promise<void>) | undefined;
  onDiscardSyncOperation?: ((operationId: string) => Promise<void>) | undefined;
  onOpenSyncRecovery?: ((fileId?: string) => void) | undefined;
  onResolveWorkspaceConflict?: ConflictResolver | undefined;
  confirmAction?: ((message: string) => boolean | Promise<boolean>) | undefined;
  onSelect?: ((mode: SharedFileTreeSyncMode) => void) | undefined;
  onRecoverFiles: () => void;
  onViewLocalConflict?: ((conflictId: string) => void) | undefined;
  onClearLocalDatabases?: (() => void | Promise<void>) | undefined;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  t: (key: string, _def: string, values?: Record<string, string | number>) => string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [syncActionId, setSyncActionId] = useState<string | undefined>();
  const [conflictsBusy, setConflictsBusy] = useState(false);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        !conflictsBusy &&
        ref.current &&
        !ref.current.contains(e.target as Node) &&
        !triggerRef.current?.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !conflictsBusy) {
        onClose();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClick);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, conflictsBusy, triggerRef]);

  const items: Array<{
    mode: SharedFileTreeSyncMode;
    icon: LucideIcon;
    label: string;
  }> = [
    {
      mode: 'merge',
      icon: GitMerge,
      label: t('sync.merge', '合并同步'),
    },
    {
      mode: 'pullManifest',
      icon: CloudDownload,
      label: t('sync.pullManifest', '从 Manifest 同步'),
    },
    {
      mode: 'pushLocal',
      icon: CloudUpload,
      label: t('sync.pushLocal', '同步到 Manifest'),
    },
  ];
  const diffRows = inspection
    ? [
        {
          key: 'localOnly',
          label: t('sync.diffLocalOnly', 'VFS 独有'),
          count: inspection.localOnly.length,
          items: inspection.localOnly,
        },
        {
          key: 'manifestOnly',
          label: t('sync.diffManifestOnly', 'Manifest 独有'),
          count: inspection.manifestOnly.length,
          items: inspection.manifestOnly,
        },
        {
          key: 'metadataDifferent',
          label: t('sync.diffMetadataDifferent', '元数据不同'),
          count: inspection.metadataDifferent.length,
          items: inspection.metadataDifferent,
        },
        {
          key: 'skippedLocal',
          label: t('sync.diffSkippedLocal', '跳过本地草稿'),
          count: inspection.skippedLocal.length,
          items: inspection.skippedLocal,
        },
        {
          key: 'tombstones',
          label: t('sync.diffTombstones', '删除记录'),
          count: inspection.tombstones.length,
          items: inspection.tombstones,
        },
      ]
    : [];
  const totalDiffCount = diffRows.reduce((sum, row) => sum + row.count, 0);
  const previewNames = (items: SharedFileTreeInspectionResult['localOnly']) =>
    items
      .slice(0, 2)
      .map((item) => item.name)
      .join('、');

  const runSyncAction = async (id: string, action: () => Promise<void>) => {
    if (syncActionId || conflictsBusy) return;
    setSyncActionId(id);
    try {
      await action();
      await onRefreshWorkspaceSync?.();
    } catch {
      // The host reports the actionable error.
    } finally {
      setSyncActionId(undefined);
    }
  };

  const failedOperations =
    workspaceSyncDetails?.operations.filter((operation) => operation.state === 'failed') ?? [];
  const syncSummary = workspaceSyncDetails?.summary;
  const blocker = syncSummary?.blocked;
  const blockerShownInFailedOperation = failedOperations.some(
    (operation) => operation.id === blocker?.operationId && operation.lastError === blocker.message,
  );
  const fileIssues = workspaceSyncDetails?.fileIssues ?? [];
  const blockerShownInFileIssues = Boolean(
    blocker?.fileIds?.length &&
    blocker.fileIds.every((fileId) =>
      fileIssues.some(
        (issue) =>
          issue.fileId === fileId &&
          issue.code === blocker.code &&
          issue.message === blocker.message,
      ),
    ),
  );
  const fileNames = new Map<string, string>();
  const remainingNodes = [...tree];
  while (remainingNodes.length) {
    const node = remainingNodes.pop()!;
    fileNames.set(node.id, node.name);
    if (node.children) remainingNodes.push(...node.children);
  }

  return (
    <div
      ref={ref}
      style={{
        position: 'fixed',
        zIndex: 2000,
        width: SHARED_FILE_TREE_SYNC_DROPDOWN_WIDTH,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: `calc(100dvh - ${top + 12}px)`,
        overflowY: 'auto',
        borderRadius: 5,
        border: '1px solid var(--color-border-ide)',
        background: 'var(--color-bg-panel)',
        padding: '6px 0',
        boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        top,
        left: Math.max(
          12,
          Math.min(left, window.innerWidth - SHARED_FILE_TREE_SYNC_DROPDOWN_WIDTH - 12),
        ),
      }}
    >
      {onRefreshWorkspaceSync || onOpenSyncRecovery ? (
        <div
          style={{
            padding: '7px 10px 8px',
            borderBottom: '1px solid var(--color-border-ide)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-primary)' }}>
              {t('sync.centerTitle', '后台同步状态')}
            </span>
            {onRefreshWorkspaceSync && (
              <button
                type="button"
                disabled={workspaceSyncLoading || conflictsBusy}
                onClick={() => void onRefreshWorkspaceSync().catch(() => undefined)}
                style={{ border: 0, background: 'transparent', color: 'var(--color-primary)' }}
              >
                {workspaceSyncLoading ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <RefreshCw size={12} />
                )}
              </button>
            )}
          </div>
          {workspaceSyncError ? (
            <div style={{ fontSize: 12, color: 'var(--color-danger)' }}>{workspaceSyncError}</div>
          ) : syncSummary ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 11 }}>
              <span>
                {t('sync.pending', '待同步')} {syncSummary.pending}
              </span>
              <span>
                {t('sync.syncing', '同步中')} {syncSummary.syncing}
              </span>
              <span style={{ color: syncSummary.failed ? 'var(--color-danger)' : undefined }}>
                {t('sync.failed', '失败')} {syncSummary.failed}
              </span>
              <span style={{ color: syncSummary.conflicts ? 'var(--color-danger)' : undefined }}>
                {t('sync.conflicts', '冲突')} {syncSummary.conflicts}
              </span>
              <span
                style={{ color: syncSummary.recoveryRequired ? 'var(--color-danger)' : undefined }}
              >
                {t('sync.recoveryRequired', '需处理文件')} {syncSummary.recoveryRequired ?? 0}
              </span>
              <span>
                {syncSummary.online ? t('sync.online', '在线') : t('sync.offline', '离线')}
              </span>
            </div>
          ) : (
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
              {t('sync.statusUnavailable', '尚未读取同步状态')}
            </div>
          )}
          {onOpenSyncRecovery ? (
            <button
              type="button"
              onClick={() => {
                onOpenSyncRecovery();
                onClose();
              }}
            >
              {t('sync.openRecovery', '同步问题与本机备份')}
            </button>
          ) : null}
          {syncSummary?.blocked && !blockerShownInFailedOperation && !blockerShownInFileIssues ? (
            <div role="alert" style={{ fontSize: 12, color: 'var(--color-danger)' }}>
              {syncSummary.blocked.message}
            </div>
          ) : null}
          {!workspaceSyncError && !syncSummary?.blocked && syncSummary?.lastError ? (
            <div style={{ fontSize: 11, color: 'var(--color-danger)' }}>
              {syncSummary.lastError}
            </div>
          ) : null}
          {fileIssues.length > 0 ? (
            <div
              aria-label={t('sync.fileIssues', '需要恢复的文件')}
              style={{ maxHeight: 176, overflowY: 'auto', display: 'grid', gap: 6 }}
            >
              {fileIssues.map((issue) => (
                <div key={issue.fileId} style={{ fontSize: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span>{issue.fileName || fileNames.get(issue.fileId) || issue.fileId}</span>
                    {onOpenSyncRecovery ? (
                      <button
                        type="button"
                        disabled={Boolean(syncActionId) || conflictsBusy || syncing}
                        onClick={() => {
                          onOpenSyncRecovery(issue.fileId);
                          onClose();
                        }}
                        aria-label={t('sync.recoverFile', '处理 {{name}} 的同步问题', {
                          name: issue.fileName || fileNames.get(issue.fileId) || issue.fileId,
                        })}
                      >
                        {t('sync.handleIssue', '处理')}
                      </button>
                    ) : null}
                  </div>
                  <div style={{ color: 'var(--color-danger)' }}>{issue.message}</div>
                </div>
              ))}
            </div>
          ) : null}
          {failedOperations.map((operation) => (
            <div
              key={operation.id}
              style={{ padding: '5px 0', borderTop: '1px solid var(--color-border-ide)' }}
            >
              <div
                title={operation.lastError}
                style={{ fontSize: 11, color: 'var(--color-danger)' }}
              >
                {operation.lastError ?? t('sync.operationFailed', '同步任务失败')}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 4 }}>
                <button
                  type="button"
                  disabled={!onRetrySyncOperation || Boolean(syncActionId) || conflictsBusy}
                  onClick={() =>
                    void runSyncAction(`retry:${operation.id}`, () =>
                      onRetrySyncOperation!(operation.id),
                    )
                  }
                >
                  {t('sync.retry', '重试')}
                </button>
                <button
                  type="button"
                  disabled={!onDiscardSyncOperation || Boolean(syncActionId) || conflictsBusy}
                  onClick={() =>
                    void (async () => {
                      const confirmed = await confirmAction?.(
                        t(
                          'sync.confirmDiscard',
                          '放弃该同步任务？本地文件会保留并标记为同步错误。',
                        ),
                      );
                      if (confirmed === false) return;
                      await runSyncAction(`discard:${operation.id}`, () =>
                        onDiscardSyncOperation!(operation.id),
                      );
                    })()
                  }
                >
                  {t('sync.discard', '放弃')}
                </button>
              </div>
            </div>
          ))}
          <SyncConflictList
            conflicts={workspaceSyncDetails?.conflicts ?? []}
            tree={tree}
            disabled={Boolean(syncActionId) || syncing}
            onResolve={onResolveWorkspaceConflict}
            onRefresh={onRefreshWorkspaceSync}
            onCompare={
              onOpenSyncRecovery
                ? (fileId) => {
                    onOpenSyncRecovery(fileId);
                    onClose();
                  }
                : undefined
            }
            onViewLocal={
              onViewLocalConflict
                ? (id) => {
                    onViewLocalConflict(id);
                    onClose();
                  }
                : undefined
            }
            confirmAction={confirmAction}
            onBusyChange={setConflictsBusy}
          />
        </div>
      ) : null}
      <div
        style={{
          padding: '6px 10px 8px',
          borderBottom: '1px solid var(--color-border-ide)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--color-text-primary)',
          }}
        >
          <span>{t('sync.diffTitle', 'VFS / Manifest 差异')}</span>
          {inspectionLoading ? (
            <Loader2 size={12} className="animate-spin" />
          ) : inspection ? (
            <span style={{ color: 'var(--color-text-secondary)', fontWeight: 400 }}>
              {t('sync.diffTotal', '共 {{count}} 项', { count: totalDiffCount })}
            </span>
          ) : null}
        </div>
        {inspectionError ? (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-danger)' }}>
            {t('sync.diffLoadFailed', '差异加载失败')}: {inspectionError}
          </div>
        ) : inspectionLoading && !inspection ? (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>
            {t('sync.diffLoading', '正在读取差异...')}
          </div>
        ) : inspection ? (
          totalDiffCount === 0 ? (
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>
              {t('sync.diffClean', '两边暂未发现差异')}
            </div>
          ) : (
            <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
              {diffRows
                .filter((row) => row.count > 0)
                .map((row) => (
                  <div
                    key={row.key}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '88px 32px minmax(0, 1fr)',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    <span>{row.label}</span>
                    <span style={{ color: 'var(--color-text-primary)', fontWeight: 600 }}>
                      {row.count}
                    </span>
                    <span
                      title={row.items.map((item) => item.detail ?? item.name).join('\n')}
                      style={{
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {previewNames(row.items)}
                      {row.count > 2 ? ` +${row.count - 2}` : ''}
                    </span>
                  </div>
                ))}
            </div>
          )
        ) : (
          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>
            {t('sync.diffUnavailable', '暂无差异检查结果')}
          </div>
        )}
      </div>

      {items.map((item) => (
        <MenuItemBtn
          key={item.mode}
          disabled={!onSelect || syncing || conflictsBusy}
          onClick={() => {
            onSelect?.(item.mode);
            onClose();
          }}
        >
          <item.icon size={14} style={{ color: 'var(--color-text-secondary)' }} />
          <span title={t(`sync.${item.mode}Hint`, '')}>
            {item.label}
            <small style={{ display: 'block', whiteSpace: 'normal', opacity: 0.75 }}>
              {t(`sync.${item.mode}Hint`, '')}
            </small>
          </span>
        </MenuItemBtn>
      ))}
      <MenuItemBtn
        disabled={!onSelect || syncing || conflictsBusy}
        onClick={() => {
          onRecoverFiles();
          onClose();
        }}
      >
        <CloudDownload size={14} style={{ color: 'var(--color-text-secondary)' }} />
        <span>{t('reconciliation.title', '检查目录与后台一致性')}</span>
      </MenuItemBtn>
      {onClearLocalDatabases ? (
        <>
          <div
            role="separator"
            style={{ height: 1, margin: '4px 0', background: 'var(--color-border-ide)' }}
          />
          <MenuItemBtn
            danger
            disabled={syncing || conflictsBusy || Boolean(syncActionId)}
            onClick={() => {
              onClose();
              void onClearLocalDatabases();
            }}
          >
            <Skull size={14} style={{ color: 'var(--color-danger)' }} />
            <span>{t('sync.clearLocalDatabases', '清除本地数据库')}</span>
          </MenuItemBtn>
        </>
      ) : null}
    </div>
  );
}

// ─── Inline create input ──────────────────────────────────────────────────────

function InlineCreateInput({
  depth,
  type,
  docType,
  onCommit,
  onCancel,
  modelBackend,
}: {
  depth: number;
  type: 'file' | 'directory';
  docType?: DocType | undefined;
  onCommit: (name: string, content?: Record<string, unknown>) => void;
  onCancel: () => void;
  modelBackend?: PluginBackendService | undefined;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const committedRef = useRef(false);
  const [moduleId, setModuleId] = useState('');
  const [modules, setModules] = useState<Array<{ moduleId: string; moduleName: string }>>([]);
  const [moduleError, setModuleError] = useState('');
  const [loadedBackend, setLoadedBackend] = useState<PluginBackendService>();
  const [loadedApplication, setLoadedApplication] = useState('');
  const [reload, setReload] = useState(0);
  const applicationId = modelBackend?.applicationId;
  const onlineModel = docType === 'ontology' && Boolean(modelBackend);
  const { t } = useTranslation('pluginFiles');
  const moduleErrorMessages: Record<string, string> = {
    applicationNotReady: t('model.applicationNotReady'),
    invalidList: t('model.invalidList'),
    noModules: t('model.noModules'),
    duplicateModule: t('model.duplicateModule'),
    duplicateCommon: t('model.duplicateCommon'),
    failed: t('model.failed'),
  };
  const manualModuleIdTooLong =
    docType === 'ontology' && !onlineModel && moduleId.trim().length > 16;
  const moduleReady =
    !manualModuleIdTooLong &&
    (!onlineModel ||
      (loadedBackend === modelBackend &&
        loadedApplication === applicationId &&
        modules.some((item) => item.moduleId === moduleId)));
  const moduleNameCounts = new Map<string, number>();
  for (const item of modules)
    moduleNameCounts.set(item.moduleName, (moduleNameCounts.get(item.moduleName) ?? 0) + 1);

  useEffect(() => {
    if (!onlineModel || !modelBackend) return;
    let cancelled = false;
    setLoadedBackend(undefined);
    setModules([]);
    setModuleId('');
    setModuleError('');
    if (!applicationId) {
      setModuleError('applicationNotReady');
      return;
    }
    modelBackend
      .request<unknown>(`/app/module/list/${encodeURIComponent(applicationId)}`)
      .then((payload) => {
        if (cancelled) return;
        if (!Array.isArray(payload)) throw new Error('invalidList');
        const list = payload.filter(
          (item): item is { moduleId: string; moduleName: string; moduleType?: string } =>
            item &&
            typeof item === 'object' &&
            item.applicationId === applicationId &&
            typeof item.moduleId === 'string' &&
            item.moduleId.trim() &&
            typeof item.moduleName === 'string' &&
            item.moduleName.trim(),
        );
        if (!list.length) throw new Error('noModules');
        if (new Set(list.map((item) => item.moduleId)).size !== list.length)
          throw new Error('duplicateModule');
        const common = list.filter((item) => item.moduleType === 'C');
        if (common.length > 1) throw new Error('duplicateCommon');
        setModules(list);
        setModuleId(common[0]?.moduleId ?? '');
        setLoadedBackend(modelBackend);
        setLoadedApplication(applicationId);
      })
      .catch((error: unknown) => {
        if (!cancelled) setModuleError(error instanceof Error ? error.message : 'failed');
      });
    return () => {
      cancelled = true;
    };
  }, [onlineModel, modelBackend, applicationId, reload]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const commit = () => {
    if (committedRef.current || !moduleReady) return;
    committedRef.current = true;
    if (value.trim()) {
      onCommit(
        value.trim(),
        docType === 'ontology' ? { scope: { moduleId: moduleId.trim() } } : undefined,
      );
    } else {
      onCancel();
    }
  };

  const Icon = type === 'directory' ? Folder : getFileIcon(docType);
  const iconColorValue = type === 'directory' ? '#e8c17a' : getFileColor(docType);

  return (
    <div
      className="relative flex flex-wrap items-center gap-[3px] px-2 text-[13px]"
      style={{ paddingLeft: `${depth * 16 + 8}px` }}
    >
      {Array.from({ length: depth }, (_, i) => (
        <span
          key={i}
          className="absolute top-0 bottom-0 w-px bg-[var(--border-ide)] opacity-40"
          style={{ left: `${i * 16 + 16}px` }}
        />
      ))}
      <Icon size={16} style={{ flexShrink: 0, color: iconColorValue }} />
      <input
        ref={inputRef}
        className="flex-1 min-w-0 outline-none"
        style={{
          height: 20,
          borderRadius: 2,
          border: '1px solid var(--color-primary)',
          background: 'var(--color-bg-panel)',
          padding: '0 4px',
          fontSize: 12,
          color: 'var(--color-text-primary)',
        }}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            committedRef.current = true;
            onCancel();
          }
        }}
        onBlur={docType === 'ontology' ? undefined : commit}
      />
      {docType === 'ontology' && (
        <div className="flex w-full flex-col gap-1 py-1">
          {onlineModel ? (
            <>
              <select
                aria-label={t('model.moduleScope')}
                className="min-w-0 border rounded bg-transparent px-1"
                disabled={loadedBackend !== modelBackend}
                value={moduleId}
                onChange={(event) => setModuleId(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commit();
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    onCancel();
                  }
                }}
              >
                <option value="" disabled>
                  {moduleError
                    ? t('model.failed')
                    : loadedBackend === modelBackend
                      ? t('model.select')
                      : t('model.loading')}
                </option>
                {modules.map((item) => (
                  <option key={item.moduleId} value={item.moduleId} title={item.moduleId}>
                    {item.moduleName}
                    {moduleNameCounts.get(item.moduleName)! > 1 ? `（${item.moduleId}）` : ''}
                  </option>
                ))}
              </select>
              {moduleError && (
                <div role="alert">
                  {moduleErrorMessages[moduleError] ?? moduleError}{' '}
                  <button onClick={() => setReload((value) => value + 1)}>
                    {t('model.retry')}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <input
                aria-label={t('model.moduleScope')}
                placeholder={t('model.offlineModule')}
                className="min-w-0 border rounded bg-transparent px-1"
                maxLength={16}
                value={moduleId}
                onChange={(event) => setModuleId(event.target.value)}
              />
              {manualModuleIdTooLong && <div role="alert">{t('manualModuleIdTooLong')}</div>}
            </>
          )}
          <span className="text-xs text-text-secondary">{t('model.scopeHint')}</span>
          <div className="flex gap-2">
            <button onClick={commit} disabled={!moduleReady}>
              {t('model.create')}
            </button>
            <button onClick={onCancel}>{t('model.cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tree node item ───────────────────────────────────────────────────────────

interface TreeNodeItemProps {
  modelBackend?: PluginBackendService | undefined;
  node: ExplorerTreeNode;
  depth: number;
  activeFileId: string | undefined;
  focusedId: string | undefined;
  dirtyFileIds: Set<string> | undefined;
  savingFileIds: Set<string> | undefined;
  problemCountByFileId?: Record<string, number> | undefined;
  renderNodeMeta?: ((node: FSTreeNode) => React.ReactNode) | undefined;
  expandedIds: Set<string>;
  selectedIds: Set<string>;
  renamingId: string | undefined;
  creating: CreatingState | null;
  fileOpenTrigger: FileExplorerOpenTrigger;
  onToggleExpand: (id: string) => void;
  onOpenFile: (fileId: string, node?: FileExplorerOpenNodeInfo) => void;
  onStartRename: (id: string) => void;
  onCommitRename: (id: string, newName: string) => void;
  onCancelRename: () => void;
  onContextMenu: (event: React.MouseEvent, node: ExplorerTreeNode) => void;
  onCommitCreate: (name: string, content?: Record<string, unknown>) => void;
  onCancelCreate: () => void;
  onClickNode: (event: React.MouseEvent, node: ExplorerTreeNode) => boolean;
  dragState: DragState | null;
  readOnly?: boolean | undefined;
  onDragStart?: ((e: React.DragEvent, nodeId: string) => void) | undefined;
  onDragOver?:
    | ((e: React.DragEvent, node: ExplorerTreeNode, isExpanded: boolean) => void)
    | undefined;
  onDragLeave?: ((e: React.DragEvent) => void) | undefined;
  onDrop?: ((e: React.DragEvent, node: ExplorerTreeNode, isExpanded: boolean) => void) | undefined;
  onDragEnd?: ((e: React.DragEvent) => void) | undefined;
  renderChildren?: boolean | undefined;
}

function TreeNodeItem({
  modelBackend,
  node,
  depth,
  activeFileId,
  focusedId,
  dirtyFileIds,
  savingFileIds,
  problemCountByFileId,
  renderNodeMeta,
  expandedIds,
  selectedIds,
  renamingId,
  creating,
  fileOpenTrigger,
  onToggleExpand,
  onOpenFile,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onContextMenu,
  onCommitCreate,
  onCancelCreate,
  onClickNode,
  dragState,
  readOnly,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  renderChildren = true,
}: TreeNodeItemProps) {
  const { t } = useTranslation('pluginFiles');
  const explorerKind = getExplorerNodeKind(node);
  const isRecycleRoot = explorerKind === 'recycle-root';
  const isRecycleFile = explorerKind === 'recycle-file';
  const isRecycleStatus = explorerKind === 'recycle-status';
  const isDir = node.type === 'directory';
  const isExpanded = expandedIds.has(node.id);
  const isActive = !isRecycleNode(node) && node.id === activeFileId;
  const isFocused = node.id === focusedId;
  const isSelected = selectedIds.has(node.id);
  const descendantHas = (
    ids: Set<string> | undefined,
    current: FSTreeNode = node,
    excludeSaving = false,
  ): boolean =>
    Boolean(ids?.size) &&
    (current.type === 'file'
      ? Boolean(ids?.has(current.id) && !(excludeSaving && savingFileIds?.has(current.id)))
      : Boolean(current.children?.some((child) => descendantHas(ids, child, excludeSaving))));
  const isDirty = !isRecycleNode(node) && descendantHas(dirtyFileIds, node, isDir);
  const isSaving = !isRecycleNode(node) && descendantHas(savingFileIds);
  const problemCount = !isRecycleNode(node) && !isDir ? (problemCountByFileId?.[node.id] ?? 0) : 0;
  const hasProblems = problemCount > 0;
  const nodeMeta = !isRecycleNode(node) ? renderNodeMeta?.(node) : null;
  const isRenaming = renamingId === node.id;
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [renameValue, setRenameValue] = useState(node.name);
  const committedRef = useRef(false);

  const showCreateInput = isDir && isExpanded && creating?.parentId === node.id;

  useEffect(() => {
    if ((isActive || isFocused) && rowRef.current) {
      rowRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isActive, isFocused]);

  useEffect(() => {
    if (isRenaming) {
      setRenameValue(node.name);
      committedRef.current = false;
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }
  }, [isRenaming, node.name]);

  const handleClick = (event: React.MouseEvent) => {
    if (isRecycleStatus) {
      return;
    }
    const shouldOpenOrToggle = onClickNode(event, node);
    if (!shouldOpenOrToggle) {
      return;
    }
    if (isDir) {
      onToggleExpand(node.id);
    } else if (!isRecycleFile && fileOpenTrigger === 'singleClick') {
      onOpenFile(node.id, toOpenNodeInfo(node));
    }
  };

  const handleDoubleClick = () => {
    if (!isDir && !isRecycleFile && fileOpenTrigger === 'doubleClick') {
      onOpenFile(node.id, toOpenNodeInfo(node));
      return;
    }
  };

  const commitOrCancel = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    if (renameValue.trim() && renameValue.trim() !== node.name) {
      onCommitRename(node.id, renameValue.trim());
    } else {
      onCancelRename();
    }
  };

  const handleRenameKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitOrCancel();
    } else if (event.key === 'Escape') {
      committedRef.current = true;
      onCancelRename();
    }
  };

  const Icon = isRecycleRoot
    ? RecycleBinIcon
    : isRecycleStatus
      ? node.recycleStatus === 'loading'
        ? Loader2
        : null
      : isDir
        ? isExpanded
          ? FolderOpen
          : Folder
        : getFileIcon(node.docType);
  const Chevron = isDir ? (isExpanded ? ChevronDown : ChevronRight) : null;

  const isDragSource = dragState?.dragNodeId === node.id;
  const dropZone = dragState?.targetNodeId === node.id ? dragState.zone : null;

  // Row hover state
  const [rowHover, setRowHover] = useState(false);

  // VS Code row style
  const rowBgColor =
    dropZone === 'inside'
      ? 'var(--color-hover-bg)'
      : isSelected || isActive
        ? 'var(--color-active-bg)'
        : rowHover && !isDragSource
          ? 'var(--color-hover-bg)'
          : 'transparent';

  const textColor = hasProblems
    ? '#ef4444'
    : isRecycleStatus
      ? 'var(--text-secondary)'
      : isRecycleRoot
        ? 'var(--text-primary)'
        : isActive
          ? 'var(--text-primary)'
          : isDirty
            ? 'var(--text-primary)'
            : 'var(--text-secondary)';

  return (
    <>
      <div
        ref={rowRef}
        className={`relative flex select-none items-center ${isRecycleStatus ? 'cursor-default' : 'cursor-pointer'}`}
        style={{
          height: 22,
          fontSize: 13,
          paddingLeft: depth * 16 + 4,
          background: rowBgColor,
          color: textColor,
          opacity: isRecycleStatus ? 0.65 : isDragSource ? 0.4 : 1,
          outline: isFocused && !isActive ? '1px solid var(--color-primary-bg)' : 'none',
          outlineOffset: -1,
          transition: 'background 0.1s',
        }}
        draggable={
          !readOnly &&
          !isRenaming &&
          !!onDragStart &&
          !isRecycleNode(node) &&
          !isViewOnlyDatabaseNode(node)
        }
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => {
          if (readOnly) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (!readOnly && !isRecycleStatus) {
            onContextMenu(e, node);
          }
        }}
        data-selected={isSelected ? 'true' : undefined}
        data-node-id={node.id}
        onMouseEnter={() => setRowHover(true)}
        onMouseLeave={() => setRowHover(false)}
        onDragStart={(e) => onDragStart?.(e, node.id)}
        onDragOver={(e) => onDragOver?.(e, node, isExpanded)}
        onDragLeave={(e) => onDragLeave?.(e)}
        onDrop={(e) => onDrop?.(e, node, isExpanded)}
        onDragEnd={(e) => onDragEnd?.(e)}
      >
        {dropZone === 'before' && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              height: 2,
              background: 'var(--color-primary)',
              marginLeft: depth * 16 + 4,
              pointerEvents: 'none',
            }}
          />
        )}
        {dropZone === 'after' && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 2,
              background: 'var(--color-primary)',
              marginLeft: depth * 16 + 4,
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Indent guide lines */}
        {Array.from({ length: depth }, (_, i) => (
          <span
            key={i}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: 1,
              left: i * 16 + 16,
              background: 'var(--border-ide)',
              opacity: rowHover ? 0.6 : 0,
              transition: 'opacity 0.15s',
            }}
          />
        ))}

        {/* Chevron */}
        {Chevron ? (
          <Chevron
            size={16}
            className="shrink-0 text-[var(--text-secondary)] opacity-60"
            style={{ marginLeft: 2 }}
          />
        ) : (
          <span className="w-[16px] shrink-0" />
        )}

        {!isDir && node.docType === 'api' ? (
          <ApiTaskTypeBadge taskType={node.apiTaskType} />
        ) : Icon ? (
          <Icon
            size={isRecycleRoot ? 18 : 16}
            className={
              isRecycleStatus && node.recycleStatus === 'loading' ? 'animate-spin' : undefined
            }
            style={{
              marginRight: 6,
              flexShrink: 0,
              color: isRecycleRoot
                ? undefined
                : isDir
                  ? isExpanded
                    ? '#dcb67a'
                    : '#e8c17a'
                  : getFileColor(node.docType),
            }}
          />
        ) : null}

        {/* Name / rename input */}
        {isRenaming ? (
          <input
            ref={inputRef}
            className="flex-1 min-w-0 outline-none"
            style={{
              height: 16,
              borderRadius: 2,
              border: '1px solid var(--color-primary)',
              background: 'var(--color-bg-panel)',
              padding: '0 4px',
              fontSize: 12,
              color: 'var(--color-text-primary)',
            }}
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={handleRenameKeyDown}
            onBlur={() => commitOrCancel()}
          />
        ) : (
          <span className="flex min-w-0 flex-1 items-center truncate gap-1.5" title={node.name}>
            <span className={`min-w-0 truncate ${isDirty && !isDir ? 'italic' : ''}`}>
              {node.name}
            </span>
            {hasProblems ? (
              <span
                className="inline-flex h-[15px] min-w-[15px] shrink-0 items-center justify-center rounded-full border border-red-500/40 bg-red-500/20 px-1 text-[10px] text-red-500"
                title={t('diagnostics.errorCount', { count: problemCount })}
              >
                {problemCount > 99 ? '99+' : problemCount}
              </span>
            ) : null}
            {isSaving ? (
              <span
                className="inline-flex shrink-0 items-center"
                data-testid={isDir ? 'folder-saving-indicator' : 'file-explorer-saving-indicator'}
                title={t('status.savingShort')}
              >
                {isDir ? (
                  <span className="block h-[8px] w-[8px] rounded-full bg-primary" />
                ) : (
                  <Loader2 size={11} className="animate-spin text-primary" />
                )}
              </span>
            ) : isDirty && !isDir ? (
              <span
                className="block h-[8px] w-[8px] shrink-0 rounded-full bg-[var(--text-secondary)] opacity-80"
                title={t('status.unsavedShort')}
              />
            ) : null}
            {isDir && isDirty ? (
              <span
                className="block h-[8px] w-[8px] shrink-0 rounded-full bg-[var(--text-secondary)] opacity-80"
                title={t('status.unsavedShort')}
              />
            ) : null}
            {nodeMeta ? (
              <span className="inline-flex shrink-0 items-center">{nodeMeta}</span>
            ) : null}
          </span>
        )}

        {/* Hover action buttons */}
        {!readOnly && !isRenaming && isDir && !isRecycleRoot && rowHover && (
          <span className="ml-auto flex items-center gap-0.5 px-1">
            <FloatingTooltip label={t('toolbar.newFile')}>
              {(triggerProps) => (
                <span
                  {...triggerProps}
                  style={{
                    display: 'flex',
                    height: 18,
                    width: 18,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 4,
                    cursor: 'pointer',
                    color: 'var(--text-secondary)',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onContextMenu(e as unknown as React.MouseEvent, node);
                  }}
                >
                  <FolderPlus size={13} />
                </span>
              )}
            </FloatingTooltip>
          </span>
        )}
      </div>

      {isDir && isExpanded && (
        <>
          {renderChildren &&
            node.children?.map((child) => (
              <TreeNodeItem
                key={child.id}
                modelBackend={modelBackend}
                node={child}
                depth={depth + 1}
                activeFileId={activeFileId}
                focusedId={focusedId}
                dirtyFileIds={dirtyFileIds}
                savingFileIds={savingFileIds}
                problemCountByFileId={problemCountByFileId}
                renderNodeMeta={renderNodeMeta}
                expandedIds={expandedIds}
                selectedIds={selectedIds}
                renamingId={renamingId}
                creating={creating}
                fileOpenTrigger={fileOpenTrigger}
                onToggleExpand={onToggleExpand}
                onOpenFile={onOpenFile}
                onStartRename={onStartRename}
                onCommitRename={onCommitRename}
                onCancelRename={onCancelRename}
                onContextMenu={onContextMenu}
                onCommitCreate={onCommitCreate}
                onCancelCreate={onCancelCreate}
                onClickNode={onClickNode}
                dragState={dragState}
                readOnly={readOnly}
                onDragStart={onDragStart}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                onDragEnd={onDragEnd}
              />
            ))}
          {showCreateInput && (
            <InlineCreateInput
              modelBackend={modelBackend}
              depth={depth + 1}
              type={creating.type}
              docType={creating.docType}
              onCommit={onCommitCreate}
              onCancel={onCancelCreate}
            />
          )}
        </>
      )}
    </>
  );
}

// ─── Context menu ─────────────────────────────────────────────────────────────

interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
  node: ExplorerTreeNode | null;
  targetParentId: string | null;
  selectedNodeIds: string[];
  recycleContext?: 'root' | 'items' | undefined;
  selectedRecycleTargets?: RecycleFileTarget[] | undefined;
}

type ClipboardCopyTarget = 'path' | 'fileId';
interface ClipboardCopyResult {
  target: ClipboardCopyTarget;
  status: 'copied' | 'failed' | 'unsupported';
}

function DirectoryPickerDialog({
  mode,
  sourceName,
  options,
  selectedParentId,
  onSelect,
  onConfirm,
  onCancel,
}: {
  mode: 'move' | 'copy';
  sourceName: string;
  options: DirectoryPickerOption[];
  selectedParentId: string | null;
  onSelect: (parentId: string | null) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation('pluginFiles');
  const title = mode === 'move' ? t('dialog.moveTitle') : t('dialog.copyTitle');
  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(15,23,42,0.28)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width: 360,
          maxWidth: 'calc(100vw - 32px)',
          maxHeight: 'calc(100vh - 72px)',
          borderRadius: 6,
          border: '1px solid var(--color-border-ide)',
          background: 'var(--color-bg-panel)',
          boxShadow: '0 18px 48px rgba(15,23,42,0.28)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            padding: '12px 14px 8px',
            borderBottom: '1px solid var(--color-border-ide)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)' }}>
            {title}
          </div>
          <div
            title={sourceName}
            style={{
              marginTop: 4,
              fontSize: 12,
              color: 'var(--color-text-secondary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {sourceName}
          </div>
        </div>
        <div style={{ padding: 8, overflow: 'auto' }}>
          {options.map((option) => {
            const selected = option.id === selectedParentId;
            return (
              <button
                key={option.id ?? '__root__'}
                type="button"
                onClick={() => onSelect(option.id)}
                style={{
                  width: '100%',
                  minHeight: 28,
                  padding: `4px 8px 4px ${8 + option.depth * 16}px`,
                  border: 0,
                  borderRadius: 4,
                  background: selected ? 'var(--color-hover-bg)' : 'transparent',
                  color: selected ? 'var(--color-primary)' : 'var(--color-text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <Folder size={14} style={{ flex: '0 0 auto' }} />
                <span
                  style={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {option.name}
                </span>
              </button>
            );
          })}
        </div>
        <div
          style={{
            padding: 10,
            borderTop: '1px solid var(--color-border-ide)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
          }}
        >
          <button
            type="button"
            onClick={onCancel}
            style={{
              height: 28,
              padding: '0 12px',
              borderRadius: 4,
              border: '1px solid var(--color-border-ide)',
              background: 'var(--color-bg-panel)',
              color: 'var(--color-text-primary)',
              fontSize: 12,
            }}
          >
            {t('dialog.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              height: 28,
              padding: '0 12px',
              borderRadius: 4,
              border: '1px solid var(--color-primary)',
              background: 'var(--color-primary)',
              color: '#fff',
              fontSize: 12,
            }}
          >
            {t('dialog.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Toolbar icon button ──────────────────────────────────────────────────────

function ToolbarBtn({
  icon: Icon,
  title,
  onClick,
  disabled,
  isActive,
  badge,
  buttonRef,
  expanded,
}: {
  icon: LucideIcon;
  title: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement> | undefined;
  disabled?: boolean | undefined;
  isActive?: boolean | undefined;
  badge?: number | undefined;
  buttonRef?: React.Ref<HTMLButtonElement> | undefined;
  expanded?: boolean | undefined;
}) {
  const [hover, setHover] = useState(false);
  return (
    <TooltipButton
      ref={buttonRef}
      label={title}
      aria-expanded={expanded}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={`
        relative flex h-[22px] w-[22px] items-center justify-center rounded border-0 transition-all
        ${isActive && !disabled ? 'bg-[var(--color-hover-bg)] text-[var(--color-primary)]' : ''}
        ${!isActive && hover && !disabled ? 'bg-[var(--color-hover-bg)] text-[var(--color-text-primary)]' : ''}
        ${!hover && !isActive && !disabled ? 'text-[var(--color-text-secondary)]' : ''}
        ${disabled ? 'opacity-30' : ''}
      `}
    >
      <Icon size={15} />
      {badge && badge > 0 ? (
        <span
          style={{
            position: 'absolute',
            top: -4,
            right: -5,
            minWidth: 13,
            height: 13,
            borderRadius: 7,
            padding: '0 3px',
            background: 'var(--color-danger, #dc2626)',
            color: '#fff',
            fontSize: 9,
            lineHeight: '13px',
            fontWeight: 700,
          }}
        >
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </TooltipButton>
  );
}

// ─── Context Menu Panel with state-based submenu ────────────────────────────

function ContextMenuPanel({
  contextMenu,
  closeContextMenu,
  startCreating,
  startRename,
  openDirectoryAction,
  canMoveNode,
  canCopyNode,
  onCopyText,
  handleDeleteNodes,
  handleRestoreRecycleNodes,
  handleRefreshRecycleBin,
  handleClearRecycleBin,
  startLocateReferences,
  startLocatePageReferences,
  startLocateFlowReferences,
  startLocateApiReferences,
}: {
  contextMenu: ContextMenuState;
  closeContextMenu: () => void;
  startCreating: (
    parentId: string | null,
    type: 'file' | 'directory',
    entry?: ExplorerTypeEntry | undefined,
  ) => void;
  startRename: (id: string) => void;
  openDirectoryAction: (mode: 'move' | 'copy', nodeIds: string[]) => void;
  canMoveNode: boolean;
  canCopyNode: boolean;
  onCopyText: (value: string, target: ClipboardCopyTarget) => Promise<void>;
  handleDeleteNodes: (ids: string[]) => void | Promise<void>;
  handleRestoreRecycleNodes: (targets: RecycleFileTarget[]) => void;
  handleRefreshRecycleBin: () => void;
  handleClearRecycleBin: () => void;
  startLocateReferences?: ((target: FileReferenceRequestTarget) => void) | undefined;
  startLocatePageReferences?: ((target: FileReferenceRequestTarget) => void) | undefined;
  startLocateFlowReferences?: ((target: FileReferenceRequestTarget) => void) | undefined;
  startLocateApiReferences?: ((target: FileReferenceRequestTarget) => void) | undefined;
}) {
  const { t } = useTranslation('pluginFiles');
  const PageIcon = getFileIcon('page');
  const ApiIcon = getFileIcon('api');
  const FlowIcon = getFileIcon('flow');
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const submenuTimer = useRef<number | undefined>(undefined);
  const panelRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: contextMenu.x, y: contextMenu.y });
  const [submenuPosition, setSubmenuPosition] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const place = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      const x = Math.max(8, Math.min(contextMenu.x, window.innerWidth - rect.width - 8));
      const y = Math.max(8, Math.min(contextMenu.y, window.innerHeight - rect.height - 8));
      setPosition({ x, y });
      const submenu = submenuRef.current?.getBoundingClientRect();
      if (submenu) {
        const right = x + rect.width - 4;
        setSubmenuPosition({
          x: Math.max(
            8,
            Math.min(
              right + submenu.width <= window.innerWidth - 8 ? right : x - submenu.width + 4,
              window.innerWidth - submenu.width - 8,
            ),
          ),
          y: Math.max(8, Math.min(y + 4, window.innerHeight - submenu.height - 8)),
        });
      }
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [contextMenu.x, contextMenu.y, submenuOpen]);
  useEffect(() => () => clearTimeout(submenuTimer.current), []);

  const openSubmenu = () => {
    clearTimeout(submenuTimer.current);
    setSubmenuOpen(true);
  };
  const closeSubmenu = () => {
    submenuTimer.current = window.setTimeout(() => setSubmenuOpen(false), 300);
  };
  const keepSubmenu = () => {
    clearTimeout(submenuTimer.current);
  };

  const panelStyle: React.CSSProperties = {
    position: 'fixed',
    zIndex: 50,
    minWidth: 200,
    borderRadius: 5,
    border: '1px solid var(--color-border-ide)',
    background: 'var(--color-bg-panel)',
    padding: '4px 0',
    boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
    left: position.x,
    top: position.y,
    maxHeight: 'calc(100vh - 16px)',
    overflowY: 'auto',
  };

  const subStyle: React.CSSProperties = {
    position: 'fixed',
    zIndex: 2001,
    left: submenuPosition.x,
    top: submenuPosition.y,
    maxHeight: 'calc(100vh - 16px)',
    overflowY: 'auto',
    minWidth: 200,
    borderRadius: 5,
    border: '1px solid var(--color-border-ide)',
    background: 'var(--color-bg-panel)',
    padding: '4px 0',
    boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
  };

  if (contextMenu.recycleContext === 'root') {
    return (
      <div
        ref={panelRef}
        data-testid="file-context-menu"
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <MenuItemBtn
          onClick={() => {
            closeContextMenu();
            handleRefreshRecycleBin();
          }}
        >
          <RefreshCw size={14} style={{ color: 'var(--color-text-secondary)' }} />
          <span>{t('recycleBin.refresh')}</span>
        </MenuItemBtn>
        <MenuItemBtn
          danger
          onClick={() => {
            closeContextMenu();
            handleClearRecycleBin();
          }}
        >
          <Trash2 size={14} />
          <span>{t('recycleBin.clear')}</span>
        </MenuItemBtn>
      </div>
    );
  }

  if (contextMenu.recycleContext === 'items') {
    const targets = contextMenu.selectedRecycleTargets ?? [];
    return (
      <div
        ref={panelRef}
        data-testid="file-context-menu"
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <MenuItemBtn
          onClick={() => {
            closeContextMenu();
            handleRestoreRecycleNodes(targets);
          }}
        >
          <RotateCcw size={14} style={{ color: 'var(--color-text-secondary)' }} />
          <span>
            {targets.length > 1
              ? t('recycleBin.restoreMultiple', { count: targets.length })
              : t('recycleBin.restore')}
          </span>
        </MenuItemBtn>
        <MenuItemBtn
          danger
          onClick={() => {
            closeContextMenu();
            void handleDeleteNodes(contextMenu.selectedNodeIds);
          }}
        >
          <Trash2 size={14} />
          <span>
            {targets.length > 1
              ? t('recycleBin.deleteMultiple', { count: targets.length })
              : t('recycleBin.delete')}
          </span>
        </MenuItemBtn>
      </div>
    );
  }

  return (
    <div
      ref={panelRef}
      data-testid="file-context-menu"
      style={panelStyle}
      onClick={(e) => e.stopPropagation()}
    >
      {/* New File -> submenu */}
      <div style={{ position: 'relative' }} onMouseEnter={openSubmenu} onMouseLeave={closeSubmenu}>
        <MenuItemBtn>
          <FilePlus size={14} style={{ color: 'var(--color-text-secondary)' }} />
          <span style={{ flex: 1 }}>{t('menu.newFile')}</span>
          <ChevronRight size={14} style={{ color: 'var(--color-text-secondary)' }} />
        </MenuItemBtn>
        {submenuOpen && (
          <div
            ref={submenuRef}
            style={subStyle}
            onMouseEnter={keepSubmenu}
            onMouseLeave={closeSubmenu}
          >
            {CREATABLE_TYPES.map((entry) => (
              <MenuItemBtn
                key={entry.key}
                onClick={() => {
                  closeContextMenu();
                  startCreating(contextMenu.targetParentId, 'file', entry);
                }}
              >
                <entry.icon size={16} style={{ color: entry.color }} />
                <span>
                  {(() => {
                    const resolved = t(entry.labelKey);
                    return resolved === entry.labelKey ? entry.labelZh : resolved;
                  })()}
                </span>
              </MenuItemBtn>
            ))}
          </div>
        )}
      </div>

      <MenuItemBtn
        onClick={() => {
          closeContextMenu();
          startCreating(contextMenu.targetParentId, 'directory');
        }}
      >
        <FolderPlus size={14} style={{ color: 'var(--color-text-secondary)' }} />
        <span>{t('menu.newFolder')}</span>
      </MenuItemBtn>

      {contextMenu.node && (
        <>
          <div style={{ margin: '4px 4px', height: 1, background: 'var(--color-border-ide)' }} />
          {startLocateReferences &&
            contextMenu.node.type === 'file' &&
            contextMenu.selectedNodeIds.length <= 1 &&
            supportsFileReferences(contextMenu.node.docType) && (
              <MenuItemBtn
                onClick={() => {
                  const node = contextMenu.node!;
                  closeContextMenu();
                  startLocateReferences({
                    fileId: node.id,
                    name: node.name,
                    docType: node.docType,
                  });
                }}
              >
                <LocateFixed size={14} style={{ color: 'var(--color-text-secondary)' }} />
                <span>{t('menu.findReferences')}</span>
              </MenuItemBtn>
            )}
          {startLocateReferences &&
            (startLocatePageReferences || startLocateApiReferences || startLocateFlowReferences) &&
            contextMenu.node.type === 'file' &&
            contextMenu.selectedNodeIds.length <= 1 &&
            supportsFileReferences(contextMenu.node.docType) && (
              <div
                style={{ margin: '4px 4px', height: 1, background: 'var(--color-border-ide)' }}
              />
            )}
          {startLocatePageReferences &&
            contextMenu.node.type === 'file' &&
            contextMenu.selectedNodeIds.length <= 1 &&
            supportsFileReferences(contextMenu.node.docType) && (
              <MenuItemBtn
                onClick={() => {
                  const node = contextMenu.node!;
                  closeContextMenu();
                  startLocatePageReferences({
                    fileId: node.id,
                    name: node.name,
                    docType: node.docType,
                  });
                }}
              >
                <PageIcon size={14} style={{ color: 'var(--color-text-secondary)' }} />
                <span>{t('menu.findPageReferences')}</span>
              </MenuItemBtn>
            )}
          {startLocateApiReferences &&
            contextMenu.node.type === 'file' &&
            contextMenu.selectedNodeIds.length <= 1 &&
            supportsFileReferences(contextMenu.node.docType) && (
              <MenuItemBtn
                onClick={() => {
                  const node = contextMenu.node!;
                  closeContextMenu();
                  startLocateApiReferences({
                    fileId: node.id,
                    name: node.name,
                    docType: node.docType,
                  });
                }}
              >
                <ApiIcon size={14} style={{ color: 'var(--color-text-secondary)' }} />
                <span>{t('menu.findApiReferences')}</span>
              </MenuItemBtn>
            )}
          {startLocateFlowReferences &&
            contextMenu.node.type === 'file' &&
            contextMenu.selectedNodeIds.length <= 1 &&
            supportsFileReferences(contextMenu.node.docType) && (
              <MenuItemBtn
                onClick={() => {
                  const node = contextMenu.node!;
                  closeContextMenu();
                  startLocateFlowReferences({
                    fileId: node.id,
                    name: node.name,
                    docType: node.docType,
                  });
                }}
              >
                <FlowIcon size={14} style={{ color: 'var(--color-text-secondary)' }} />
                <span>{t('menu.findFlowReferences')}</span>
              </MenuItemBtn>
            )}
          {(startLocateReferences ||
            startLocatePageReferences ||
            startLocateApiReferences ||
            startLocateFlowReferences) &&
            contextMenu.node.type === 'file' &&
            contextMenu.selectedNodeIds.length <= 1 &&
            supportsFileReferences(contextMenu.node.docType) && (
              <div
                style={{ margin: '4px 4px', height: 1, background: 'var(--color-border-ide)' }}
              />
            )}
          {contextMenu.selectedNodeIds.length <= 1 && (
            <MenuItemBtn
              onClick={() => {
                closeContextMenu();
                startRename(contextMenu.node!.id);
              }}
            >
              <Pencil size={14} style={{ color: 'var(--color-text-secondary)' }} />
              <span>{t('menu.rename')}</span>
            </MenuItemBtn>
          )}
          {canMoveNode && (
            <MenuItemBtn
              onClick={() => {
                closeContextMenu();
                openDirectoryAction('move', contextMenu.selectedNodeIds);
              }}
            >
              <FolderInput size={14} style={{ color: 'var(--color-text-secondary)' }} />
              <span>
                {contextMenu.selectedNodeIds.length > 1
                  ? t('menu.moveMultiple', { count: contextMenu.selectedNodeIds.length })
                  : t('menu.moveTo')}
              </span>
            </MenuItemBtn>
          )}
          {canCopyNode && (
            <MenuItemBtn
              onClick={() => {
                closeContextMenu();
                openDirectoryAction('copy', contextMenu.selectedNodeIds);
              }}
            >
              <Copy size={14} style={{ color: 'var(--color-text-secondary)' }} />
              <span>
                {contextMenu.selectedNodeIds.length > 1
                  ? t('menu.copyMultiple', { count: contextMenu.selectedNodeIds.length })
                  : t('menu.copyTo')}
              </span>
            </MenuItemBtn>
          )}
          {contextMenu.node.type === 'file' && (
            <MenuItemBtn
              onClick={() => {
                const node = contextMenu.node!;
                closeContextMenu();
                void onCopyText(node.remoteId || node.id, 'fileId');
              }}
            >
              <Copy size={14} style={{ color: 'var(--color-text-secondary)' }} />
              <span>{t('menu.copyFileId')}</span>
            </MenuItemBtn>
          )}
          <MenuItemBtn
            onClick={() => {
              closeContextMenu();
              void onCopyText(toWorkspaceRelativePath(contextMenu.node!.path), 'path');
            }}
          >
            <Copy size={14} style={{ color: 'var(--color-text-secondary)' }} />
            <span>{t('menu.copyPath')}</span>
          </MenuItemBtn>
          <div style={{ margin: '4px 4px', height: 1, background: 'var(--color-border-ide)' }} />
          <MenuItemBtn
            danger
            onClick={() => {
              closeContextMenu();
              void handleDeleteNodes(contextMenu.selectedNodeIds);
            }}
          >
            <Trash2 size={14} />
            <span>
              {contextMenu.selectedNodeIds.length > 1
                ? t('menu.deleteMultiple', { count: contextMenu.selectedNodeIds.length })
                : t('menu.delete')}
            </span>
          </MenuItemBtn>
        </>
      )}
    </div>
  );
}

// ─── Main FileExplorer ────────────────────────────────────────────────────────

export function FileExplorer({
  modelBackend,
  tree,
  treeLoadState = 'ready',
  activeFileId,
  readOnly = false,
  visibleDocTypes,
  emptyText,
  renderNodeMeta,
  toolbarExtra,
  fileOpenTrigger = 'singleClick',
  onVisibleFileOrderChange,
  recycleBin,
  dirtyFileIds,
  savingFileIds,
  problemCountByFileId,
  canSaveActiveFile,
  onSaveActiveFile,
  initialExpandedIds,
  initialFocusedId,
  onExpandedIdsChange,
  onFocusedIdChange,
  onSelectFile,
  onOpenFile,
  onCreateFile,
  onCreateDirectory,
  onDeleteNode,
  onDeleteNodes,
  onRenameNode,
  onRefresh,
  onMoveNode,
  onCopyNode,
  onLocateReferences,
  onLocatePageReferences,
  onLocateFlowReferences,
  onLocateApiReferences,
  sharedFileTreeInspection,
  sharedFileTreeInspectionLoading,
  sharedFileTreeInspectionError,
  onInspectSharedFileTree,
  onSyncSharedFileTree,
  onClearLocalDatabases,
  recoveryWorkspaceId,
  recoveryApplicationName,
  onInspectRemoteFiles,
  onRecoverRemoteFiles,
  onReadLocalConflictFile,
  workspaceSyncDetails,
  workspaceSyncLoading,
  workspaceSyncError,
  onRefreshWorkspaceSync,
  onRetrySyncOperation,
  onDiscardSyncOperation,
  onResolveWorkspaceConflict,
  onOpenSyncRecovery,
  confirmDelete,
  dialogPortal,
}: FileExplorerProps) {
  const { t } = useTranslation('pluginFiles');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(initialExpandedIds ?? []),
  );
  const [renamingId, setRenamingId] = useState<string | undefined>();
  const [creating, setCreating] = useState<CreatingState | null>(null);
  const [focusedId, setFocusedId] = useState<string | undefined>(initialFocusedId);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | undefined>(initialFocusedId);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    open: false,
    x: 0,
    y: 0,
    node: null,
    targetParentId: null,
    selectedNodeIds: [],
  });
  const [directoryAction, setDirectoryAction] = useState<DirectoryActionState | null>(null);
  const [clipboardCopyResult, setClipboardCopyResult] = useState<ClipboardCopyResult>();
  const [referencesState, setReferencesState] = useState<ReferencesDialogState | null>(null);
  const locateRequestSeqRef = useRef(0);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const autoExpandTimerRef = useRef<number | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const deleteInFlightRef = useRef(false);

  useEffect(() => {
    if (!clipboardCopyResult) return;
    const timer = window.setTimeout(() => setClipboardCopyResult(undefined), 4000);
    return () => window.clearTimeout(timer);
  }, [clipboardCopyResult]);

  const handleCopyText = async (value: string, target: ClipboardCopyTarget) => {
    setClipboardCopyResult(undefined);
    if (!navigator.clipboard?.writeText) {
      setClipboardCopyResult({ target, status: 'unsupported' });
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setClipboardCopyResult({ target, status: 'copied' });
    } catch {
      setClipboardCopyResult({ target, status: 'failed' });
    }
  };

  // New-file type dropdown (from toolbar + button)
  const [typeDropdown, setTypeDropdown] = useState<{
    top: number;
    left: number;
    parentId: string | null;
  } | null>(null);

  const [filterDropdownOpen, setFilterDropdownOpen] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [sortDropdownOpen, setSortDropdownOpen] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const sortDropdownTriggerRef = useRef<HTMLButtonElement>(null);
  const [syncDropdownOpen, setSyncDropdownOpen] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const [syncingSharedFileTree, setSyncingSharedFileTree] = useState(false);
  const [recoveryDialogWorkspace, setRecoveryDialogWorkspace] = useState<string | null>(null);
  const [localConflictDialog, setLocalConflictDialog] = useState<{
    workspace: string;
    conflictId: string;
  }>();
  useEffect(() => {
    setRecoveryDialogWorkspace(null);
    setLocalConflictDialog(undefined);
  }, [recoveryWorkspaceId]);
  const syncDropdownTriggerRef = useRef<HTMLButtonElement>(null);
  const syncInspectionPromiseRef = useRef<Promise<
    SharedFileTreeInspectionResult | undefined
  > | null>(null);

  const [filterType, setFilterType] = useState<FileExplorerFilterType>('all');
  const [sortBy, setSortBy] = useState<FileExplorerSortBy>('type');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const visibleDocTypeSet = useMemo(
    () => (visibleDocTypes?.length ? new Set<DocType>(visibleDocTypes) : undefined),
    [visibleDocTypes],
  );
  const visibleFilterTypeSet = useMemo(() => {
    if (!visibleDocTypes?.length) return undefined;
    const keys: string[] = [];
    for (const docType of visibleDocTypes) {
      for (const entry of FILTERABLE_TYPES) {
        if (entry.docType === docType) {
          keys.push(entry.key);
        }
      }
    }
    return new Set<string>(keys);
  }, [visibleDocTypes]);
  const visibleTree = useMemo(
    () => filterHiddenExplorerNodes(tree, visibleDocTypeSet),
    [tree, visibleDocTypeSet],
  );

  useEffect(() => {
    if (filterType !== 'all' && visibleFilterTypeSet && !visibleFilterTypeSet.has(filterType)) {
      setFilterType('all');
    }
  }, [filterType, visibleFilterTypeSet]);

  const processedTree = useMemo(() => {
    const sortNodes = (nodes: FSTreeNode[]): FSTreeNode[] => {
      const sorted = [...nodes].sort((a, b) => {
        if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
        let cmp = 0;
        if (sortBy === 'name') {
          cmp = a.name.localeCompare(b.name);
        } else if (sortBy === 'type') {
          const orderA = a.docType ? getExplorerTypeOrder(a.docType) : 99;
          const orderB = b.docType ? getExplorerTypeOrder(b.docType) : 99;
          cmp = orderA - orderB;
          if (cmp === 0) cmp = a.name.localeCompare(b.name);
        } else if (sortBy === 'updatedAt') {
          const timeA = a.updatedAt ?? 0;
          const timeB = b.updatedAt ?? 0;
          cmp = timeA - timeB;
          if (cmp === 0) cmp = a.name.localeCompare(b.name);
        }
        return sortOrder === 'asc' ? cmp : -cmp;
      });
      return sorted;
    };

    const activeEntry = filterType === 'all' ? undefined : getExplorerEntry(filterType);
    const filterNodes = (nodes: FSTreeNode[]): FSTreeNode[] => {
      const filtered: FSTreeNode[] = [];
      for (const node of nodes) {
        if (node.type === 'directory') {
          const processedChildren = node.children ? filterNodes(node.children) : [];
          if (filterType === 'all' || processedChildren.length > 0) {
            filtered.push({ ...node, children: sortNodes(processedChildren) });
          }
        } else {
          if (
            filterType === 'all' ||
            (activeEntry && nodeMatchesExplorerEntry(node, activeEntry))
          ) {
            filtered.push(node);
          }
        }
      }
      return sortNodes(filtered);
    };
    return filterNodes(visibleTree);
  }, [visibleTree, filterType, sortBy, sortOrder]);

  const visibleFileOrder = useMemo(() => {
    const fileIds: string[] = [];
    const walk = (nodes: FSTreeNode[]) => {
      for (const node of nodes) {
        if (node.type === 'directory') {
          if (node.children?.length) walk(node.children);
        } else {
          fileIds.push(node.id);
        }
      }
    };
    walk(processedTree);
    return fileIds;
  }, [processedTree]);

  useEffect(() => {
    onVisibleFileOrderChange?.(visibleFileOrder);
  }, [onVisibleFileOrderChange, visibleFileOrder]);

  const recycleRootNode = useMemo<ExplorerTreeNode | null>(() => {
    if (!recycleBin) {
      return null;
    }
    let children: ExplorerTreeNode[];
    if (recycleBin.loading) {
      children = [
        {
          id: `${RECYCLE_STATUS_PREFIX}loading`,
          name: t('recycleBin.loading'),
          type: 'file',
          path: '/__recycle_bin__/loading',
          docType: 'requirement',
          explorerKind: 'recycle-status',
          recycleStatus: 'loading',
        },
      ];
    } else if (recycleBin.error) {
      children = [
        {
          id: `${RECYCLE_STATUS_PREFIX}error`,
          name: recycleBin.error,
          type: 'file',
          path: '/__recycle_bin__/error',
          docType: 'requirement',
          explorerKind: 'recycle-status',
          recycleStatus: 'error',
        },
      ];
    } else if (recycleBin.files.length === 0) {
      children = [];
    } else {
      children = sortRecycleFiles(recycleBin.files, sortBy, sortOrder).map((file) => ({
        id: getRecycleNodeId(file),
        name: file.name,
        type: 'file',
        docType: file.docType,
        path: file.path ?? `/__recycle_bin__/${file.docType}/${file.id}`,
        ...(file.updatedAt !== undefined ? { updatedAt: file.updatedAt } : {}),
        explorerKind: 'recycle-file',
        recycleTarget: {
          id: file.id,
          docType: file.docType,
        },
      }));
    }
    return {
      id: RECYCLE_ROOT_ID,
      name: t('recycleBin.title'),
      type: 'directory',
      path: '/__recycle_bin__',
      explorerKind: 'recycle-root',
      children,
    };
  }, [recycleBin, sortBy, sortOrder, t]);

  const displayTree = useMemo<ExplorerTreeNode[]>(() => {
    const normalNodes = processedTree as ExplorerTreeNode[];
    return recycleRootNode ? [...normalNodes, recycleRootNode] : normalNodes;
  }, [processedTree, recycleRootNode]);

  const visibleTreeRows = useMemo(() => {
    const rows: VisibleTreeRow[] = [];
    const walk = (nodes: ExplorerTreeNode[], depth: number): void => {
      for (const node of nodes) {
        rows.push({ kind: 'node', node, depth });
        if (node.type === 'directory' && expandedIds.has(node.id)) {
          if (node.children?.length) {
            walk(node.children, depth + 1);
          } else if (getExplorerNodeKind(node) === 'normal' && creating?.parentId !== node.id) {
            rows.push({ kind: 'empty-directory', parentId: node.id, depth: depth + 1 });
          }
        }
      }
    };
    walk(displayTree, 0);
    return rows;
  }, [creating?.parentId, displayTree, expandedIds]);
  const treeScrollRef = useRef<HTMLDivElement>(null);
  const shouldVirtualizeTree = visibleTreeRows.length > 200;
  const treeVirtualizer = useVirtualizer({
    count: shouldVirtualizeTree ? visibleTreeRows.length : 0,
    getScrollElement: () => treeScrollRef.current,
    estimateSize: () => 22,
    overscan: 16,
    getItemKey: (index) => {
      const row = visibleTreeRows[index];
      return row ? (row.kind === 'node' ? row.node.id : `empty-directory:${row.parentId}`) : index;
    },
  });
  useEffect(() => {
    if (!shouldVirtualizeTree || !focusedId) return;
    const index = visibleTreeRows.findIndex(
      (row) => row.kind === 'node' && row.node.id === focusedId,
    );
    if (index >= 0) treeVirtualizer.scrollToIndex(index, { align: 'auto' });
  }, [focusedId, shouldVirtualizeTree, treeVirtualizer, visibleTreeRows]);

  // ── Flatten visible nodes for keyboard nav ──
  const flatVisibleNodes = useMemo(() => {
    const result: ExplorerTreeNode[] = [];
    const walk = (nodes: ExplorerTreeNode[]) => {
      for (const n of nodes) {
        result.push(n);
        if (n.type === 'directory' && expandedIds.has(n.id) && n.children) {
          walk(n.children);
        }
      }
    };
    walk(displayTree);
    return result;
  }, [displayTree, expandedIds]);

  const orderedNodeIds = useMemo(() => {
    const result: string[] = [];
    const walk = (nodes: ExplorerTreeNode[]) => {
      for (const node of nodes) {
        result.push(node.id);
        if (node.children) {
          walk(node.children);
        }
      }
    };
    walk(displayTree);
    return result;
  }, [displayTree]);

  const availableNodeIds = useMemo(() => new Set(orderedNodeIds), [orderedNodeIds]);

  const parentLookup = useMemo(() => {
    const map = new Map<string, string | null>();
    const walk = (nodes: ExplorerTreeNode[], parentId: string | null) => {
      for (const n of nodes) {
        map.set(n.id, parentId);
        if (n.children) walk(n.children, n.id);
      }
    };
    walk(displayTree, null);
    return map;
  }, [displayTree]);

  const nodeLookup = useMemo(() => {
    const map = new Map<string, ExplorerTreeNode>();
    const walk = (nodes: ExplorerTreeNode[]) => {
      for (const node of nodes) {
        map.set(node.id, node);
        if (node.children) {
          walk(node.children);
        }
      }
    };
    walk(displayTree);
    return map;
  }, [displayTree]);

  const rawParentLookup = useMemo(() => {
    const map = new Map<string, string | null>();
    const walk = (nodes: FSTreeNode[], parentId: string | null) => {
      for (const node of nodes) {
        map.set(node.id, parentId);
        if (node.children) {
          walk(node.children, node.id);
        }
      }
    };
    walk(visibleTree, null);
    return map;
  }, [visibleTree]);

  const directoryPickerOptions = useMemo<DirectoryPickerOption[]>(() => {
    if (!directoryAction) {
      return [];
    }
    const sourceIds = new Set(directoryAction.nodeIds);
    const options: DirectoryPickerOption[] = [
      { id: null, name: t('dialog.rootDirectory'), depth: 0 },
    ];
    const isSourceOrDescendant = (candidateId: string): boolean => {
      if (sourceIds.has(candidateId)) {
        return true;
      }
      let cursor = rawParentLookup.get(candidateId) ?? null;
      while (cursor) {
        if (sourceIds.has(cursor)) {
          return true;
        }
        cursor = rawParentLookup.get(cursor) ?? null;
      }
      return false;
    };
    const walk = (nodes: FSTreeNode[], depth: number) => {
      for (const node of nodes) {
        if (node.type !== 'directory') {
          continue;
        }
        if (!isSourceOrDescendant(node.id)) {
          options.push({ id: node.id, name: node.name, depth });
        }
        if (node.children) {
          walk(node.children, depth + 1);
        }
      }
    };
    walk(visibleTree, 1);
    return options;
  }, [directoryAction, rawParentLookup, t, visibleTree]);

  const selectionKindByNodeId = useMemo(() => {
    const map = new Map<string, SelectionKind>();
    for (const [id, node] of nodeLookup) {
      const kind = getSelectionKind(node);
      if (kind) {
        map.set(id, kind);
      }
    }
    return map;
  }, [nodeLookup]);

  const recycleTargetByNodeId = useMemo(() => {
    const map = new Map<string, RecycleFileTarget>();
    for (const [id, node] of nodeLookup) {
      if (node.recycleTarget) {
        map.set(id, node.recycleTarget);
      }
    }
    return map;
  }, [nodeLookup]);

  useEffect(() => {
    setExpandedIds((prev) => {
      const next = new Set(initialExpandedIds ?? []);
      return next.size === prev.size && [...next].every((id) => prev.has(id)) ? prev : next;
    });
  }, [initialExpandedIds]);
  useEffect(() => {
    setFocusedId(initialFocusedId);
  }, [initialFocusedId]);
  useEffect(() => {
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (availableNodeIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectionAnchorId((prev) => (prev && availableNodeIds.has(prev) ? prev : undefined));
  }, [availableNodeIds]);
  useEffect(() => {
    onExpandedIdsChange?.([...expandedIds]);
  }, [expandedIds, onExpandedIdsChange]);
  useEffect(() => {
    onFocusedIdChange?.(focusedId);
  }, [focusedId, onFocusedIdChange]);

  const activeAncestorIds = useMemo(() => {
    const ancestorIds: string[] = [];
    let cursor = activeFileId ? parentLookup.get(activeFileId) ?? null : null;
    while (cursor) {
      ancestorIds.push(cursor);
      cursor = parentLookup.get(cursor) ?? null;
    }
    return ancestorIds;
  }, [activeFileId, parentLookup]);
  const activeAncestorKey = JSON.stringify(activeAncestorIds);

  // Auto-expand when the active file's ancestry changes, preserving manual collapse on rerender.
  useEffect(() => {
    const ancestorIds: string[] = JSON.parse(activeAncestorKey);
    if (!ancestorIds.length) return;
    setExpandedIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const id of ancestorIds) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeFileId, activeAncestorKey]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const collapseAll = useCallback(() => setExpandedIds(new Set()), []);

  const handleNodeClick = useCallback(
    (event: React.MouseEvent, node: ExplorerTreeNode): boolean => {
      const explorerKind = getExplorerNodeKind(node);
      if (explorerKind === 'recycle-status') {
        return false;
      }
      const selectionKind = getSelectionKind(node);
      setFocusedId(node.id);
      if (!selectionKind) {
        setSelectedIds(new Set());
        setSelectionAnchorId(undefined);
        return true;
      }
      if (!readOnly && event.shiftKey) {
        const anchorId = selectionAnchorId ?? focusedId ?? node.id;
        const anchorKind = selectionKindByNodeId.get(anchorId);
        const anchorIndex =
          anchorKind === selectionKind
            ? flatVisibleNodes.findIndex((item) => item.id === anchorId)
            : -1;
        const nodeIndex = flatVisibleNodes.findIndex((item) => item.id === node.id);
        if (anchorIndex >= 0 && nodeIndex >= 0) {
          const [start, end] =
            anchorIndex < nodeIndex ? [anchorIndex, nodeIndex] : [nodeIndex, anchorIndex];
          setSelectedIds(
            new Set(
              flatVisibleNodes
                .slice(start, end + 1)
                .filter((item) => getSelectionKind(item) === selectionKind)
                .map((item) => item.id),
            ),
          );
        } else {
          setSelectedIds(new Set([node.id]));
          setSelectionAnchorId(node.id);
        }
        return false;
      }
      if (!readOnly && (event.ctrlKey || event.metaKey)) {
        setSelectedIds((prev) => {
          const next = new Set(
            [...prev].filter((id) => selectionKindByNodeId.get(id) === selectionKind),
          );
          if (next.has(node.id)) {
            next.delete(node.id);
          } else {
            next.add(node.id);
          }
          return next;
        });
        setSelectionAnchorId(node.id);
        return false;
      }
      setSelectedIds(new Set([node.id]));
      setSelectionAnchorId(node.id);
      if (explorerKind === 'normal' && node.type !== 'directory') {
        onSelectFile?.(node.id);
      }
      return explorerKind === 'normal';
    },
    [flatVisibleNodes, focusedId, onSelectFile, readOnly, selectionAnchorId, selectionKindByNodeId],
  );

  const handleContextMenu = useCallback(
    (event: React.MouseEvent, node: ExplorerTreeNode) => {
      event.preventDefault();
      event.stopPropagation();
      if (readOnly) {
        return;
      }
      const explorerKind = getExplorerNodeKind(node);
      if (explorerKind === 'recycle-status') {
        return;
      }
      if (explorerKind === 'recycle-root') {
        setSelectedIds(new Set());
        setSelectionAnchorId(undefined);
        setFocusedId(node.id);
        setContextMenu({
          open: true,
          x: event.clientX,
          y: event.clientY,
          node,
          targetParentId: null,
          selectedNodeIds: [],
          recycleContext: 'root',
        });
        return;
      }
      if (explorerKind === 'recycle-file') {
        const nextSelectedNodeIds = selectedIds.has(node.id)
          ? [...selectedIds].filter((id) => recycleTargetByNodeId.has(id))
          : [node.id];
        const selectedRecycleTargets = nextSelectedNodeIds
          .map((id) => recycleTargetByNodeId.get(id))
          .filter((target): target is RecycleFileTarget => Boolean(target));
        if (!selectedIds.has(node.id)) {
          setSelectedIds(new Set([node.id]));
          setSelectionAnchorId(node.id);
        }
        setFocusedId(node.id);
        setContextMenu({
          open: true,
          x: event.clientX,
          y: event.clientY,
          node,
          targetParentId: null,
          selectedNodeIds: nextSelectedNodeIds,
          recycleContext: 'items',
          selectedRecycleTargets,
        });
        return;
      }
      if (isViewOnlyDatabaseNode(node)) {
        // 数据库节点只读：右键不弹任何菜单
        return;
      }
      const targetParentId =
        node.type === 'directory' ? node.id : (parentLookup.get(node.id) ?? null);
      const nextSelectedNodeIds = selectedIds.has(node.id)
        ? [...selectedIds].filter((id) => selectionKindByNodeId.get(id) === 'normal')
        : [node.id];
      if (!selectedIds.has(node.id)) {
        setSelectedIds(new Set([node.id]));
        setSelectionAnchorId(node.id);
      }
      setFocusedId(node.id);
      setContextMenu({
        open: true,
        x: event.clientX,
        y: event.clientY,
        node,
        targetParentId,
        selectedNodeIds: nextSelectedNodeIds,
      });
    },
    [parentLookup, readOnly, recycleTargetByNodeId, selectedIds, selectionKindByNodeId],
  );

  const handleRootContextMenu = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (readOnly) {
        return;
      }
      setSelectedIds(new Set());
      setSelectionAnchorId(undefined);
      setContextMenu({
        open: true,
        x: event.clientX,
        y: event.clientY,
        node: null,
        targetParentId: null,
        selectedNodeIds: [],
      });
    },
    [readOnly],
  );
  const suppressContextMenu = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const closeContextMenu = useCallback(
    () => setContextMenu((prev) => ({ ...prev, open: false })),
    [],
  );

  const pruneNestedNodeIds = useCallback(
    (nodeIds: string[]): string[] => {
      const selected = new Set(nodeIds);
      return nodeIds.filter((id) => {
        let cursor = parentLookup.get(id) ?? null;
        while (cursor) {
          if (selected.has(cursor)) {
            return false;
          }
          cursor = parentLookup.get(cursor) ?? null;
        }
        return true;
      });
    },
    [parentLookup],
  );

  const getOrderedNormalNodeIds = useCallback(
    (nodeIds: string[]): string[] => {
      const requested = new Set(nodeIds);
      const orderedIds = orderedNodeIds.filter((id) => requested.has(id));
      for (const id of nodeIds) {
        if (!orderedIds.includes(id) && availableNodeIds.has(id)) {
          orderedIds.push(id);
        }
      }
      return pruneNestedNodeIds(orderedIds).filter((id) => {
        const node = nodeLookup.get(id);
        return Boolean(node) && getExplorerNodeKind(node) === 'normal';
      });
    },
    [availableNodeIds, nodeLookup, orderedNodeIds, pruneNestedNodeIds],
  );

  const openDirectoryAction = useCallback(
    (mode: 'move' | 'copy', nodeIds: string[]) => {
      const actionNodeIds = getOrderedNormalNodeIds(nodeIds).filter(
        (id) => !isViewOnlyDatabaseNode(nodeLookup.get(id)),
      );
      if (actionNodeIds.length === 0) {
        return;
      }
      const firstNodeId = actionNodeIds[0];
      if (!firstNodeId) {
        return;
      }
      const parentIds = new Set(actionNodeIds.map((id) => rawParentLookup.get(id) ?? null));
      const firstNode = nodeLookup.get(firstNodeId);
      const sourceName =
        actionNodeIds.length > 1
          ? mode === 'move'
            ? t('menu.moveMultiple', { count: actionNodeIds.length })
            : t('menu.copyMultiple', { count: actionNodeIds.length })
          : (firstNode?.name ?? '');
      setDirectoryAction({
        mode,
        nodeIds: actionNodeIds,
        requestedCount: nodeIds.length,
        sourceName,
        selectedParentId:
          parentIds.size === 1 ? (parentIds.values().next().value as string | null) : null,
      });
    },
    [getOrderedNormalNodeIds, nodeLookup, rawParentLookup, t],
  );

  const startLocateReferences = useCallback(
    (
      target: FileReferenceRequestTarget,
      mode: 'incoming' | 'page' | 'api' | 'flow' = 'incoming',
    ) => {
      const collect = {
        incoming: onLocateReferences,
        page: onLocatePageReferences,
        api: onLocateApiReferences,
        flow: onLocateFlowReferences,
      }[mode];
      if (!collect) {
        return;
      }
      const seq = locateRequestSeqRef.current + 1;
      locateRequestSeqRef.current = seq;
      setReferencesState({ target, mode, status: 'loading' });
      collect(target).then(
        (report) => {
          if (locateRequestSeqRef.current === seq) {
            setReferencesState({ target, mode, status: 'ready', report });
          }
        },
        (error: unknown) => {
          if (locateRequestSeqRef.current === seq) {
            setReferencesState({
              target,
              mode,
              status: 'error',
              get errorMessage() {
                return error instanceof Error ? error.message : String(error);
              },
            });
          }
        },
      );
    },
    [onLocateReferences, onLocatePageReferences, onLocateApiReferences, onLocateFlowReferences],
  );

  const confirmDirectoryAction = useCallback(async () => {
    if (!directoryAction) {
      return;
    }
    let didMutate = false;
    try {
      if (directoryAction.mode === 'move') {
        for (const nodeId of directoryAction.nodeIds) {
          const currentParentId = rawParentLookup.get(nodeId) ?? null;
          if (directoryAction.selectedParentId === currentParentId) {
            continue;
          }
          await onMoveNode?.(nodeId, directoryAction.selectedParentId, null);
          didMutate = true;
        }
      } else {
        for (const nodeId of directoryAction.nodeIds) {
          await onCopyNode?.(nodeId, directoryAction.selectedParentId);
          didMutate = true;
        }
      }
      if (didMutate && directoryAction.requestedCount > 1) {
        await onRefresh();
      }
      setDirectoryAction(null);
    } catch {
      if (didMutate && directoryAction.requestedCount > 1) {
        await onRefresh();
      }
    }
  }, [directoryAction, onCopyNode, onMoveNode, onRefresh, rawParentLookup]);

  // Close context menu on outside click. File type dropdown manages its own outside-click
  // handling so the opening toolbar click is not immediately treated as a close signal.
  useEffect(() => {
    if (!contextMenu.open) return;
    const handleClick = () => {
      closeContextMenu();
    };
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, [closeContextMenu, contextMenu.open]);

  const startCreating = useCallback(
    (
      parentId: string | null,
      type: 'file' | 'directory',
      entry?: ExplorerTypeEntry | undefined,
    ) => {
      if (readOnly) return;
      setCreating({
        parentId,
        type,
        ...(entry ? { docType: entry.docType } : {}),
      });
      if (parentId) {
        setExpandedIds((prev) => {
          if (prev.has(parentId)) return prev;
          const next = new Set(prev);
          next.add(parentId);
          return next;
        });
      }
    },
    [readOnly],
  );

  const commitCreate = useCallback(
    (name: string, content?: Record<string, unknown>) => {
      if (!creating) return;
      if (readOnly) {
        setCreating(null);
        return;
      }
      if (creating.type === 'directory') {
        onCreateDirectory(creating.parentId, name);
      } else {
        const docType = creating.docType ?? 'page';
        onCreateFile(creating.parentId, name, docType, content);
      }
      setCreating(null);
    },
    [creating, onCreateDirectory, onCreateFile, readOnly],
  );

  const cancelCreate = useCallback(() => setCreating(null), []);

  const handleRestoreRecycleNodes = useCallback(
    (targets: RecycleFileTarget[]) => {
      if (targets.length === 0) {
        return;
      }
      const targetIds = new Set(targets.map((target) => getRecycleNodeId(target)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of targetIds) {
          next.delete(id);
        }
        return next;
      });
      setSelectionAnchorId((prev) => (prev && targetIds.has(prev) ? undefined : prev));
      void recycleBin?.onRestore?.(targets);
    },
    [recycleBin],
  );

  const handleRefreshRecycleBin = useCallback(() => {
    void recycleBin?.onRefresh?.();
  }, [recycleBin]);

  const handleClearRecycleBin = useCallback(async () => {
    if (!recycleBin) {
      return;
    }
    const message = t('recycleBin.confirmClear');
    const ok = await (confirmDelete?.(message) ?? window.confirm(message));
    if (!ok) {
      return;
    }
    setSelectedIds(new Set());
    setSelectionAnchorId(undefined);
    void recycleBin.onClear?.();
  }, [confirmDelete, recycleBin, t]);

  const handleDeleteNodes = useCallback(
    async (nodeIds: string[]) => {
      if (readOnly || deleteInFlightRef.current) {
        return;
      }
      deleteInFlightRef.current = true;
      try {
        const requested = new Set(nodeIds);
        const orderedIds = orderedNodeIds.filter((id) => requested.has(id));
        for (const id of nodeIds) {
          if (!orderedIds.includes(id) && availableNodeIds.has(id)) {
            orderedIds.push(id);
          }
        }
        const targetNodeIds = pruneNestedNodeIds(orderedIds).filter(
          (id) =>
            isSelectableNodeKind(getExplorerNodeKind(nodeLookup.get(id))) &&
            !isViewOnlyDatabaseNode(nodeLookup.get(id)),
        );
        if (targetNodeIds.length === 0) {
          return;
        }
        const recycleTargets = targetNodeIds
          .map((id) => recycleTargetByNodeId.get(id))
          .filter((target): target is RecycleFileTarget => Boolean(target));
        if (recycleTargets.length > 0) {
          const message =
            recycleTargets.length > 1
              ? t('recycleBin.confirmDeleteMultiple', { count: recycleTargets.length })
              : t('recycleBin.confirmDelete');
          const ok = await (confirmDelete?.(message) ?? window.confirm(message));
          if (!ok) {
            return;
          }
          const recycleNodeIds = new Set(
            targetNodeIds.filter((id) => recycleTargetByNodeId.has(id)),
          );
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const id of recycleNodeIds) {
              next.delete(id);
            }
            return next;
          });
          setSelectionAnchorId((prev) => (prev && recycleNodeIds.has(prev) ? undefined : prev));
          await recycleBin?.onDelete?.(recycleTargets);
          return;
        }
        const dirtyTargetIds = new Set<string>();
        const collectDirtyFiles = (node: ExplorerTreeNode | undefined): void => {
          if (!node) {
            return;
          }
          if (node.type === 'file' && dirtyFileIds?.has(node.id)) {
            dirtyTargetIds.add(node.id);
          }
          for (const child of node.children ?? []) {
            collectDirtyFiles(child);
          }
        };
        for (const nodeId of targetNodeIds) {
          collectDirtyFiles(nodeLookup.get(nodeId));
        }
        const baseMessage =
          targetNodeIds.length > 1
            ? t('confirmDeleteMultiple', { count: targetNodeIds.length })
            : t('confirmDelete');
        const message =
          dirtyTargetIds.size > 0
            ? `${baseMessage}\n\n${t('confirmDeleteDirty', { count: dirtyTargetIds.size })}`
            : baseMessage;
        const ok = await (confirmDelete?.(message) ?? window.confirm(message));
        if (!ok) {
          return;
        }
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of targetNodeIds) {
            next.delete(id);
          }
          return next;
        });
        setSelectionAnchorId((prev) => (prev && targetNodeIds.includes(prev) ? undefined : prev));
        try {
          if (onDeleteNodes) {
            await onDeleteNodes(targetNodeIds);
          } else {
            const failedIds: string[] = [];
            for (const nodeId of targetNodeIds) {
              try {
                await onDeleteNode(nodeId);
              } catch {
                failedIds.push(nodeId);
              }
            }
            if (failedIds.length > 0) {
              setSelectedIds((prev) => new Set([...prev, ...failedIds]));
            }
            onRefresh();
          }
        } catch {
          // Host callbacks already surface the operation failure.
        }
      } finally {
        deleteInFlightRef.current = false;
      }
    },
    [
      availableNodeIds,
      confirmDelete,
      dirtyFileIds,
      readOnly,
      onDeleteNode,
      onDeleteNodes,
      onRefresh,
      nodeLookup,
      orderedNodeIds,
      pruneNestedNodeIds,
      recycleBin,
      recycleTargetByNodeId,
      t,
    ],
  );

  const startRename = useCallback(
    (id: string) => {
      if (!readOnly) setRenamingId(id);
    },
    [readOnly],
  );
  const commitRename = useCallback(
    (id: string, newName: string) => {
      if (readOnly) {
        setRenamingId(undefined);
        return;
      }
      onRenameNode(id, newName);
      setRenamingId(undefined);
    },
    [onRenameNode, readOnly],
  );
  const cancelRename = useCallback(() => setRenamingId(undefined), []);

  // Keyboard navigation
  const handleTreeKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (renamingId || creating) return;
      const nodes = flatVisibleNodes;
      if (!nodes.length) return;
      const currentIndex = focusedId ? nodes.findIndex((n) => n.id === focusedId) : -1;
      const currentNode = currentIndex >= 0 ? nodes[currentIndex] : undefined;

      switch (e.key) {
        case 'ArrowDown': {
          e.preventDefault();
          const next = nodes[Math.min(currentIndex + 1, nodes.length - 1)];
          if (next) setFocusedId(next.id);
          break;
        }
        case 'ArrowUp': {
          e.preventDefault();
          const prev = nodes[Math.max(currentIndex - 1, 0)];
          if (prev) setFocusedId(prev.id);
          break;
        }
        case 'ArrowRight': {
          e.preventDefault();
          if (!currentNode) break;
          if (currentNode.type === 'directory') {
            if (!expandedIds.has(currentNode.id)) toggleExpand(currentNode.id);
            else {
              const first = currentNode.children?.[0];
              if (first) setFocusedId(first.id);
            }
          }
          break;
        }
        case 'ArrowLeft': {
          e.preventDefault();
          if (!currentNode) break;
          if (currentNode.type === 'directory' && expandedIds.has(currentNode.id))
            toggleExpand(currentNode.id);
          else {
            const pid = parentLookup.get(currentNode.id);
            if (pid) setFocusedId(pid);
          }
          break;
        }
        case 'Enter': {
          e.preventDefault();
          if (!currentNode) break;
          const explorerKind = getExplorerNodeKind(currentNode);
          if (explorerKind === 'recycle-status') break;
          if (currentNode.type === 'directory') toggleExpand(currentNode.id);
          else if (explorerKind === 'normal' && fileOpenTrigger !== 'manual')
            onOpenFile(currentNode.id, toOpenNodeInfo(currentNode));
          break;
        }
        case 'F2': {
          e.preventDefault();
          if (!readOnly && currentNode && getExplorerNodeKind(currentNode) === 'normal')
            startRename(currentNode.id);
          break;
        }
        case 'Delete': {
          e.preventDefault();
          if (readOnly) break;
          const targetNodeIds =
            selectedIds.size > 0 ? [...selectedIds] : currentNode ? [currentNode.id] : [];
          if (targetNodeIds.length > 0) void handleDeleteNodes(targetNodeIds);
          break;
        }
      }
    },
    [
      flatVisibleNodes,
      focusedId,
      renamingId,
      creating,
      expandedIds,
      parentLookup,
      toggleExpand,
      onOpenFile,
      fileOpenTrigger,
      readOnly,
      startRename,
      selectedIds,
      handleDeleteNodes,
    ],
  );

  // Siblings map for DnD
  const siblingsMap = useMemo(() => {
    const map = new Map<string | null, FSTreeNode[]>();
    const walk = (nodes: FSTreeNode[], parentId: string | null) => {
      map.set(parentId, nodes);
      for (const n of nodes) {
        if (n.children) walk(n.children, n.id);
      }
    };
    walk(processedTree, null);
    return map;
  }, [processedTree]);

  const isAncestor = useCallback(
    (nodeId: string, candidateDescendantId: string): boolean => {
      let cursor: string | null = candidateDescendantId;
      while (cursor !== null) {
        if (cursor === nodeId) return true;
        cursor = parentLookup.get(cursor) ?? null;
      }
      return false;
    },
    [parentLookup],
  );

  const clearAutoExpandTimer = useCallback(() => {
    if (autoExpandTimerRef.current !== undefined) {
      clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = undefined;
    }
  }, []);

  const updateDragState = useCallback((next: DragState | null) => {
    dragStateRef.current = next;
    setDragState(next);
  }, []);

  const handleDragStart = useCallback(
    (e: React.DragEvent, nodeId: string) => {
      if (renamingId || creating || isRecycleNode(nodeLookup.get(nodeId))) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', nodeId);
      updateDragState({ dragNodeId: nodeId, targetNodeId: null, zone: 'before' });
    },
    [renamingId, creating, nodeLookup, updateDragState],
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent, node: ExplorerTreeNode, isExpanded_: boolean) => {
      e.preventDefault();
      e.stopPropagation();
      const ds = dragStateRef.current;
      if (!ds) return;
      if (isRecycleNode(node) || isRecycleNode(nodeLookup.get(ds.dragNodeId))) {
        e.dataTransfer.dropEffect = 'none';
        if (ds.targetNodeId !== null) updateDragState({ ...ds, targetNodeId: null });
        clearAutoExpandTimer();
        return;
      }
      if (node.id === ds.dragNodeId || isAncestor(ds.dragNodeId, node.id)) {
        e.dataTransfer.dropEffect = 'none';
        if (ds.targetNodeId !== null) updateDragState({ ...ds, targetNodeId: null });
        clearAutoExpandTimer();
        return;
      }
      e.dataTransfer.dropEffect = 'move';
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const ratio = (e.clientY - rect.top) / rect.height;
      const isDir_ = node.type === 'directory';
      let zone: DropZone;
      if (!isDir_) {
        zone = ratio < 0.5 ? 'before' : 'after';
      } else if (isExpanded_) {
        zone = ratio < 0.3 ? 'before' : 'inside';
      } else {
        zone = ratio < 0.3 ? 'before' : ratio > 0.7 ? 'after' : 'inside';
      }
      if (zone === 'inside' && isDir_ && !isExpanded_) {
        if (ds.targetNodeId !== node.id || ds.zone !== 'inside') {
          clearAutoExpandTimer();
          autoExpandTimerRef.current = window.setTimeout(() => {
            setExpandedIds((prev) => {
              if (prev.has(node.id)) return prev;
              const next = new Set(prev);
              next.add(node.id);
              return next;
            });
          }, 600);
        }
      } else if (ds.targetNodeId !== node.id || ds.zone !== zone) {
        clearAutoExpandTimer();
      }
      if (ds.targetNodeId !== node.id || ds.zone !== zone)
        updateDragState({ ...ds, targetNodeId: node.id, zone });
    },
    [isAncestor, nodeLookup, clearAutoExpandTimer, updateDragState],
  );

  const handleDragLeave = useCallback(
    (e: React.DragEvent) => {
      if ((e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) return;
      clearAutoExpandTimer();
    },
    [clearAutoExpandTimer],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent, targetNode: ExplorerTreeNode, _isExpanded: boolean) => {
      e.preventDefault();
      e.stopPropagation();
      clearAutoExpandTimer();
      const ds = dragStateRef.current;
      if (!ds || !onMoveNode) {
        updateDragState(null);
        return;
      }
      const { dragNodeId, zone } = ds;
      if (isRecycleNode(targetNode) || isRecycleNode(nodeLookup.get(dragNodeId))) {
        updateDragState(null);
        return;
      }
      if (targetNode.id === dragNodeId || isAncestor(dragNodeId, targetNode.id)) {
        updateDragState(null);
        return;
      }
      let newParentId: string | null;
      let afterNodeId: string | null;
      if (zone === 'inside') {
        newParentId = targetNode.id;
        afterNodeId = null;
      } else {
        newParentId = parentLookup.get(targetNode.id) ?? null;
        const siblings = siblingsMap.get(newParentId) ?? [];
        if (zone === 'before') {
          const idx = siblings.findIndex((n) => n.id === targetNode.id);
          const prevSibling = idx > 0 ? siblings[idx - 1] : undefined;
          afterNodeId = prevSibling ? prevSibling.id : null;
        } else {
          afterNodeId = targetNode.id;
        }
      }
      const currentParentId = parentLookup.get(dragNodeId) ?? null;
      if (currentParentId === newParentId) {
        const siblings = siblingsMap.get(newParentId) ?? [];
        const dragIdx = siblings.findIndex((n) => n.id === dragNodeId);
        if (afterNodeId === null && dragIdx === 0) {
          updateDragState(null);
          return;
        }
        if (afterNodeId !== null) {
          const afterIdx = siblings.findIndex((n) => n.id === afterNodeId);
          if (afterIdx === dragIdx - 1 || afterIdx === dragIdx) {
            updateDragState(null);
            return;
          }
        }
      }
      void onMoveNode(dragNodeId, newParentId, afterNodeId);
      updateDragState(null);
    },
    [
      onMoveNode,
      parentLookup,
      siblingsMap,
      isAncestor,
      nodeLookup,
      clearAutoExpandTimer,
      updateDragState,
    ],
  );

  const handleDragEnd = useCallback(
    (_e: React.DragEvent) => {
      clearAutoExpandTimer();
      updateDragState(null);
    },
    [clearAutoExpandTimer, updateDragState],
  );

  const handleTreeContainerDragOver = useCallback((e: React.DragEvent) => {
    if (!dragStateRef.current) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleTreeContainerDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      clearAutoExpandTimer();
      const ds = dragStateRef.current;
      if (!ds || !onMoveNode) {
        updateDragState(null);
        return;
      }
      const { dragNodeId } = ds;
      if (isRecycleNode(nodeLookup.get(dragNodeId))) {
        updateDragState(null);
        return;
      }
      const rootSiblings = siblingsMap.get(null) ?? [];
      const lastRoot = rootSiblings.length > 0 ? rootSiblings[rootSiblings.length - 1] : null;
      const afterNodeId = lastRoot ? lastRoot.id : null;
      const currentParentId = parentLookup.get(dragNodeId) ?? null;
      if (currentParentId === null && lastRoot?.id === dragNodeId) {
        updateDragState(null);
        return;
      }
      void onMoveNode(dragNodeId, null, afterNodeId);
      updateDragState(null);
    },
    [onMoveNode, siblingsMap, parentLookup, nodeLookup, clearAutoExpandTimer, updateDragState],
  );

  const showRootCreateInput = creating && creating.parentId === null;

  const requestSharedFileTreeInspection = useCallback(() => {
    if (!onInspectSharedFileTree || syncInspectionPromiseRef.current) {
      return;
    }
    const inspectedAt = sharedFileTreeInspection?.inspectedAt
      ? Date.parse(sharedFileTreeInspection.inspectedAt)
      : Number.NaN;
    if (Number.isFinite(inspectedAt) && Date.now() - inspectedAt < 5_000) {
      return;
    }
    const promise = onInspectSharedFileTree()
      .catch(() => undefined)
      .finally(() => {
        syncInspectionPromiseRef.current = null;
      });
    syncInspectionPromiseRef.current = promise;
  }, [onInspectSharedFileTree, sharedFileTreeInspection?.inspectedAt]);

  const toggleSyncDropdownFromButton = useCallback(
    (button: HTMLButtonElement) => {
      if (syncDropdownOpen) {
        setSyncDropdownOpen(null);
        return;
      }
      const rect = button.getBoundingClientRect();
      setFilterDropdownOpen(null);
      setSortDropdownOpen(null);
      setSyncDropdownOpen({ top: rect.bottom + 4, left: rect.left });
      requestSharedFileTreeInspection();
      void onRefreshWorkspaceSync?.().catch(() => undefined);
    },
    [onRefreshWorkspaceSync, requestSharedFileTreeInspection, syncDropdownOpen],
  );

  const workspaceSyncBadge = workspaceSyncDetails
    ? workspaceSyncDetails.summary.pending +
      workspaceSyncDetails.summary.syncing +
      workspaceSyncDetails.summary.failed +
      workspaceSyncDetails.summary.conflicts +
      (workspaceSyncDetails.summary.recoveryRequired ?? 0)
    : 0;

  const handleSharedFileTreeSync = useCallback(
    async (mode: SharedFileTreeSyncMode) => {
      if (!onSyncSharedFileTree || syncingSharedFileTree) {
        return;
      }
      setSyncingSharedFileTree(true);
      try {
        await onSyncSharedFileTree(mode);
      } finally {
        setSyncingSharedFileTree(false);
      }
    },
    [onSyncSharedFileTree, syncingSharedFileTree],
  );

  // Open type dropdown for toolbar "+" button  (handleToolbarNewFile removed – use ref directly)

  const renderTreeRow = ({ node, depth }: { node: ExplorerTreeNode; depth: number }) => (
    <TreeNodeItem
      modelBackend={modelBackend}
      node={node}
      depth={depth}
      activeFileId={activeFileId}
      focusedId={focusedId}
      dirtyFileIds={dirtyFileIds}
      savingFileIds={savingFileIds}
      problemCountByFileId={problemCountByFileId}
      renderNodeMeta={renderNodeMeta}
      expandedIds={expandedIds}
      selectedIds={selectedIds}
      renamingId={renamingId}
      creating={creating}
      fileOpenTrigger={fileOpenTrigger}
      onToggleExpand={toggleExpand}
      onOpenFile={onOpenFile}
      onStartRename={startRename}
      onCommitRename={commitRename}
      onCancelRename={cancelRename}
      onContextMenu={handleContextMenu}
      onCommitCreate={commitCreate}
      onCancelCreate={cancelCreate}
      onClickNode={handleNodeClick}
      dragState={dragState}
      readOnly={readOnly}
      onDragStart={!readOnly && onMoveNode ? handleDragStart : undefined}
      onDragOver={!readOnly && onMoveNode ? handleDragOver : undefined}
      onDragLeave={!readOnly && onMoveNode ? handleDragLeave : undefined}
      onDrop={!readOnly && onMoveNode ? handleDrop : undefined}
      onDragEnd={!readOnly && onMoveNode ? handleDragEnd : undefined}
      renderChildren={false}
    />
  );

  const renderVisibleTreeRow = (row: VisibleTreeRow) => {
    if (row.kind === 'node') {
      return renderTreeRow(row);
    }
    return (
      <div
        data-testid="file-explorer-empty-directory"
        data-parent-id={row.parentId}
        title={t('tree.emptyDirectory')}
        className="flex h-[22px] items-center truncate text-[11px] text-[var(--text-secondary)] opacity-60"
        style={{ paddingLeft: row.depth * 16 + 26 }}
      >
        {t('tree.emptyDirectory')}
      </div>
    );
  };

  const rootEmptyText =
    treeLoadState === 'loading'
      ? t('tree.loading')
      : treeLoadState === 'error'
        ? t('tree.loadFailed')
        : (emptyText ?? t('empty'));

  return (
    <div
      className="h-full flex flex-col text-[13px] text-[var(--text-primary)] bg-[var(--bg-sidebar)]"
      ref={containerRef}
    >
      {/* ── Section header + toolbar ── */}
      <div className="flex items-center px-3 gap-0.5" style={{ paddingTop: 10, paddingBottom: 4 }}>
        <span className="flex items-center gap-0.5 w-full">
          {!readOnly ? (
            <>
              <ToolbarBtn
                icon={FilePlus}
                title={t('toolbar.newFile')}
                onClick={(e: unknown) => {
                  const rect = (
                    e as React.MouseEvent<HTMLButtonElement>
                  ).currentTarget.getBoundingClientRect();
                  setTypeDropdown({ top: rect.bottom + 4, left: rect.left, parentId: null });
                }}
              />
              <ToolbarBtn
                icon={FolderPlus}
                title={t('toolbar.newFolder')}
                onClick={() => startCreating(null, 'directory')}
              />
              {onSyncSharedFileTree || onClearLocalDatabases ? (
                <ToolbarBtn
                  icon={syncingSharedFileTree ? Loader2 : CloudCog}
                  title={t('toolbar.syncManifest')}
                  disabled={syncingSharedFileTree}
                  badge={workspaceSyncBadge}
                  buttonRef={syncDropdownTriggerRef}
                  expanded={Boolean(syncDropdownOpen)}
                  isActive={Boolean(syncDropdownOpen)}
                  onClick={(e) => {
                    toggleSyncDropdownFromButton(e.currentTarget);
                  }}
                />
              ) : null}

              <div
                style={{
                  width: 1,
                  height: 14,
                  margin: '0 2px',
                  background: 'var(--color-border-ide)',
                  opacity: 0.5,
                }}
              />
            </>
          ) : null}

          <div
            className="flex items-center"
            style={{
              background: filterType !== 'all' ? 'var(--color-hover-bg)' : 'transparent',
              borderRadius: 4,
            }}
          >
            <ToolbarBtn
              icon={Filter}
              title={t('filter.view', '视图过滤')}
              isActive={filterType !== 'all'}
              onClick={(e: unknown) => {
                const rect = (
                  e as React.MouseEvent<HTMLButtonElement>
                ).currentTarget.getBoundingClientRect();
                setSortDropdownOpen(null);
                setSyncDropdownOpen(null);
                setFilterDropdownOpen({ top: rect.bottom + 4, left: rect.left });
              }}
            />
            {filterType !== 'all' &&
              (() => {
                const entry = getExplorerEntry(filterType);
                if (!entry) return null;
                const ActiveIcon = entry.icon;
                const resolved = t(entry.activeLabelKey);
                return (
                  <span title={resolved} style={{ display: 'flex', alignItems: 'center' }}>
                    <ActiveIcon
                      size={16}
                      style={{ color: 'var(--color-primary)', marginRight: 6, marginLeft: 2 }}
                    />
                  </span>
                );
              })()}
          </div>

          <ToolbarBtn
            icon={sortOrder === 'asc' ? ArrowUp : ArrowDown}
            title={t('sort.settings', {
              field: t(SORT_FIELDS.find((field) => field.key === sortBy)!.labelKey),
              direction: t(sortOrder === 'asc' ? 'sort.asc' : 'sort.desc'),
            })}
            buttonRef={sortDropdownTriggerRef}
            expanded={Boolean(sortDropdownOpen)}
            isActive={Boolean(sortDropdownOpen)}
            onClick={(event) => {
              if (sortDropdownOpen) {
                setSortDropdownOpen(null);
                return;
              }
              const rect = event.currentTarget.getBoundingClientRect();
              setFilterDropdownOpen(null);
              setSyncDropdownOpen(null);
              setSortDropdownOpen({ top: rect.bottom + 4, left: rect.left });
            }}
          />

          <div
            style={{
              width: 1,
              height: 14,
              margin: '0 2px',
              background: 'var(--color-border-ide)',
              opacity: 0.5,
            }}
          />

          <ToolbarBtn icon={RefreshCw} title={t('toolbar.refresh')} onClick={onRefresh} />
          <ToolbarBtn
            icon={ChevronsDownUp}
            title={t('toolbar.collapseAll')}
            onClick={collapseAll}
          />
          {toolbarExtra ? (
            <span className="ml-auto flex min-w-0 items-center">{toolbarExtra}</span>
          ) : null}
        </span>
      </div>

      {/* ── Tree ── */}
      <div
        ref={treeScrollRef}
        className="flex-1 overflow-auto outline-none"
        tabIndex={0}
        onKeyDown={handleTreeKeyDown}
        onContextMenu={readOnly ? suppressContextMenu : handleRootContextMenu}
        onDragOver={readOnly ? undefined : handleTreeContainerDragOver}
        onDrop={readOnly ? undefined : handleTreeContainerDrop}
        onDragEnd={readOnly ? undefined : handleDragEnd}
      >
        {displayTree.length === 0 && !showRootCreateInput ? (
          <div className="px-4 pt-6 text-[11px] text-[var(--text-secondary)] opacity-60">
            {rootEmptyText}
          </div>
        ) : (
          <>
            {processedTree.length === 0 && treeLoadState !== 'ready' && !showRootCreateInput ? (
              <div className="px-4 py-3 text-[11px] text-[var(--text-secondary)] opacity-60">
                {rootEmptyText}
              </div>
            ) : null}
            {shouldVirtualizeTree ? (
              <div
                style={{
                  height: treeVirtualizer.getTotalSize(),
                  position: 'relative',
                  width: '100%',
                }}
              >
                {treeVirtualizer.getVirtualItems().map((virtualRow) => {
                  const row = visibleTreeRows[virtualRow.index];
                  return row ? (
                    <div
                      key={row.kind === 'node' ? row.node.id : `empty-directory:${row.parentId}`}
                      data-index={virtualRow.index}
                      ref={treeVirtualizer.measureElement}
                      style={{
                        left: 0,
                        position: 'absolute',
                        top: 0,
                        transform: `translateY(${virtualRow.start}px)`,
                        width: '100%',
                      }}
                    >
                      {renderVisibleTreeRow(row)}
                    </div>
                  ) : null;
                })}
              </div>
            ) : (
              visibleTreeRows.map((row) => (
                <React.Fragment
                  key={row.kind === 'node' ? row.node.id : `empty-directory:${row.parentId}`}
                >
                  {renderVisibleTreeRow(row)}
                </React.Fragment>
              ))
            )}
            {showRootCreateInput && (
              <InlineCreateInput
                modelBackend={modelBackend}
                depth={0}
                type={creating.type}
                docType={creating.docType}
                onCommit={commitCreate}
                onCancel={cancelCreate}
              />
            )}
          </>
        )}
      </div>

      {clipboardCopyResult && (
        <div
          role={clipboardCopyResult.status === 'copied' ? 'status' : 'alert'}
          className="shrink-0 px-3 py-2 text-[12px]"
          style={{
            color:
              clipboardCopyResult.status === 'copied'
                ? 'var(--text-secondary)'
                : 'var(--color-danger)',
          }}
        >
          {t(`clipboard.${clipboardCopyResult.target}.${clipboardCopyResult.status}`)}
        </div>
      )}

      {/* ── Context Menu ── */}
      {!readOnly &&
        contextMenu.open &&
        createPortal(
          <ContextMenuPanel
            contextMenu={contextMenu}
            closeContextMenu={closeContextMenu}
            startCreating={startCreating}
            startRename={startRename}
            openDirectoryAction={openDirectoryAction}
            canMoveNode={Boolean(onMoveNode)}
            canCopyNode={Boolean(onCopyNode)}
            onCopyText={handleCopyText}
            handleDeleteNodes={handleDeleteNodes}
            handleRestoreRecycleNodes={handleRestoreRecycleNodes}
            handleRefreshRecycleBin={handleRefreshRecycleBin}
            handleClearRecycleBin={handleClearRecycleBin}
            startLocateReferences={onLocateReferences ? startLocateReferences : undefined}
            startLocatePageReferences={
              onLocatePageReferences ? (target) => startLocateReferences(target, 'page') : undefined
            }
            startLocateFlowReferences={
              onLocateFlowReferences ? (target) => startLocateReferences(target, 'flow') : undefined
            }
            startLocateApiReferences={
              onLocateApiReferences ? (target) => startLocateReferences(target, 'api') : undefined
            }
          />,
          document.body,
        )}

      {directoryAction && (
        <DirectoryPickerDialog
          mode={directoryAction.mode}
          sourceName={directoryAction.sourceName}
          options={directoryPickerOptions}
          selectedParentId={directoryAction.selectedParentId}
          onSelect={(parentId) =>
            setDirectoryAction((previous) =>
              previous ? { ...previous, selectedParentId: parentId } : previous,
            )
          }
          onConfirm={confirmDirectoryAction}
          onCancel={() => setDirectoryAction(null)}
        />
      )}

      {referencesState && (
        <ReferencesDialog
          state={referencesState}
          onOpenSource={(sourceFileId) => {
            setReferencesState(null);
            onOpenFile(sourceFileId);
          }}
          onClose={() => {
            locateRequestSeqRef.current += 1;
            setReferencesState(null);
          }}
        />
      )}

      {/* ── File type dropdown (toolbar + button) ── */}
      {!readOnly && typeDropdown && (
        <DocTypeDropdown
          top={typeDropdown.top}
          left={typeDropdown.left}
          onSelect={(entry) => startCreating(typeDropdown.parentId, 'file', entry)}
          onClose={() => setTypeDropdown(null)}
        />
      )}

      {/* ── Shared file tree manifest sync dropdown ── */}
      {!readOnly && (onSyncSharedFileTree || onClearLocalDatabases) && syncDropdownOpen && (
        <SharedFileTreeSyncDropdown
          key={recoveryWorkspaceId}
          tree={tree}
          top={syncDropdownOpen.top}
          left={syncDropdownOpen.left}
          syncing={syncingSharedFileTree}
          inspection={sharedFileTreeInspection}
          inspectionLoading={sharedFileTreeInspectionLoading}
          inspectionError={sharedFileTreeInspectionError}
          workspaceSyncDetails={workspaceSyncDetails}
          workspaceSyncLoading={workspaceSyncLoading}
          workspaceSyncError={workspaceSyncError}
          onRefreshWorkspaceSync={onRefreshWorkspaceSync}
          onRetrySyncOperation={onRetrySyncOperation}
          onDiscardSyncOperation={onDiscardSyncOperation}
          onOpenSyncRecovery={onOpenSyncRecovery}
          onResolveWorkspaceConflict={onResolveWorkspaceConflict}
          confirmAction={confirmDelete}
          onSelect={
            onSyncSharedFileTree ? (mode) => void handleSharedFileTreeSync(mode) : undefined
          }
          onClearLocalDatabases={onClearLocalDatabases}
          onRecoverFiles={() => setRecoveryDialogWorkspace(recoveryWorkspaceId ?? '')}
          onViewLocalConflict={
            onReadLocalConflictFile
              ? (conflictId) =>
                  setLocalConflictDialog({ workspace: recoveryWorkspaceId ?? '', conflictId })
              : undefined
          }
          onClose={() => setSyncDropdownOpen(null)}
          triggerRef={syncDropdownTriggerRef}
          t={(k, def, values) => {
            const r = values ? t(k, values) : t(k);
            if (r !== k) {
              return r;
            }
            return Object.entries(values ?? {}).reduce(
              (text, [key, value]) => text.replace(`{{${key}}}`, String(value)),
              def,
            );
          }}
        />
      )}

      {!readOnly &&
        onSyncSharedFileTree &&
        createPortal(
          <WorkspaceReconciliationDialog
            workspaceId={recoveryWorkspaceId}
            applicationName={recoveryApplicationName}
            open={recoveryDialogWorkspace === (recoveryWorkspaceId ?? '')}
            onInspectRemoteFiles={onInspectRemoteFiles}
            onRecoverRemoteFiles={onRecoverRemoteFiles}
            onClose={() => setRecoveryDialogWorkspace(null)}
          />,
          document.body,
        )}
      {localConflictDialog &&
        localConflictDialog.workspace === (recoveryWorkspaceId ?? '') &&
        onReadLocalConflictFile &&
        createPortal(
          <LocalConflictFileDialog
            conflictId={localConflictDialog.conflictId}
            onRead={onReadLocalConflictFile}
            onClose={() => setLocalConflictDialog(undefined)}
          />,
          document.body,
        )}

      {/* ── View filter dropdown ── */}
      {filterDropdownOpen && (
        <FilterDropdown
          top={filterDropdownOpen.top}
          left={filterDropdownOpen.left}
          filterType={filterType}
          setFilterType={setFilterType}
          visibleDocTypes={visibleFilterTypeSet}
          onClose={() => setFilterDropdownOpen(null)}
          t={(k, def) => {
            const r = t(k);
            return r === k ? def : r;
          }}
        />
      )}

      {/* ── Sort field and direction dropdown ── */}
      {sortDropdownOpen && (
        <SortDropdown
          top={sortDropdownOpen.top}
          left={sortDropdownOpen.left}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSelect={(field) => {
            setSortOrder(field === sortBy ? (sortOrder === 'asc' ? 'desc' : 'asc') : 'asc');
            setSortBy(field);
          }}
          onClose={() => setSortDropdownOpen(null)}
          triggerRef={sortDropdownTriggerRef}
          t={(key, fallback) => {
            const result = t(key);
            return result === key ? fallback : result;
          }}
        />
      )}

      {/* ── Dialog portal ── */}
      {dialogPortal}
    </div>
  );
}
