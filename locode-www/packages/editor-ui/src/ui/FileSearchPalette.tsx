import React from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { FSTreeNode } from '@shenbi/editor-core';
import {
  FILTERABLE_TYPES,
  getExplorerKeyForFile,
  getExplorerTypeOrder,
  getFileColor,
  getFileIcon,
} from '@shenbi/editor-plugin-files';

/** Node info forwarded to the host when a file is opened from the palette. */
export interface FileSearchOpenNodeInfo {
  fileId: string;
  fileType?: string | undefined;
  docType?: string | undefined;
  remoteId?: string | undefined;
}

interface FileSearchPaletteProps {
  /** Workspace file tree (fsTree) to search; directories are flattened away. */
  tree: FSTreeNode[];
  open: boolean;
  onClose: () => void;
  onOpenFile: (fileId: string, node?: FileSearchOpenNodeInfo) => void;
}

const MAX_RENDERED_RESULTS = 100;
const ALL_FILTER_KEY = 'all';

function collectFileNodes(nodes: FSTreeNode[], output: FSTreeNode[] = []): FSTreeNode[] {
  for (const node of nodes) {
    if (node.type === 'directory') {
      if (node.children?.length) {
        collectFileNodes(node.children, output);
      }
    } else {
      output.push(node);
    }
  }
  return output;
}

function normalizeSearchValue(value: string): string {
  return value.trim().toLowerCase();
}

function getNodeMatchScore(node: FSTreeNode, normalizedQuery: string): number {
  const name = normalizeSearchValue(node.name);
  if (name.startsWith(normalizedQuery)) {
    return 90;
  }
  if (name.includes(normalizedQuery)) {
    return 60;
  }
  if (normalizeSearchValue(node.path ?? '').includes(normalizedQuery)) {
    return 30;
  }
  return 0;
}

/** Directory portion of a node path (path without the trailing file name). */
function getDirectoryPath(node: FSTreeNode): string {
  const path = node.path ?? '';
  const suffix = `/${node.name}`;
  return path.endsWith(suffix) ? path.slice(0, -suffix.length) : path;
}

function getOpenNodeInfo(node: FSTreeNode): FileSearchOpenNodeInfo {
  const remoteId = (node as { remoteId?: unknown }).remoteId;
  return {
    fileId: node.id,
    ...(node.fileType ? { fileType: node.fileType } : {}),
    ...(node.docType ? { docType: node.docType } : {}),
    ...(typeof remoteId === 'string' && remoteId ? { remoteId } : {}),
  };
}

export function FileSearchPalette({ tree, open, onClose, onOpenFile }: FileSearchPaletteProps) {
  const { t } = useTranslation('editorUi');
  const { t: tFiles } = useTranslation('pluginFiles');
  const [query, setQuery] = React.useState('');
  const [filterKey, setFilterKey] = React.useState(ALL_FILTER_KEY);
  const [isFilterMenuOpen, setIsFilterMenuOpen] = React.useState(false);
  const [selectedFileId, setSelectedFileId] = React.useState<string | undefined>(undefined);
  const filterMenuRef = React.useRef<HTMLDivElement | null>(null);
  const itemRefs = React.useRef(new Map<string, HTMLButtonElement | null>());

  React.useEffect(() => {
    if (!open) {
      setQuery('');
      setFilterKey(ALL_FILTER_KEY);
      setIsFilterMenuOpen(false);
      setSelectedFileId(undefined);
    }
  }, [open]);

  React.useEffect(() => {
    if (!isFilterMenuOpen) {
      return;
    }
    function handleClickOutside(event: MouseEvent) {
      if (filterMenuRef.current && !filterMenuRef.current.contains(event.target as Node)) {
        setIsFilterMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isFilterMenuOpen]);

  const allFiles = React.useMemo(() => collectFileNodes(tree), [tree]);

  const matchedFiles = React.useMemo(() => {
    const normalizedQuery = normalizeSearchValue(query);
    return allFiles
      .filter((node) => {
        if (
          filterKey !== ALL_FILTER_KEY &&
          getExplorerKeyForFile(node.fileType, node.docType) !== filterKey
        ) {
          return false;
        }
        if (!normalizedQuery) {
          return true;
        }
        return getNodeMatchScore(node, normalizedQuery) > 0;
      })
      .sort((left, right) => {
        if (normalizedQuery) {
          const scoreDelta =
            getNodeMatchScore(right, normalizedQuery) - getNodeMatchScore(left, normalizedQuery);
          if (scoreDelta !== 0) {
            return scoreDelta;
          }
        }
        const orderDelta =
          getExplorerTypeOrder(left.fileType, left.docType) -
          getExplorerTypeOrder(right.fileType, right.docType);
        if (orderDelta !== 0) {
          return orderDelta;
        }
        return left.name.localeCompare(right.name);
      })
      .slice(0, MAX_RENDERED_RESULTS);
  }, [allFiles, filterKey, query]);

  React.useEffect(() => {
    const firstNode = matchedFiles[0];
    if (!firstNode) {
      setSelectedFileId(undefined);
      return;
    }
    if (!selectedFileId || !matchedFiles.some((node) => node.id === selectedFileId)) {
      setSelectedFileId(firstNode.id);
    }
  }, [matchedFiles, selectedFileId]);

  React.useEffect(() => {
    if (!selectedFileId) {
      return;
    }
    const selectedElement = itemRefs.current.get(selectedFileId);
    selectedElement?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedFileId]);

  const moveSelection = (direction: 1 | -1) => {
    if (matchedFiles.length === 0) {
      return;
    }
    const currentIndex = selectedFileId
      ? matchedFiles.findIndex((node) => node.id === selectedFileId)
      : -1;
    const nextIndex =
      currentIndex === -1
        ? 0
        : (currentIndex + direction + matchedFiles.length) % matchedFiles.length;
    const nextNode = matchedFiles[nextIndex];
    if (nextNode) {
      setSelectedFileId(nextNode.id);
    }
  };

  const openSelectedFile = () => {
    const selectedNode = matchedFiles.find((node) => node.id === selectedFileId);
    if (!selectedNode) {
      return;
    }
    onOpenFile(selectedNode.id, getOpenNodeInfo(selectedNode));
    onClose();
  };

  if (!open) {
    return null;
  }

  const activeFilterEntry = FILTERABLE_TYPES.find((entry) => entry.key === filterKey);
  const activeFilterLabel = activeFilterEntry
    ? tFiles(activeFilterEntry.labelKey, activeFilterEntry.labelZh)
    : tFiles('filter.all', '全部');

  return (
    <div
      className="absolute inset-0 z-[200] flex items-start justify-center bg-black/20 pt-20"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('fileSearch.title')}
        className="flex min-h-[500px] w-[600px] flex-col overflow-hidden rounded border border-border-ide bg-bg-panel shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border-ide px-3 py-2">
          <input
            autoFocus
            data-shenbi-file-search-input="true"
            aria-label={t('fileSearch.searchLabel')}
            aria-controls="file-search-listbox"
            aria-activedescendant={
              selectedFileId ? `file-search-option-${selectedFileId}` : undefined
            }
            className="min-w-0 flex-1 bg-transparent text-sm text-text-primary outline-none"
            placeholder={t('fileSearch.placeholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' || event.key === 'Tab') {
                event.preventDefault();
                onClose();
                return;
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                moveSelection(1);
                return;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                moveSelection(-1);
                return;
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                openSelectedFile();
              }
            }}
          />
          <div className="relative shrink-0" ref={filterMenuRef}>
            <button
              type="button"
              aria-label={t('fileSearch.filterLabel')}
              aria-expanded={isFilterMenuOpen}
              className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[12px] text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
              onClick={() => setIsFilterMenuOpen(!isFilterMenuOpen)}
            >
              {activeFilterEntry ? (
                <activeFilterEntry.icon
                  size={13}
                  style={{ color: activeFilterEntry.color, flexShrink: 0 }}
                />
              ) : null}
              <span className="max-w-[96px] truncate">{activeFilterLabel}</span>
              <ChevronDown size={12} className="opacity-50" />
            </button>
            {isFilterMenuOpen && (
              <div className="absolute top-full right-0 mt-1 w-44 rounded border border-border-ide bg-bg-panel py-1 shadow-xl z-10">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-text-primary transition-colors hover:bg-bg-activity-bar"
                  onClick={() => {
                    setFilterKey(ALL_FILTER_KEY);
                    setIsFilterMenuOpen(false);
                  }}
                >
                  <span className="flex w-3.5 justify-center">
                    {filterKey === ALL_FILTER_KEY ? (
                      <Check size={13} className="text-primary" />
                    ) : null}
                  </span>
                  <span>{tFiles('filter.all', '全部')}</span>
                </button>
                {FILTERABLE_TYPES.map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-text-primary transition-colors hover:bg-bg-activity-bar"
                    onClick={() => {
                      setFilterKey(entry.key);
                      setIsFilterMenuOpen(false);
                    }}
                  >
                    <span className="flex w-3.5 justify-center">
                      {filterKey === entry.key ? (
                        <Check size={13} className="text-primary" />
                      ) : null}
                    </span>
                    <entry.icon size={13} style={{ color: entry.color, flexShrink: 0 }} />
                    <span>{tFiles(entry.labelKey, entry.labelZh)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div
          id="file-search-listbox"
          role="listbox"
          aria-label={t('fileSearch.resultsLabel')}
          className="max-h-[460px] min-h-0 flex-1 overflow-auto py-1"
        >
          {matchedFiles.length === 0 ? (
            <div className="px-3 py-4 text-sm text-text-secondary">{t('fileSearch.noResults')}</div>
          ) : (
            matchedFiles.map((node) => {
              const FileIcon = getFileIcon(node.fileType, node.docType);
              const directoryPath = getDirectoryPath(node).replace(/^\//, '');
              return (
                <button
                  key={node.id}
                  id={`file-search-option-${node.id}`}
                  ref={(element) => {
                    itemRefs.current.set(node.id, element);
                  }}
                  type="button"
                  role="option"
                  aria-selected={selectedFileId === node.id}
                  title={node.path || node.name}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left ${
                    selectedFileId === node.id ? 'bg-bg-activity-bar' : 'hover:bg-bg-activity-bar'
                  }`}
                  onMouseEnter={() => setSelectedFileId(node.id)}
                  onClick={() => {
                    setSelectedFileId(node.id);
                    onOpenFile(node.id, getOpenNodeInfo(node));
                    onClose();
                  }}
                >
                  <FileIcon
                    size={14}
                    style={{ color: getFileColor(node.fileType, node.docType), flexShrink: 0 }}
                  />
                  <span className="min-w-0 truncate text-sm text-text-primary">{node.name}</span>
                  {directoryPath ? (
                    <span className="ml-auto min-w-0 max-w-[55%] truncate text-[11px] text-text-secondary">
                      {directoryPath}
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
