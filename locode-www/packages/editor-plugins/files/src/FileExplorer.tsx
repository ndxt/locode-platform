import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  FileCode,
  FileText,
  FileJson,
  Folder,
  FolderOpen,
  FolderPlus,
  RefreshCw,
  ChevronsDownUp,
  FileDown,
  Trash2,
  Pencil,
  Save,
  Database,
  Workflow,
  BookOpen,
  FilePlus,
  FileUp,
  Plug,
  Filter,
  Check,
  ArrowUp,
  ArrowDown,
  Loader2,
  Smartphone,
} from 'lucide-react';
import type { FSTreeNode, FileType } from '@shenbi/editor-core';
import { FloatingTooltip, TooltipButton } from '@shenbi/editor-ui';
import { useTranslation } from '@shenbi/i18n';
import './i18n';

export interface FileExplorerProps {
  tree: FSTreeNode[];
  activeFileId: string | undefined;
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
  onOpenFile: (fileId: string) => void;
  onCreateFile: (parentId: string | null, name: string, fileType: FileType) => void;
  onCreateDirectory: (parentId: string | null, name: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onRenameNode: (nodeId: string, newName: string) => void;
  onRefresh: () => void;
  onExportProject?: (() => void | Promise<void>) | undefined;
  onImportProject?:
    | ((event: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>)
    | undefined;
  onMoveNode?: (nodeId: string, newParentId: string | null, afterNodeId: string | null) => void;
  confirmDelete?: ((message: string) => boolean | Promise<boolean>) | undefined;
  dialogPortal?: React.ReactNode;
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
  fileType?: FileType | undefined;
}

type FileExplorerFilterType = 'all' | 'page' | 'mobile' | 'api' | 'md';

// ─── File type definitions ───────────────────────────────────────────────────

interface FileTypeOption {
  fileType: FileType;
  labelZh: string;
  labelEn: string;
  icon: React.ElementType;
  iconColor: string;
}

const HIDDEN_EXPLORER_FILE_TYPES = new Set<FileType>(['db']);

const FILE_TYPE_OPTIONS: FileTypeOption[] = [
  { fileType: 'page', labelZh: '页面', labelEn: 'Page', icon: FileCode, iconColor: 'text-primary' },
  {
    fileType: 'mobile',
    labelZh: '手机',
    labelEn: 'Mobile',
    icon: Smartphone,
    iconColor: 'text-indigo-400',
  },
  { fileType: 'api', labelZh: 'API', labelEn: 'API', icon: Plug, iconColor: 'text-green-400' },
  {
    fileType: 'flow',
    labelZh: '流程',
    labelEn: 'Flow',
    icon: Workflow,
    iconColor: 'text-purple-400',
  },
  {
    fileType: 'db',
    labelZh: '数据表',
    labelEn: 'DB',
    icon: Database,
    iconColor: 'text-yellow-400',
  },
  {
    fileType: 'dict',
    labelZh: '字典',
    labelEn: 'Dict',
    icon: BookOpen,
    iconColor: 'text-orange-400',
  },
  {
    fileType: 'md',
    labelZh: '文档',
    labelEn: 'Markdown',
    icon: FileText,
    iconColor: 'text-sky-400',
  },
];

const FILE_CREATION_OPTIONS = FILE_TYPE_OPTIONS.filter((option) =>
  ['page', 'mobile', 'api', 'md'].includes(option.fileType),
);

const FILE_TYPE_ORDER: Record<string, number> = {
  page: 1,
  mobile: 2,
  api: 3,
  flow: 4,
  db: 5,
  dict: 6,
  md: 7,
};

function getFileIcon(fileType?: FileType): React.ElementType {
  switch (fileType) {
    case 'page':
      return FileCode;
    case 'mobile':
      return Smartphone;
    case 'api':
      return Plug;
    case 'flow':
      return Workflow;
    case 'db':
      return Database;
    case 'dict':
      return BookOpen;
    case 'md':
      return FileText;
    default:
      return FileCode;
  }
}

// Returns CSS color string for inline style (not a Tailwind class)
function getFileIconColorValue(fileType?: FileType, _isActive?: boolean): string {
  switch (fileType) {
    case 'page':
      return '#519aba';
    case 'mobile':
      return '#818cf8';
    case 'api':
      return '#4ade80';
    case 'flow':
      return '#c084fc';
    case 'db':
      return '#facc15';
    case 'dict':
      return '#fb923c';
    case 'md':
      return '#38bdf8';
    default:
      return '#519aba';
  }
}

// Helper: returns inline color for file type icons
function getFileTypeColor(fileType: FileType): string {
  switch (fileType) {
    case 'page':
      return '#519aba';
    case 'mobile':
      return '#818cf8';
    case 'api':
      return '#4ade80';
    case 'flow':
      return '#c084fc';
    case 'db':
      return '#facc15';
    case 'dict':
      return '#fb923c';
    case 'md':
      return '#38bdf8';
    default:
      return '#519aba';
  }
}

function filterHiddenExplorerNodes(nodes: FSTreeNode[]): FSTreeNode[] {
  return nodes.flatMap((node) => {
    if (node.type === 'directory') {
      const rawChildren = node.children ?? [];
      const visibleChildren = filterHiddenExplorerNodes(rawChildren);
      return [
        {
          ...node,
          ...(node.children ? { children: visibleChildren } : {}),
        },
      ];
    }

    if (node.fileType && HIDDEN_EXPLORER_FILE_TYPES.has(node.fileType)) {
      return [];
    }

    return [node];
  });
}

// Reusable context menu item with inline hover
function MenuItemBtn({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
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
        cursor: 'pointer',
        textAlign: 'left',
        color: hover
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

function FileTypeDropdown({
  top,
  left,
  onSelect,
  onClose,
}: {
  top: number;
  left: number;
  onSelect: (ft: FileType) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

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
      {FILE_CREATION_OPTIONS.map((opt) => (
        <MenuItemBtn
          key={opt.fileType}
          onClick={() => {
            onSelect(opt.fileType);
            onClose();
          }}
        >
          <opt.icon
            size={14}
            style={{ color: getFileTypeColor(opt.fileType), flexShrink: 0, minWidth: 24 }}
          />
          <span>{opt.labelZh}</span>
        </MenuItemBtn>
      ))}
    </div>
  );
}

// ─── Filter & Sort dropdown ───────────────────────────────────────────────────

function FilterSortDropdown({
  top,
  left,
  filterType,
  setFilterType,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
  onClose,
  t,
}: {
  top: number;
  left: number;
  filterType: FileExplorerFilterType;
  setFilterType: (ft: FileExplorerFilterType) => void;
  sortBy: 'name' | 'type' | 'updatedAt';
  setSortBy: (sb: 'name' | 'type' | 'updatedAt') => void;
  sortOrder: 'asc' | 'desc';
  setSortOrder: (so: 'asc' | 'desc') => void;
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
        <span>{t('filter.all', '全部')}</span>
      </MenuItemBtn>
      <MenuItemBtn
        onClick={() => {
          setFilterType('page');
        }}
      >
        <span style={{ width: 14 }}>
          {filterType === 'page' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('filter.page', '页面')}</span>
      </MenuItemBtn>
      <MenuItemBtn
        onClick={() => {
          setFilterType('mobile');
        }}
      >
        <span style={{ width: 14 }}>
          {filterType === 'mobile' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('filter.mobile', '手机')}</span>
      </MenuItemBtn>
      <MenuItemBtn
        onClick={() => {
          setFilterType('api');
        }}
      >
        <span style={{ width: 14 }}>
          {filterType === 'api' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('filter.api', '接口')}</span>
      </MenuItemBtn>
      <MenuItemBtn
        onClick={() => {
          setFilterType('md');
        }}
      >
        <span style={{ width: 14 }}>
          {filterType === 'md' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('filter.md', '文档')}</span>
      </MenuItemBtn>
      <div style={{ margin: '4px 4px', height: 1, background: 'var(--border-ide)' }} />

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
        {t('sort.field', '文件排序')}
      </div>
      <MenuItemBtn
        onClick={() => {
          setSortBy('name');
        }}
      >
        <span style={{ width: 14 }}>
          {sortBy === 'name' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('sort.name', '文件名')}</span>
      </MenuItemBtn>
      <MenuItemBtn
        onClick={() => {
          setSortBy('type');
        }}
      >
        <span style={{ width: 14 }}>
          {sortBy === 'type' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('sort.type', '类型')}</span>
      </MenuItemBtn>
      <MenuItemBtn
        onClick={() => {
          setSortBy('updatedAt');
        }}
      >
        <span style={{ width: 14 }}>
          {sortBy === 'updatedAt' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('sort.time', '修改时间')}</span>
      </MenuItemBtn>

      <div style={{ margin: '4px 4px', height: 1, background: 'var(--border-ide)' }} />

      <MenuItemBtn
        onClick={() => {
          setSortOrder('asc');
        }}
      >
        <span style={{ width: 14 }}>
          {sortOrder === 'asc' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('sort.changeDesc', '升序排列')}</span>
      </MenuItemBtn>
      <MenuItemBtn
        onClick={() => {
          setSortOrder('desc');
        }}
      >
        <span style={{ width: 14 }}>
          {sortOrder === 'desc' && <Check size={14} color="var(--color-primary)" />}
        </span>
        <span>{t('sort.changeAsc', '降序排列')}</span>
      </MenuItemBtn>
    </div>
  );
}

// ─── Inline create input ──────────────────────────────────────────────────────

function InlineCreateInput({
  depth,
  type,
  fileType,
  onCommit,
  onCancel,
}: {
  depth: number;
  type: 'file' | 'directory';
  fileType?: FileType | undefined;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const committedRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const commit = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    if (value.trim()) {
      onCommit(value.trim());
    } else {
      onCancel();
    }
  };

  const Icon = type === 'directory' ? Folder : getFileIcon(fileType);
  const iconColorValue = type === 'directory' ? '#e8c17a' : getFileIconColorValue(fileType);

  return (
    <div
      className="relative flex h-[22px] items-center gap-[3px] px-2 text-[13px]"
      style={{ paddingLeft: `${depth * 16 + 8}px` }}
    >
      {Array.from({ length: depth }, (_, i) => (
        <span
          key={i}
          className="absolute top-0 bottom-0 w-px bg-[var(--border-ide)] opacity-40"
          style={{ left: `${i * 16 + 16}px` }}
        />
      ))}
      <Icon size={14} style={{ flexShrink: 0, color: iconColorValue }} />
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
        onBlur={commit}
      />
    </div>
  );
}

// ─── Tree node item ───────────────────────────────────────────────────────────

interface TreeNodeItemProps {
  node: FSTreeNode;
  depth: number;
  activeFileId: string | undefined;
  focusedId: string | undefined;
  dirtyFileIds: Set<string> | undefined;
  savingFileIds: Set<string> | undefined;
  problemCountByFileId?: Record<string, number> | undefined;
  expandedIds: Set<string>;
  selectedIds: Set<string>;
  renamingId: string | undefined;
  creating: CreatingState | null;
  onToggleExpand: (id: string) => void;
  onOpenFile: (fileId: string) => void;
  onStartRename: (id: string) => void;
  onCommitRename: (id: string, newName: string) => void;
  onCancelRename: () => void;
  onContextMenu: (event: React.MouseEvent, node: FSTreeNode) => void;
  onCommitCreate: (name: string) => void;
  onCancelCreate: () => void;
  onClickNode: (event: React.MouseEvent, node: FSTreeNode) => boolean;
  dragState: DragState | null;
  onDragStart?: ((e: React.DragEvent, nodeId: string) => void) | undefined;
  onDragOver?: ((e: React.DragEvent, node: FSTreeNode, isExpanded: boolean) => void) | undefined;
  onDragLeave?: ((e: React.DragEvent) => void) | undefined;
  onDrop?: ((e: React.DragEvent, node: FSTreeNode, isExpanded: boolean) => void) | undefined;
  onDragEnd?: ((e: React.DragEvent) => void) | undefined;
}

function TreeNodeItem({
  node,
  depth,
  activeFileId,
  focusedId,
  dirtyFileIds,
  savingFileIds,
  problemCountByFileId,
  expandedIds,
  selectedIds,
  renamingId,
  creating,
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
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: TreeNodeItemProps) {
  const { t } = useTranslation('pluginFiles');
  const isDir = node.type === 'directory';
  const isExpanded = expandedIds.has(node.id);
  const isActive = node.id === activeFileId;
  const isFocused = node.id === focusedId;
  const isSelected = selectedIds.has(node.id);
  const isDirty = !isDir && dirtyFileIds?.has(node.id);
  const isSaving = !isDir && savingFileIds?.has(node.id);
  const problemCount = !isDir ? (problemCountByFileId?.[node.id] ?? 0) : 0;
  const hasProblems = problemCount > 0;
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
    const shouldOpenOrToggle = onClickNode(event, node);
    if (!shouldOpenOrToggle) {
      return;
    }
    if (isDir) {
      onToggleExpand(node.id);
    } else {
      onOpenFile(node.id);
    }
  };

  const handleDoubleClick = () => {
    if (!isRenaming) onStartRename(node.id);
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

  const Icon = isDir ? (isExpanded ? FolderOpen : Folder) : getFileIcon(node.fileType);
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
    : isActive
      ? 'var(--text-primary)'
      : isDirty
        ? 'var(--text-primary)'
        : 'var(--text-secondary)';

  return (
    <>
      <div
        ref={rowRef}
        className="relative flex cursor-pointer select-none items-center"
        style={{
          height: 22,
          fontSize: 13,
          paddingLeft: depth * 16 + 4,
          background: rowBgColor,
          color: textColor,
          opacity: isDragSource ? 0.4 : 1,
          outline: isFocused && !isActive ? '1px solid var(--color-primary-bg)' : 'none',
          outlineOffset: -1,
          transition: 'background 0.1s',
        }}
        draggable={!isRenaming && !!onDragStart}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => onContextMenu(e, node)}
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

        <Icon
          size={16}
          style={{
            marginRight: 6,
            flexShrink: 0,
            color: isDir
              ? isExpanded
                ? '#dcb67a'
                : '#e8c17a'
              : getFileIconColorValue(node.fileType, isActive),
          }}
        />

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
          <span className="flex flex-1 items-center truncate gap-1.5" title={node.name}>
            <span className={`truncate ${isDirty ? 'italic' : ''}`}>{node.name}</span>
            {hasProblems ? (
              <span
                className="inline-flex h-[15px] min-w-[15px] shrink-0 items-center justify-center rounded-full border border-red-500/40 bg-red-500/20 px-1 text-[10px] text-red-500"
                title={`${problemCount} errors`}
              >
                {problemCount > 99 ? '99+' : problemCount}
              </span>
            ) : null}
            {isSaving ? (
              <span
                className="shrink-0"
                data-testid="file-explorer-saving-indicator"
                title={t('status.savingShort')}
              >
                <Loader2 size={11} className="animate-spin text-primary" />
              </span>
            ) : isDirty ? (
              <span
                className="inline-block h-[6px] w-[6px] shrink-0 rounded-full bg-[var(--text-secondary)] opacity-80"
                title="未保存"
              />
            ) : null}
          </span>
        )}

        {/* Hover action buttons */}
        {!isRenaming && isDir && rowHover && (
          <span className="ml-auto flex items-center gap-0.5 px-1">
            <FloatingTooltip label="新建文件">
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
          {node.children?.map((child) => (
            <TreeNodeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              activeFileId={activeFileId}
              focusedId={focusedId}
              dirtyFileIds={dirtyFileIds}
              savingFileIds={savingFileIds}
              problemCountByFileId={problemCountByFileId}
              expandedIds={expandedIds}
              selectedIds={selectedIds}
              renamingId={renamingId}
              creating={creating}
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
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onDragEnd={onDragEnd}
            />
          ))}
          {showCreateInput && (
            <InlineCreateInput
              depth={depth + 1}
              type={creating.type}
              fileType={creating.fileType}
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
  node: FSTreeNode | null;
  targetParentId: string | null;
  selectedNodeIds: string[];
}

// ─── Toolbar icon button ──────────────────────────────────────────────────────

function ToolbarBtn({
  icon: Icon,
  title,
  onClick,
  disabled,
  isActive,
}: {
  icon: React.ElementType;
  title: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement> | undefined;
  disabled?: boolean | undefined;
  isActive?: boolean | undefined;
}) {
  const [hover, setHover] = useState(false);
  return (
    <TooltipButton
      label={title}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={`
        flex h-[22px] w-[22px] items-center justify-center rounded border-0 transition-all
        ${isActive && !disabled ? 'bg-[var(--color-hover-bg)] text-[var(--color-primary)]' : ''}
        ${!isActive && hover && !disabled ? 'bg-[var(--color-hover-bg)] text-[var(--color-text-primary)]' : ''}
        ${!hover && !isActive && !disabled ? 'text-[var(--color-text-secondary)]' : ''}
        ${disabled ? 'opacity-30' : ''}
      `}
    >
      <Icon size={15} />
    </TooltipButton>
  );
}

// ─── Context Menu Panel with state-based submenu ────────────────────────────

function ContextMenuPanel({
  contextMenu,
  closeContextMenu,
  startCreating,
  startRename,
  handleDeleteNodes,
}: {
  contextMenu: ContextMenuState;
  closeContextMenu: () => void;
  startCreating: (
    parentId: string | null,
    type: 'file' | 'directory',
    fileType?: FileType | undefined,
  ) => void;
  startRename: (id: string) => void;
  handleDeleteNodes: (ids: string[]) => void;
}) {
  const { t } = useTranslation('pluginFiles');
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const submenuTimer = useRef<number | undefined>(undefined);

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
    left: contextMenu.x,
    top: contextMenu.y,
  };

  const subStyle: React.CSSProperties = {
    position: 'absolute',
    left: 'calc(100% - 4px)',
    top: 0,
    minWidth: 200,
    borderRadius: 5,
    border: '1px solid var(--color-border-ide)',
    background: 'var(--color-bg-panel)',
    padding: '4px 0',
    boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
  };

  return (
    <div style={panelStyle} onClick={(e) => e.stopPropagation()}>
      {/* New File -> submenu */}
      <div style={{ position: 'relative' }} onMouseEnter={openSubmenu} onMouseLeave={closeSubmenu}>
        <MenuItemBtn>
          <FilePlus size={14} style={{ color: 'var(--color-text-secondary)' }} />
          <span style={{ flex: 1 }}>{t('menu.newFile')}</span>
          <ChevronRight size={14} style={{ color: 'var(--color-text-secondary)' }} />
        </MenuItemBtn>
        {submenuOpen && (
          <div style={subStyle} onMouseEnter={keepSubmenu} onMouseLeave={closeSubmenu}>
            {FILE_CREATION_OPTIONS.map((opt) => (
              <MenuItemBtn
                key={opt.fileType}
                onClick={() => {
                  closeContextMenu();
                  startCreating(contextMenu.targetParentId, 'file', opt.fileType);
                }}
              >
                <opt.icon size={14} style={{ color: getFileTypeColor(opt.fileType) }} />
                <span>{opt.labelZh}</span>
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
  tree,
  activeFileId,
  dirtyFileIds,
  savingFileIds,
  problemCountByFileId,
  canSaveActiveFile,
  onSaveActiveFile,
  initialExpandedIds,
  initialFocusedId,
  onExpandedIdsChange,
  onFocusedIdChange,
  onOpenFile,
  onCreateFile,
  onCreateDirectory,
  onDeleteNode,
  onRenameNode,
  onRefresh,
  onExportProject,
  onImportProject,
  onMoveNode,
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
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const autoExpandTimerRef = useRef<number | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const newFileBtnRef = useRef<HTMLButtonElement>(null);
  const projectZipInputRef = useRef<HTMLInputElement>(null);
  const [toolbarHover, setToolbarHover] = useState(false);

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

  const [filterType, setFilterType] = useState<FileExplorerFilterType>('all');
  const [sortBy, setSortBy] = useState<'name' | 'type' | 'updatedAt'>('type');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const visibleTree = useMemo(() => filterHiddenExplorerNodes(tree), [tree]);

  const processedTree = useMemo(() => {
    const sortNodes = (nodes: FSTreeNode[]): FSTreeNode[] => {
      const sorted = [...nodes].sort((a, b) => {
        if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
        let cmp = 0;
        if (sortBy === 'name') {
          cmp = a.name.localeCompare(b.name);
        } else if (sortBy === 'type') {
          const orderA = a.fileType ? (FILE_TYPE_ORDER[a.fileType] ?? 99) : 99;
          const orderB = b.fileType ? (FILE_TYPE_ORDER[b.fileType] ?? 99) : 99;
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

    const filterNodes = (nodes: FSTreeNode[]): FSTreeNode[] => {
      const filtered: FSTreeNode[] = [];
      for (const node of nodes) {
        if (node.type === 'directory') {
          const processedChildren = node.children ? filterNodes(node.children) : [];
          if (filterType === 'all' || processedChildren.length > 0) {
            filtered.push({ ...node, children: sortNodes(processedChildren) });
          }
        } else {
          if (filterType === 'all' || node.fileType === filterType) {
            filtered.push(node);
          }
        }
      }
      return sortNodes(filtered);
    };
    return filterNodes(visibleTree);
  }, [visibleTree, filterType, sortBy, sortOrder]);

  // ── Flatten visible nodes for keyboard nav ──
  const flatVisibleNodes = useMemo(() => {
    const result: FSTreeNode[] = [];
    const walk = (nodes: FSTreeNode[]) => {
      for (const n of nodes) {
        result.push(n);
        if (n.type === 'directory' && expandedIds.has(n.id) && n.children) {
          walk(n.children);
        }
      }
    };
    walk(processedTree);
    return result;
  }, [processedTree, expandedIds]);

  const orderedNodeIds = useMemo(() => {
    const result: string[] = [];
    const walk = (nodes: FSTreeNode[]) => {
      for (const node of nodes) {
        result.push(node.id);
        if (node.children) {
          walk(node.children);
        }
      }
    };
    walk(processedTree);
    return result;
  }, [processedTree]);

  const availableNodeIds = useMemo(() => new Set(orderedNodeIds), [orderedNodeIds]);

  const parentLookup = useMemo(() => {
    const map = new Map<string, string | null>();
    const walk = (nodes: FSTreeNode[], parentId: string | null) => {
      for (const n of nodes) {
        map.set(n.id, parentId);
        if (n.children) walk(n.children, n.id);
      }
    };
    walk(visibleTree, null);
    return map;
  }, [visibleTree]);

  useEffect(() => {
    setExpandedIds(new Set(initialExpandedIds ?? []));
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

  // Auto-expand ancestors of active file
  useEffect(() => {
    if (!activeFileId) return;
    const ancestorIds: string[] = [];
    let cursor = parentLookup.get(activeFileId) ?? null;
    while (cursor) {
      ancestorIds.push(cursor);
      cursor = parentLookup.get(cursor) ?? null;
    }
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
  }, [activeFileId, parentLookup]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const collapseAll = useCallback(() => setExpandedIds(new Set()), []);

  const handleNodeClick = useCallback(
    (event: React.MouseEvent, node: FSTreeNode): boolean => {
      setFocusedId(node.id);
      if (event.shiftKey) {
        const anchorId = selectionAnchorId ?? focusedId ?? node.id;
        const anchorIndex = flatVisibleNodes.findIndex((item) => item.id === anchorId);
        const nodeIndex = flatVisibleNodes.findIndex((item) => item.id === node.id);
        if (anchorIndex >= 0 && nodeIndex >= 0) {
          const [start, end] =
            anchorIndex < nodeIndex ? [anchorIndex, nodeIndex] : [nodeIndex, anchorIndex];
          setSelectedIds(new Set(flatVisibleNodes.slice(start, end + 1).map((item) => item.id)));
        } else {
          setSelectedIds(new Set([node.id]));
          setSelectionAnchorId(node.id);
        }
        return false;
      }
      if (event.ctrlKey || event.metaKey) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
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
      return true;
    },
    [flatVisibleNodes, focusedId, selectionAnchorId],
  );

  const handleContextMenu = useCallback(
    (event: React.MouseEvent, node: FSTreeNode) => {
      event.preventDefault();
      event.stopPropagation();
      const targetParentId =
        node.type === 'directory' ? node.id : (parentLookup.get(node.id) ?? null);
      const nextSelectedNodeIds = selectedIds.has(node.id) ? [...selectedIds] : [node.id];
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
    [parentLookup, selectedIds],
  );

  const handleRootContextMenu = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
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
  }, []);

  const closeContextMenu = useCallback(
    () => setContextMenu((prev) => ({ ...prev, open: false })),
    [],
  );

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
    (parentId: string | null, type: 'file' | 'directory', fileType?: FileType | undefined) => {
      setCreating({ parentId, type, ...(fileType !== undefined ? { fileType } : {}) });
      if (parentId) {
        setExpandedIds((prev) => {
          if (prev.has(parentId)) return prev;
          const next = new Set(prev);
          next.add(parentId);
          return next;
        });
      }
    },
    [],
  );

  const commitCreate = useCallback(
    (name: string) => {
      if (!creating) return;
      if (creating.type === 'directory') {
        onCreateDirectory(creating.parentId, name);
      } else {
        onCreateFile(creating.parentId, name, creating.fileType ?? 'page');
      }
      setCreating(null);
    },
    [creating, onCreateDirectory, onCreateFile],
  );

  const cancelCreate = useCallback(() => setCreating(null), []);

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

  const handleDeleteNodes = useCallback(
    async (nodeIds: string[]) => {
      const requested = new Set(nodeIds);
      const orderedIds = orderedNodeIds.filter((id) => requested.has(id));
      for (const id of nodeIds) {
        if (!orderedIds.includes(id) && availableNodeIds.has(id)) {
          orderedIds.push(id);
        }
      }
      const targetNodeIds = pruneNestedNodeIds(orderedIds);
      if (targetNodeIds.length === 0) {
        return;
      }
      const message =
        orderedIds.length > 1
          ? t('confirmDeleteMultiple', { count: orderedIds.length })
          : t('confirmDelete');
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
      for (const nodeId of targetNodeIds) {
        onDeleteNode(nodeId);
      }
    },
    [availableNodeIds, confirmDelete, onDeleteNode, orderedNodeIds, pruneNestedNodeIds, t],
  );

  const startRename = useCallback((id: string) => setRenamingId(id), []);
  const commitRename = useCallback(
    (id: string, newName: string) => {
      onRenameNode(id, newName);
      setRenamingId(undefined);
    },
    [onRenameNode],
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
          if (currentNode.type === 'directory') toggleExpand(currentNode.id);
          else onOpenFile(currentNode.id);
          break;
        }
        case 'F2': {
          e.preventDefault();
          if (currentNode) startRename(currentNode.id);
          break;
        }
        case 'Delete': {
          e.preventDefault();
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
      if (renamingId || creating) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', nodeId);
      updateDragState({ dragNodeId: nodeId, targetNodeId: null, zone: 'before' });
    },
    [renamingId, creating, updateDragState],
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent, node: FSTreeNode, isExpanded_: boolean) => {
      e.preventDefault();
      e.stopPropagation();
      const ds = dragStateRef.current;
      if (!ds) return;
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
    [isAncestor, clearAutoExpandTimer, updateDragState],
  );

  const handleDragLeave = useCallback(
    (e: React.DragEvent) => {
      if ((e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) return;
      clearAutoExpandTimer();
    },
    [clearAutoExpandTimer],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent, targetNode: FSTreeNode, _isExpanded: boolean) => {
      e.preventDefault();
      e.stopPropagation();
      clearAutoExpandTimer();
      const ds = dragStateRef.current;
      if (!ds || !onMoveNode) {
        updateDragState(null);
        return;
      }
      const { dragNodeId, zone } = ds;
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
      onMoveNode(dragNodeId, newParentId, afterNodeId);
      updateDragState(null);
    },
    [onMoveNode, parentLookup, siblingsMap, isAncestor, clearAutoExpandTimer, updateDragState],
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
      const rootSiblings = siblingsMap.get(null) ?? [];
      const lastRoot = rootSiblings.length > 0 ? rootSiblings[rootSiblings.length - 1] : null;
      const afterNodeId = lastRoot ? lastRoot.id : null;
      const currentParentId = parentLookup.get(dragNodeId) ?? null;
      if (currentParentId === null && lastRoot?.id === dragNodeId) {
        updateDragState(null);
        return;
      }
      onMoveNode(dragNodeId, null, afterNodeId);
      updateDragState(null);
    },
    [onMoveNode, siblingsMap, parentLookup, clearAutoExpandTimer, updateDragState],
  );

  const showRootCreateInput = creating && creating.parentId === null;

  // Open type dropdown for toolbar "+" button  (handleToolbarNewFile removed – use ref directly)

  return (
    <div
      className="h-full flex flex-col text-[13px] text-[var(--text-primary)] bg-[var(--bg-sidebar)]"
      ref={containerRef}
    >
      {onImportProject ? (
        <input
          ref={projectZipInputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          style={{ display: 'none' }}
          onChange={onImportProject}
        />
      ) : null}
      {/* ── Section header + toolbar ── */}
      <div className="flex items-center px-3 gap-0.5" style={{ paddingTop: 10, paddingBottom: 4 }}>
        <span className="flex items-center gap-0.5 w-full">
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

          <div
            style={{
              width: 1,
              height: 14,
              margin: '0 2px',
              background: 'var(--color-border-ide)',
              opacity: 0.5,
            }}
          />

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
                setFilterDropdownOpen({ top: rect.bottom + 4, left: rect.left });
              }}
            />
            {filterType === 'page' && (
              <span
                title={t('filter.activePage', '当前过滤：页面')}
                style={{ display: 'flex', alignItems: 'center' }}
              >
                <FileCode
                  size={14}
                  style={{ color: 'var(--color-primary)', marginRight: 6, marginLeft: 2 }}
                />
              </span>
            )}
            {filterType === 'mobile' && (
              <span
                title={t('filter.activeMobile', '当前过滤：手机')}
                style={{ display: 'flex', alignItems: 'center' }}
              >
                <Smartphone
                  size={14}
                  style={{ color: 'var(--color-primary)', marginRight: 6, marginLeft: 2 }}
                />
              </span>
            )}
            {filterType === 'api' && (
              <span
                title={t('filter.activeApi', '当前过滤：接口')}
                style={{ display: 'flex', alignItems: 'center' }}
              >
                <Plug
                  size={14}
                  style={{ color: 'var(--color-primary)', marginRight: 6, marginLeft: 2 }}
                />
              </span>
            )}
            {filterType === 'md' && (
              <span
                title={t('filter.activeMd', '当前过滤：文档')}
                style={{ display: 'flex', alignItems: 'center' }}
              >
                <FileText
                  size={14}
                  style={{ color: 'var(--color-primary)', marginRight: 6, marginLeft: 2 }}
                />
              </span>
            )}
          </div>

          <ToolbarBtn
            icon={sortOrder === 'asc' ? ArrowUp : ArrowDown}
            title={
              sortOrder === 'asc'
                ? t('sort.asc', '当前：升序 (点击切换)')
                : t('sort.desc', '当前：降序 (点击切换)')
            }
            onClick={() => setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'))}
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

          {onImportProject ? (
            <ToolbarBtn
              icon={FileUp}
              title={t('toolbar.importProject')}
              onClick={() => projectZipInputRef.current?.click()}
            />
          ) : null}
          {onExportProject ? (
            <ToolbarBtn
              icon={FileDown}
              title={t('toolbar.exportProject')}
              onClick={() => {
                void onExportProject();
              }}
            />
          ) : null}
          <ToolbarBtn icon={RefreshCw} title={t('toolbar.refresh')} onClick={onRefresh} />
          <ToolbarBtn
            icon={ChevronsDownUp}
            title={t('toolbar.collapseAll')}
            onClick={collapseAll}
          />
        </span>
      </div>

      {/* ── Tree ── */}
      <div
        className="flex-1 overflow-auto outline-none"
        tabIndex={0}
        onKeyDown={handleTreeKeyDown}
        onContextMenu={handleRootContextMenu}
        onDragOver={handleTreeContainerDragOver}
        onDrop={handleTreeContainerDrop}
        onDragEnd={handleDragEnd}
      >
        {processedTree.length === 0 && !showRootCreateInput ? (
          <div className="px-4 pt-6 text-[11px] text-[var(--text-secondary)] opacity-60">
            {t('empty')}
          </div>
        ) : (
          <>
            {processedTree.map((node) => (
              <TreeNodeItem
                key={node.id}
                node={node}
                depth={0}
                activeFileId={activeFileId}
                focusedId={focusedId}
                dirtyFileIds={dirtyFileIds}
                savingFileIds={savingFileIds}
                problemCountByFileId={problemCountByFileId}
                expandedIds={expandedIds}
                selectedIds={selectedIds}
                renamingId={renamingId}
                creating={creating}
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
                onDragStart={onMoveNode ? handleDragStart : undefined}
                onDragOver={onMoveNode ? handleDragOver : undefined}
                onDragLeave={onMoveNode ? handleDragLeave : undefined}
                onDrop={onMoveNode ? handleDrop : undefined}
                onDragEnd={onMoveNode ? handleDragEnd : undefined}
              />
            ))}
            {showRootCreateInput && (
              <InlineCreateInput
                depth={0}
                type={creating.type}
                fileType={creating.fileType}
                onCommit={commitCreate}
                onCancel={cancelCreate}
              />
            )}
          </>
        )}
      </div>

      {/* ── Context Menu ── */}
      {contextMenu.open && (
        <ContextMenuPanel
          contextMenu={contextMenu}
          closeContextMenu={closeContextMenu}
          startCreating={startCreating}
          startRename={startRename}
          handleDeleteNodes={handleDeleteNodes}
        />
      )}

      {/* ── File type dropdown (toolbar + button) ── */}
      {typeDropdown && (
        <FileTypeDropdown
          top={typeDropdown.top}
          left={typeDropdown.left}
          onSelect={(ft) => startCreating(typeDropdown.parentId, 'file', ft)}
          onClose={() => setTypeDropdown(null)}
        />
      )}

      {/* ── Filter & Sort dropdown ── */}
      {filterDropdownOpen && (
        <FilterSortDropdown
          top={filterDropdownOpen.top}
          left={filterDropdownOpen.left}
          filterType={filterType}
          setFilterType={setFilterType}
          sortBy={sortBy}
          setSortBy={setSortBy}
          sortOrder={sortOrder}
          setSortOrder={setSortOrder}
          onClose={() => setFilterDropdownOpen(null)}
          t={(k, def) => {
            const r = t(k);
            return r === k ? def : r;
          }}
        />
      )}

      {/* ── Dialog portal ── */}
      {dialogPortal}
    </div>
  );
}
