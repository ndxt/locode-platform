import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import {
  type CSSProperties,
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  VscChevronRight,
  VscCloudUpload,
  VscFile,
  VscFileBinary,
  VscFileCode,
  VscFileMedia,
  VscFilePdf,
  VscFileZip,
  VscFolder,
  VscFolderOpened,
  VscNewFile,
  VscNewFolder,
  VscSearch,
  VscSettingsGear,
  VscSymbolFile,
  VscTrash,
} from 'react-icons/vsc';
import {
  SiCss,
  SiGit,
  SiHtml5,
  SiJavascript,
  SiJson,
  SiMarkdown,
  SiNpm,
  SiPnpm,
  SiTypescript,
  SiVite,
  SiVitest,
  SiVuedotjs,
  SiYaml,
} from 'react-icons/si';
import type { IconType } from 'react-icons';
import type { DirEntry } from '@local/claude-code-agent-runtime/browser';
import type { WebUiEventBus } from '../protocol.js';

export interface FileNode extends DirEntry {
  children?: FileNode[];
}

export interface FileSidebarSnapshot {
  tree: FileNode[];
  filter: string;
  loading: boolean;
  selectedFile?: string;
  revealFile?: string;
  revealToken?: number;
  canClear: boolean;
}

export interface FlatFileTreeNode {
  node: FileNode;
  depth: number;
  open: boolean;
}

export function FileSidebar({
  snapshot,
  bus,
}: {
  snapshot: FileSidebarSnapshot;
  bus: WebUiEventBus;
}) {
  useCurrentLocale();
  return (
    <FileSidebarView
      {...snapshot}
      onFilterChange={(value) => bus.publish({ type: 'workspace.filter.change', value })}
      onCreateFile={() => bus.publish({ type: 'workspace.file.create' })}
      onImportFiles={() => bus.publish({ type: 'workspace.files.import' })}
      onImportFolder={() => bus.publish({ type: 'workspace.folder.import' })}
      onClearWorkspace={() => bus.publish({ type: 'workspace.clear' })}
      onOpenFile={(path, options) => bus.publish({ type: 'file.open', path, options })}
      onDeleteFile={(path) => bus.publish({ type: 'file.delete', path })}
    />
  );
}

export function FileSidebarView({
  tree,
  filter,
  loading,
  selectedFile,
  revealFile,
  revealToken,
  canClear,
  onFilterChange,
  onCreateFile,
  onImportFiles,
  onImportFolder,
  onClearWorkspace,
  onOpenFile,
  onDeleteFile,
}: {
  tree: FileNode[];
  filter: string;
  loading: boolean;
  selectedFile?: string;
  revealFile?: string;
  revealToken?: number;
  canClear: boolean;
  onFilterChange(value: string): void;
  onCreateFile(): void;
  onImportFiles(): void;
  onImportFolder(): void;
  onClearWorkspace(): void;
  onOpenFile(path: string, options?: { pinned?: boolean }): void;
  onDeleteFile(path: string): void;
}) {
  useCurrentLocale();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const seenDirectoryPathsRef = useRef<Set<string>>(new Set());
  const pendingRevealTokenRef = useRef<number | undefined>(undefined);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() =>
    collectDefaultExpandedDirectoryPaths(tree),
  );
  const deferredFilter = useDeferredValue(filter);

  useEffect(() => {
    const directoryPaths = collectDirectoryPaths(tree);
    const firstDirectorySnapshot =
      seenDirectoryPathsRef.current.size === 0 && directoryPaths.size > 0;
    for (const path of directoryPaths) seenDirectoryPathsRef.current.add(path);
    if (firstDirectorySnapshot) setExpandedPaths(collectDefaultExpandedDirectoryPaths(tree));
  }, [tree]);

  const rows = useMemo(
    () => flattenFileTree(tree, expandedPaths, deferredFilter),
    [deferredFilter, expandedPaths, tree],
  );
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 28,
    getItemKey: (index) => rows[index]?.node.path ?? index,
    overscan: 24,
  });

  useEffect(() => {
    if (!revealFile || revealToken === undefined) return;
    pendingRevealTokenRef.current = revealToken;
    const ancestorPaths = collectAncestorDirectoryPathsForPath(tree, revealFile);
    if (ancestorPaths.length === 0) return;
    setExpandedPaths((current) => {
      let changed = false;
      const next = new Set(current);
      for (const path of ancestorPaths) {
        if (next.has(path)) continue;
        next.add(path);
        changed = true;
      }
      return changed ? next : current;
    });
  }, [revealFile, revealToken, tree]);

  useEffect(() => {
    if (!revealFile || revealToken === undefined || pendingRevealTokenRef.current !== revealToken)
      return;
    const selectedIndex = rows.findIndex(
      (row) => normalizeTreePath(row.node.path) === normalizeTreePath(revealFile),
    );
    if (selectedIndex === -1) {
      const waitingForExpansion = collectAncestorDirectoryPathsForPath(tree, revealFile).some(
        (path) => !expandedPaths.has(path),
      );
      if (!waitingForExpansion) pendingRevealTokenRef.current = undefined;
      return;
    }
    virtualizer.scrollToIndex(selectedIndex, { align: 'center' });
    pendingRevealTokenRef.current = undefined;
  }, [expandedPaths, revealFile, revealToken, rows, tree, virtualizer]);

  function toggleDirectory(path: string) {
    setExpandedPaths((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  return (
    <aside className="sidebar file-sidebar">
      <div className="file-sidebar-header">
        <strong>{i18n.t('workspace.files', { ns: 'agentChat' })}</strong>
        <div className="header-actions compact-actions">
          <button
            className="icon-button"
            onClick={onCreateFile}
            title={i18n.t('workspace.newFile', { ns: 'agentChat' })}
          >
            <VscNewFile />
          </button>
          <button
            className="icon-button"
            onClick={onImportFiles}
            title={i18n.t('workspace.importFiles', { ns: 'agentChat' })}
          >
            <VscCloudUpload />
          </button>
          <button
            className="icon-button"
            onClick={onImportFolder}
            title={i18n.t('workspace.importFolder', { ns: 'agentChat' })}
          >
            <VscNewFolder />
          </button>
          <button
            className="icon-button danger-button"
            disabled={!canClear}
            onClick={onClearWorkspace}
            title={i18n.t('workspace.clear', { ns: 'agentChat' })}
          >
            <VscTrash />
          </button>
        </div>
      </div>
      <label className="search-box file-search">
        <VscSearch className="search-icon" />
        <input
          value={filter}
          onChange={(event) => onFilterChange(event.target.value)}
          placeholder={i18n.t('workspace.filterFiles', { ns: 'agentChat' })}
        />
        <span className="kbd-hint">⌘ K</span>
      </label>
      <div className="file-tree" ref={scrollRef}>
        {loading ? (
          <div className="muted">{i18n.t('workspace.loading', { ns: 'agentChat' })}</div>
        ) : (
          <div className="virtual-file-tree" style={{ height: `${virtualizer.getTotalSize()}px` }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const row = rows[virtualRow.index];
              if (!row) return null;
              return (
                <div
                  className="virtual-file-tree-row"
                  data-index={virtualRow.index}
                  key={virtualRow.key}
                  ref={virtualizer.measureElement}
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                >
                  <FileTreeRow
                    row={row}
                    selectedFile={selectedFile}
                    onToggleDirectory={toggleDirectory}
                    onOpen={onOpenFile}
                    onDelete={onDeleteFile}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

const FileTreeRow = memo(function FileTreeRow({
  row,
  selectedFile,
  onToggleDirectory,
  onOpen,
  onDelete,
}: {
  row: FlatFileTreeNode;
  selectedFile?: string;
  onToggleDirectory(path: string): void;
  onOpen(path: string, options?: { pinned?: boolean }): void;
  onDelete(path: string): void;
}) {
  useCurrentLocale();
  const { node, depth, open } = row;
  const rowStyle = { '--tree-indent': `${depth * 12}px` } as CSSProperties;
  if (node.isDirectory) {
    return (
      <div className="tree-row-wrap" style={rowStyle}>
        <button className="tree-row tree-directory" onClick={() => onToggleDirectory(node.path)}>
          <VscChevronRight className={open ? 'chevron open' : 'chevron'} />
          <FolderIcon name={node.name} open={open} />
          <span className="tree-label">{node.name}</span>
        </button>
        <button
          className="tree-row-action"
          onClick={() => onDelete(node.path)}
          title={i18n.t('workspace.deleteFile', { ns: 'agentChat', name: node.name })}
        >
          <VscTrash />
        </button>
      </div>
    );
  }
  return (
    <div
      className={selectedFile === node.path ? 'tree-row-wrap selected' : 'tree-row-wrap'}
      style={rowStyle}
    >
      <button
        className="tree-row tree-file"
        onClick={() => onOpen(node.path)}
        onDoubleClick={() => onOpen(node.path, { pinned: true })}
      >
        <FileIcon path={node.path} />
        <span className="tree-label tree-file-name">{node.name}</span>
      </button>
      <button
        className="tree-row-action"
        onClick={() => onDelete(node.path)}
        title={i18n.t('workspace.deleteFile', { ns: 'agentChat', name: node.name })}
      >
        <VscTrash />
      </button>
    </div>
  );
});

export function collectDirectoryPaths(nodes: FileNode[]): Set<string> {
  const out = new Set<string>();
  for (const node of nodes) {
    if (!node.isDirectory) continue;
    out.add(node.path);
    for (const childPath of collectDirectoryPaths(node.children ?? [])) out.add(childPath);
  }
  return out;
}

export function collectDefaultExpandedDirectoryPaths(nodes: FileNode[]): Set<string> {
  return new Set(
    nodes.filter((node) => node.isDirectory && !node.name.startsWith('.')).map((node) => node.path),
  );
}

export function collectAncestorDirectoryPathsForFile(
  nodes: FileNode[],
  filePath: string,
): string[] {
  return collectAncestorDirectoryPathsForPath(nodes, filePath);
}

export function collectAncestorDirectoryPathsForPath(nodes: FileNode[], target: string): string[] {
  const targetPath = normalizeTreePath(target);

  function walk(currentNodes: FileNode[], ancestorPaths: string[]): string[] | undefined {
    for (const node of currentNodes) {
      if (normalizeTreePath(node.path) === targetPath) return ancestorPaths;
      if (!node.isDirectory) {
        continue;
      }

      const childAncestorPaths = [...ancestorPaths, node.path];
      const match = walk(node.children ?? [], childAncestorPaths);
      if (match) return match;
    }
    return undefined;
  }

  return walk(nodes, []) ?? [];
}

export function flattenFileTree(
  nodes: FileNode[],
  expandedPaths: ReadonlySet<string>,
  filter = '',
): FlatFileTreeNode[] {
  const needle = filter.trim().toLowerCase();
  return flattenNodes(nodes, expandedPaths, needle, 0);
}

function flattenNodes(
  nodes: FileNode[],
  expandedPaths: ReadonlySet<string>,
  needle: string,
  depth: number,
): FlatFileTreeNode[] {
  const rows: FlatFileTreeNode[] = [];
  for (const node of nodes) {
    if (!node.isDirectory) {
      if (!needle || nodeMatches(node, needle)) rows.push({ node, depth, open: false });
      continue;
    }

    if (needle) {
      const childRows = flattenNodes(node.children ?? [], expandedPaths, needle, depth + 1);
      if (nodeMatches(node, needle) || childRows.length > 0) {
        rows.push({ node, depth, open: true });
        rows.push(...childRows);
      }
      continue;
    }

    const open = expandedPaths.has(node.path);
    rows.push({ node, depth, open });
    if (open) rows.push(...flattenNodes(node.children ?? [], expandedPaths, needle, depth + 1));
  }
  return rows;
}

function nodeMatches(node: FileNode, needle: string): boolean {
  return node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle);
}

function normalizeTreePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '');
}

function FolderIcon({ name, open }: { name: string; open: boolean }) {
  useCurrentLocale();
  const Icon = open ? VscFolderOpened : VscFolder;
  return <Icon className={`tree-icon folder-icon ${folderIconClass(name)}`} aria-hidden="true" />;
}

export function FileIcon({ path }: { path: string }) {
  useCurrentLocale();
  const { Icon, className } = fileIcon(path);
  return <Icon className={`tree-icon ${className}`} aria-hidden="true" />;
}

function fileIcon(path: string): { Icon: IconType; className: string } {
  const name = fileName(path);
  const ext = fileExtension(name);

  if (name === '.gitignore' || name === '.gitattributes')
    return { Icon: SiGit, className: 'file-icon-git' };
  if (name.startsWith('.env')) return { Icon: VscSettingsGear, className: 'file-icon-env' };
  if (name === 'package.json') return { Icon: SiNpm, className: 'file-icon-npm' };
  if (name === 'pnpm-lock.yaml' || name === 'pnpm-workspace.yaml')
    return { Icon: SiPnpm, className: 'file-icon-pnpm' };
  if (name.startsWith('vite.config.')) return { Icon: SiVite, className: 'file-icon-vite' };
  if (name.startsWith('vitest.config.')) return { Icon: SiVitest, className: 'file-icon-vitest' };
  if (name.startsWith('tsconfig')) return { Icon: SiTypescript, className: 'file-icon-typescript' };

  switch (ext) {
    case 'vue':
      return { Icon: SiVuedotjs, className: 'file-icon-vue' };
    case 'ts':
    case 'tsx':
      return { Icon: SiTypescript, className: 'file-icon-typescript' };
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return { Icon: SiJavascript, className: 'file-icon-javascript' };
    case 'json':
      return { Icon: SiJson, className: 'file-icon-json' };
    case 'html':
    case 'htm':
      return { Icon: SiHtml5, className: 'file-icon-html' };
    case 'css':
      return { Icon: SiCss, className: 'file-icon-css' };
    case 'md':
    case 'mdx':
      return { Icon: SiMarkdown, className: 'file-icon-markdown' };
    case 'yaml':
    case 'yml':
      return { Icon: SiYaml, className: 'file-icon-yaml' };
    case 'pdf':
      return { Icon: VscFilePdf, className: 'file-icon-pdf' };
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'webp':
    case 'svg':
      return { Icon: VscFileMedia, className: 'file-icon-media' };
    case 'zip':
    case 'gz':
    case 'tgz':
    case 'rar':
    case '7z':
      return { Icon: VscFileZip, className: 'file-icon-archive' };
    case 'wasm':
    case 'bin':
      return { Icon: VscFileBinary, className: 'file-icon-binary' };
    case 'txt':
      return { Icon: VscSymbolFile, className: 'file-icon-text' };
    default:
      return codeLikeExtensions.has(ext)
        ? { Icon: VscFileCode, className: 'file-icon-code' }
        : { Icon: VscFile, className: 'file-icon-default' };
  }
}

function fileName(path: string): string {
  return path.split('/').filter(Boolean).at(-1)?.toLowerCase() ?? path.toLowerCase();
}

function fileExtension(name: string): string {
  const index = name.lastIndexOf('.');
  return index <= 0 ? '' : name.slice(index + 1);
}

function folderIconClass(name: string): string {
  switch (name.toLowerCase()) {
    case 'src':
    case 'source':
      return 'folder-icon-source';
    case 'components':
    case 'ui':
      return 'folder-icon-ui';
    case 'apps':
      return 'folder-icon-app';
    case 'packages':
      return 'folder-icon-package';
    case 'dist':
    case 'build':
      return 'folder-icon-build';
    case 'node_modules':
      return 'folder-icon-node';
    case 'test':
    case 'tests':
    case '__tests__':
      return 'folder-icon-test';
    case 'logs':
      return 'folder-icon-log';
    default:
      return 'folder-icon-default';
  }
}

const codeLikeExtensions = new Set([
  'c',
  'cpp',
  'cs',
  'go',
  'java',
  'kt',
  'php',
  'py',
  'rb',
  'rs',
  'sh',
  'sql',
]);
