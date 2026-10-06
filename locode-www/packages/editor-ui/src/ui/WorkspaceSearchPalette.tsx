import React from 'react';
import { Check, ChevronDown, LoaderCircle, X } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { FSTreeNode, WorkspaceTextSearchResult } from '@shenbi/editor-core';
import {
  FILTERABLE_TYPES,
  getExplorerKeyForFile,
  getExplorerTypeOrder,
  getFileColor,
  getFileIcon,
} from '@shenbi/editor-plugin-files';

/** Node info forwarded to the host when a file is opened from the palette. */
export interface WorkspaceSearchOpenNodeInfo {
  fileId: string;
  fileType?: string | undefined;
  docType?: string | undefined;
  remoteId?: string | undefined;
}

interface WorkspaceSearchPaletteProps {
  /** Workspace file tree (fsTree) to search; directories are flattened away. */
  tree: FSTreeNode[];
  open: boolean;
  onClose: () => void;
  onOpenFile: (fileId: string, node?: WorkspaceSearchOpenNodeInfo) => void;
  searchText?:
    | ((
        query: string,
        files: readonly FSTreeNode[],
        signal: AbortSignal,
      ) => Promise<WorkspaceTextSearchResult>)
    | undefined;
  scopeId?: string | undefined;
}

const MAX_RENDERED_RESULTS = 100;
const ALL_FILTER_KEY = 'all';
const TEXT_SEARCH_DEBOUNCE_MS = 300;
type SearchTab = 'files' | 'text';
type TextSearchResult = WorkspaceTextSearchResult;
interface TextSearchContext {
  query: string;
  files: readonly FSTreeNode[];
  scopeId: string | undefined;
  searchText: WorkspaceSearchPaletteProps['searchText'];
}
interface TextSearchState {
  phase: 'idle' | 'loading' | 'complete' | 'error';
  context?: TextSearchContext;
  result?: TextSearchResult;
}
interface SearchResultItem {
  id: string;
  node: FSTreeNode;
  match?: TextSearchResult['matches'][number];
}

function compareFileNodes(left: FSTreeNode, right: FSTreeNode): number {
  const orderDelta =
    getExplorerTypeOrder(left.fileType, left.docType) -
    getExplorerTypeOrder(right.fileType, right.docType);
  return orderDelta || left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
}

/** Keep only a short, safely rendered portion of the matching line. */
function MatchSnippet({ match }: { match: NonNullable<SearchResultItem['match']> }) {
  const start = Math.max(0, match.matchStart - 60);
  const end = Math.min(match.text.length, match.matchStart + match.matchLength + 100);
  const matchEnd = match.matchStart + match.matchLength;
  return (
    <span className="block truncate font-mono text-[12px] text-text-secondary">
      {start > 0 ? '…' : ''}
      {match.text.slice(start, match.matchStart)}
      <mark className="rounded bg-yellow-200/70 text-text-primary">
        {match.text.slice(match.matchStart, matchEnd)}
      </mark>
      {match.text.slice(matchEnd, end)}
      {end < match.text.length ? '…' : ''}
    </span>
  );
}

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

function getOpenNodeInfo(node: FSTreeNode): WorkspaceSearchOpenNodeInfo {
  const remoteId = (node as { remoteId?: unknown }).remoteId;
  return {
    fileId: node.id,
    ...(node.fileType ? { fileType: node.fileType } : {}),
    ...(node.docType ? { docType: node.docType } : {}),
    ...(typeof remoteId === 'string' && remoteId ? { remoteId } : {}),
  };
}

export function WorkspaceSearchPalette({
  tree,
  open,
  onClose,
  onOpenFile,
  searchText,
  scopeId,
}: WorkspaceSearchPaletteProps) {
  const { t } = useTranslation('editorUi');
  const { t: tFiles } = useTranslation('pluginFiles');
  const [query, setQuery] = React.useState('');
  const [filterKey, setFilterKey] = React.useState(ALL_FILTER_KEY);
  const [isFilterMenuOpen, setIsFilterMenuOpen] = React.useState(false);
  const [tab, setTab] = React.useState<SearchTab>('files');
  const [selectedResultId, setSelectedResultId] = React.useState<string | undefined>(undefined);
  const [textSearch, setTextSearch] = React.useState<TextSearchState>({
    phase: 'idle',
  });
  const filterMenuRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const itemRefs = React.useRef(new Map<string, HTMLButtonElement | null>());
  const tabRefs = React.useRef(new Map<SearchTab, HTMLButtonElement | null>());
  const searchControllerRef = React.useRef<AbortController | undefined>(undefined);
  const previousScopeRef = React.useRef(scopeId);
  const resultListId = React.useId();
  const tabPanelId = React.useId();
  const tabsId = React.useId();

  const closePalette = React.useCallback(() => {
    searchControllerRef.current?.abort();
    onClose();
  }, [onClose]);

  React.useEffect(() => {
    if (!open) {
      setQuery('');
      setFilterKey(ALL_FILTER_KEY);
      setIsFilterMenuOpen(false);
      setSelectedResultId(undefined);
      setTab('files');
    }
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => {
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open]);

  React.useEffect(() => {
    if (previousScopeRef.current !== scopeId) {
      previousScopeRef.current = scopeId;
      searchControllerRef.current?.abort();
      setQuery('');
      setFilterKey(ALL_FILTER_KEY);
      setIsFilterMenuOpen(false);
      setSelectedResultId(undefined);
      setTextSearch({ phase: 'idle' });
    }
  }, [scopeId]);

  React.useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closePalette();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, closePalette]);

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
    filterMenuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isFilterMenuOpen]);

  const allFiles = React.useMemo(() => collectFileNodes(tree).sort(compareFileNodes), [tree]);
  const eligibleFiles = React.useMemo(
    () =>
      allFiles.filter(
        (node) =>
          filterKey === ALL_FILTER_KEY ||
          getExplorerKeyForFile(node.fileType, node.docType) === filterKey,
      ),
    [allFiles, filterKey],
  );

  const matchedFiles = React.useMemo(() => {
    const normalizedQuery = normalizeSearchValue(query);
    return eligibleFiles
      .filter((node) => {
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
        return compareFileNodes(left, right);
      })
      .slice(0, MAX_RENDERED_RESULTS);
  }, [eligibleFiles, query]);

  React.useEffect(() => {
    const controller = new AbortController();
    searchControllerRef.current = controller;
    setTextSearch({ phase: 'idle' });
    if (!open || tab !== 'text' || !query.trim() || !searchText) {
      return () => controller.abort();
    }
    const context: TextSearchContext = { query, files: eligibleFiles, scopeId, searchText };
    setTextSearch({ phase: 'loading', context });
    const timeout = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      void Promise.resolve()
        .then(() => searchText(query, eligibleFiles, controller.signal))
        .then(
          (result) => {
            if (!controller.signal.aborted) {
              setTextSearch({ phase: 'complete', context, result });
            }
          },
          () => {
            if (!controller.signal.aborted) {
              setTextSearch({ phase: 'error', context });
            }
          },
        );
    }, TEXT_SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [eligibleFiles, open, query, searchText, scopeId, tab]);

  // Reject old results in the first render after a query/scope change, before effects run.
  const isCurrentTextSearch =
    textSearch.context?.query === query &&
    textSearch.context.files === eligibleFiles &&
    textSearch.context.scopeId === scopeId &&
    textSearch.context.searchText === searchText;
  const textResult = isCurrentTextSearch ? textSearch.result : undefined;
  const textPhase = isCurrentTextSearch
    ? textSearch.phase
    : query.trim() && searchText
      ? 'loading'
      : 'idle';

  const resultItems = React.useMemo<SearchResultItem[]>(() => {
    if (tab === 'files') return matchedFiles.map((node) => ({ id: node.id, node }));
    const nodesById = new Map(eligibleFiles.map((node) => [node.id, node]));
    return (textResult?.matches ?? []).flatMap((match, index) => {
      const node = nodesById.get(match.fileId);
      return node
        ? [{ id: `${node.id}:${match.lineNumber}:${match.columnNumber}:${index}`, node, match }]
        : [];
    });
  }, [eligibleFiles, matchedFiles, tab, textResult]);

  React.useEffect(() => {
    const firstResult = resultItems[0];
    if (!firstResult) {
      setSelectedResultId(undefined);
      return;
    }
    if (!selectedResultId || !resultItems.some((item) => item.id === selectedResultId)) {
      setSelectedResultId(firstResult.id);
    }
  }, [resultItems, selectedResultId]);

  React.useEffect(() => {
    if (!selectedResultId) {
      return;
    }
    const selectedElement = itemRefs.current.get(selectedResultId);
    selectedElement?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedResultId]);

  const moveSelection = (direction: 1 | -1) => {
    if (resultItems.length === 0) {
      return;
    }
    const currentIndex = selectedResultId
      ? resultItems.findIndex((item) => item.id === selectedResultId)
      : -1;
    const nextIndex =
      currentIndex === -1
        ? 0
        : (currentIndex + direction + resultItems.length) % resultItems.length;
    const nextResult = resultItems[nextIndex];
    if (nextResult) {
      setSelectedResultId(nextResult.id);
    }
  };

  const openSelectedFile = () => {
    const selectedNode = resultItems.find((item) => item.id === selectedResultId)?.node;
    if (!selectedNode) {
      return;
    }
    onOpenFile(selectedNode.id, getOpenNodeInfo(selectedNode));
    closePalette();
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
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/20"
      onClick={closePalette}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('workspaceSearch.title')}
        className="flex min-h-[500px] max-h-[80vh] w-[600px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded border border-border-ide bg-bg-panel shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const focusable = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), [tabindex="0"]',
            ),
          );
          const first = focusable[0];
          const last = focusable.at(-1);
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <div className="flex items-center border-b border-border-ide px-3">
          <div role="tablist" aria-label={t('workspaceSearch.title')} className="flex flex-1 gap-4">
            {(['files', 'text'] as const).map((value) => (
              <button
                key={value}
                ref={(element) => {
                  tabRefs.current.set(value, element);
                }}
                type="button"
                role="tab"
                id={`${tabsId}-${value}`}
                aria-controls={tabPanelId}
                aria-selected={tab === value}
                tabIndex={tab === value ? 0 : -1}
                className={`border-b-2 py-3 text-sm ${tab === value ? 'border-primary text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
                onClick={() => setTab(value)}
                onKeyDown={(event) => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const nextTab =
                    event.key === 'Home'
                      ? 'files'
                      : event.key === 'End'
                        ? 'text'
                        : value === 'files'
                          ? 'text'
                          : 'files';
                  setTab(nextTab);
                  tabRefs.current.get(nextTab)?.focus();
                }}
              >
                {t(value === 'files' ? 'workspaceSearch.filesTab' : 'workspaceSearch.textTab')}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label={t('workspaceSearch.close')}
            onClick={closePalette}
            className="rounded p-1 text-text-secondary hover:bg-bg-activity-bar"
          >
            <X size={16} />
          </button>
        </div>
        <div
          role="tabpanel"
          id={tabPanelId}
          aria-labelledby={`${tabsId}-${tab}`}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex items-center gap-2 border-b border-border-ide px-3 py-2">
            <input
              ref={inputRef}
              data-shenbi-workspace-search-input="true"
              aria-label={t(
                tab === 'files'
                  ? 'workspaceSearch.filesSearchLabel'
                  : 'workspaceSearch.textSearchLabel',
              )}
              aria-controls={resultListId}
              aria-activedescendant={
                selectedResultId ? `${resultListId}-${selectedResultId}` : undefined
              }
              className="min-w-0 flex-1 bg-transparent text-sm text-text-primary outline-none"
              placeholder={t(
                tab === 'files'
                  ? 'workspaceSearch.filesPlaceholder'
                  : 'workspaceSearch.textPlaceholder',
              )}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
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
                aria-label={t('workspaceSearch.filterLabel')}
                aria-expanded={isFilterMenuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[12px] text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
                onClick={() => setIsFilterMenuOpen(!isFilterMenuOpen)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    setIsFilterMenuOpen(true);
                  }
                }}
              >
                {activeFilterEntry ? (
                  <activeFilterEntry.icon
                    size={16}
                    style={{ color: activeFilterEntry.color, flexShrink: 0 }}
                  />
                ) : null}
                <span className="max-w-[96px] truncate">{activeFilterLabel}</span>
                <ChevronDown size={12} className="opacity-50" />
              </button>
              {isFilterMenuOpen && (
                <div
                  role="menu"
                  aria-label={t('workspaceSearch.filterLabel')}
                  className="absolute top-full right-0 mt-1 w-44 rounded border border-border-ide bg-bg-panel py-1 shadow-xl z-10"
                  onKeyDown={(event) => {
                    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const entries = Array.from(
                      event.currentTarget.querySelectorAll<HTMLButtonElement>(
                        '[role="menuitemradio"]',
                      ),
                    );
                    const current = entries.indexOf(document.activeElement as HTMLButtonElement);
                    const next =
                      event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? entries.length - 1
                          : (current + (event.key === 'ArrowDown' ? 1 : -1) + entries.length) %
                            entries.length;
                    entries[next]?.focus();
                  }}
                >
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={filterKey === ALL_FILTER_KEY}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-text-primary transition-colors hover:bg-bg-activity-bar"
                    onClick={() => {
                      setFilterKey(ALL_FILTER_KEY);
                      setIsFilterMenuOpen(false);
                      inputRef.current?.focus();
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
                      role="menuitemradio"
                      aria-checked={filterKey === entry.key}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-text-primary transition-colors hover:bg-bg-activity-bar"
                      onClick={() => {
                        setFilterKey(entry.key);
                        setIsFilterMenuOpen(false);
                        inputRef.current?.focus();
                      }}
                    >
                      <span className="flex w-3.5 justify-center">
                        {filterKey === entry.key ? (
                          <Check size={13} className="text-primary" />
                        ) : null}
                      </span>
                      <entry.icon size={16} style={{ color: entry.color, flexShrink: 0 }} />
                      <span>{tFiles(entry.labelKey, entry.labelZh)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div
            id={resultListId}
            role="listbox"
            aria-label={t('workspaceSearch.resultsLabel')}
            aria-busy={tab === 'text' && textPhase === 'loading'}
            className="max-h-[460px] min-h-0 flex-1 overflow-auto py-1"
          >
            {tab === 'text' && !searchText ? (
              <div className="px-3 py-4 text-sm text-text-secondary" role="status">
                {t('workspaceSearch.unavailable')}
              </div>
            ) : tab === 'text' && !query.trim() ? (
              <div className="px-3 py-4 text-sm text-text-secondary" role="status">
                {t('workspaceSearch.enterTextQuery')}
              </div>
            ) : tab === 'text' && textPhase === 'error' ? (
              <div className="px-3 py-4 text-sm text-red-600" role="alert">
                {t('workspaceSearch.searchFailed')}
              </div>
            ) : tab === 'text' && textPhase === 'loading' ? (
              <div
                className="flex items-center gap-2 px-3 py-4 text-sm text-text-secondary"
                role="status"
              >
                <LoaderCircle size={16} className="animate-spin" />
                {t('workspaceSearch.searching')}
              </div>
            ) : resultItems.length === 0 ? (
              <div className="px-3 py-4 text-sm text-text-secondary">
                {t(tab === 'files' ? 'workspaceSearch.noFiles' : 'workspaceSearch.noTextResults')}
              </div>
            ) : (
              resultItems.map(({ id, node, match }) => {
                const FileIcon = getFileIcon(node.fileType, node.docType);
                const directoryPath = getDirectoryPath(node).replace(/^\//, '');
                return (
                  <button
                    key={id}
                    id={`${resultListId}-${id}`}
                    ref={(element) => {
                      if (element) itemRefs.current.set(id, element);
                      else itemRefs.current.delete(id);
                    }}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={selectedResultId === id}
                    title={node.path || node.name}
                    className={`flex w-full items-center gap-2 px-3 py-1 text-left ${
                      selectedResultId === id ? 'bg-bg-activity-bar' : 'hover:bg-bg-activity-bar'
                    }`}
                    onMouseEnter={() => setSelectedResultId(id)}
                    onClick={() => {
                      setSelectedResultId(id);
                      onOpenFile(node.id, getOpenNodeInfo(node));
                      closePalette();
                    }}
                  >
                    <FileIcon
                      size={16}
                      style={{ color: getFileColor(node.fileType, node.docType), flexShrink: 0 }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 truncate text-sm text-text-primary">
                          {node.name}
                        </span>
                        {match ? (
                          <span className="shrink-0 text-[11px] text-text-secondary">
                            {t('workspaceSearch.lineNumber', { line: match.lineNumber })}
                          </span>
                        ) : null}
                        {directoryPath ? (
                          <span className="ml-auto min-w-0 max-w-[55%] truncate text-[11px] text-text-secondary">
                            {directoryPath}
                          </span>
                        ) : null}
                      </span>
                      {match ? <MatchSnippet match={match} /> : null}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          {tab === 'text' && textPhase === 'complete' && textResult ? (
            <div
              className="space-y-1 border-t border-border-ide px-3 py-2 text-[12px] text-text-secondary"
              aria-live="polite"
            >
              <p>
                {t('workspaceSearch.searchSummary', {
                  searched: textResult.searchedFiles,
                  count: textResult.matches.length,
                })}
              </p>
              {textResult.failedFileIds.length > 0 ? (
                <p className="text-amber-700" role="status">
                  {t('workspaceSearch.failedFiles', {
                    count: textResult.failedFileIds.length,
                  })}
                </p>
              ) : null}
              {!textResult.complete && textResult.failedFileIds.length === 0 ? (
                <p className="text-amber-700" role="status">
                  {t('workspaceSearch.incomplete')}
                </p>
              ) : null}
              {textResult.truncated ? (
                <p role="status">
                  {t('workspaceSearch.truncated', { count: textResult.matches.length })}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
