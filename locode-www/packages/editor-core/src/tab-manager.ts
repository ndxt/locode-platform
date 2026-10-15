import type { FileType } from './adapters/file-storage';
import type { HistorySnapshot } from './history';

interface BaseTabState {
  fileId: string;
  fileName: string;
  isDirty: boolean;
  isGenerating?: boolean | undefined;
  readOnlyReason?: string | undefined;
  generationUpdatedAt?: number | undefined;
  historySnapshot?: HistorySnapshot<unknown> | undefined; // per-tab undo/redo
}

export interface FileTabState extends BaseTabState {
  kind: 'file';
  filePath: string;
  fileType: FileType;
  /** Optional VFS document subtype for display; it does not control persistence. */
  docType?: string | undefined;
  /** Transient UI state; a loading tab has no document session yet. */
  loadState?: 'loading' | 'ready' | 'error' | undefined;
  loadError?: string | undefined;
  /** Tree node that resolved to this file (for resource-bound editors). */
  openedFromFileId?: string | undefined;
  selectedNodeId?: string | undefined;
  isPreview?: boolean | undefined;
}

export interface WorkbenchTabState extends BaseTabState {
  kind: 'workbench';
  viewId: string;
  instanceId?: string | undefined;
  params?: Record<string, unknown> | undefined;
  isPreview?: boolean | undefined;
}

export type TabState = FileTabState | WorkbenchTabState;
export type TabStatePatch = Partial<Omit<FileTabState, 'fileId'>> &
  Partial<Omit<WorkbenchTabState, 'fileId'>>;

export interface TabManagerSnapshot {
  tabs: TabState[];
  activeTabId: string | undefined;
}

type TabManagerListener = (snapshot: TabManagerSnapshot) => void;

export interface OpenTabOptions {
  activate?: boolean;
  preview?: boolean;
  replacePreviewFileId?: string | undefined;
}

export interface OpenTabResult {
  opened: boolean;
  replacedFileId?: string | undefined;
}

export function createWorkbenchTabId(viewId: string, instanceId?: string): string {
  return instanceId ? `workbench:${viewId}:${instanceId}` : `workbench:${viewId}`;
}

export function isFileTabState(tab: TabState | undefined): tab is FileTabState {
  const legacyFileTab = tab as unknown as Partial<FileTabState> | undefined;
  return Boolean(
    tab &&
    (tab.kind === 'file' ||
      (legacyFileTab?.kind === undefined && typeof legacyFileTab?.fileType === 'string')),
  );
}

export function isWorkbenchTabState(tab: TabState | undefined): tab is WorkbenchTabState {
  return tab?.kind === 'workbench';
}

export function isFileTabUnavailable(tab: TabState | undefined): boolean {
  return isFileTabState(tab) && (tab.loadState === 'loading' || tab.loadState === 'error');
}

export class TabManager {
  private mutationGuard: ((fileId: string) => void) | undefined;
  setMutationGuard(guard?: (fileId: string) => void): void {
    this.mutationGuard = guard;
  }
  private tabs = new Map<string, TabState>();
  private tabOrder: string[] = [];
  private activeTabId: string | undefined;
  private listeners = new Set<TabManagerListener>();

  openTab(
    fileId: string,
    state: Omit<FileTabState, 'fileId' | 'kind'>,
    options?: OpenTabOptions,
  ): OpenTabResult {
    this.mutationGuard?.(fileId);
    const activate = options?.activate ?? true;
    const preview = options?.preview ?? true;
    const existingTab = this.tabs.get(fileId);
    if (existingTab) {
      if (isFileTabState(existingTab) && existingTab.isPreview && !preview) {
        this.tabs.set(fileId, { ...existingTab, isPreview: false });
        if (!activate) {
          this.notify();
        }
      }
      if (activate) {
        this.activateTab(fileId);
      }
      return { opened: false };
    }

    const nextTab: FileTabState = { ...state, fileId, kind: 'file', isPreview: preview };
    const requestedReplacementId = options?.replacePreviewFileId;
    if (
      !activate &&
      requestedReplacementId !== undefined &&
      requestedReplacementId === this.activeTabId
    ) {
      const requestedReplacement = this.tabs.get(requestedReplacementId);
      if (
        requestedReplacement &&
        isFileTabState(requestedReplacement) &&
        requestedReplacement.isPreview === true &&
        !requestedReplacement.isDirty
      ) {
        // A background MCP navigation must not replace the document the user is
        // currently viewing. Promote that visible preview to a fixed tab so the
        // new background document becomes the only replaceable MCP preview slot.
        this.tabs.set(requestedReplacementId, {
          ...requestedReplacement,
          isPreview: false,
        });
      }
    }
    const replaceFileId = this.findReplaceablePreviewTabId(
      fileId,
      activate,
      requestedReplacementId,
    );
    if (replaceFileId) {
      const replaceIndex = this.tabOrder.indexOf(replaceFileId);
      this.tabs.delete(replaceFileId);
      this.tabs.set(fileId, nextTab);
      if (replaceIndex >= 0) {
        this.tabOrder.splice(replaceIndex, 1, fileId);
      } else {
        this.tabOrder.push(fileId);
      }
      if (this.activeTabId === replaceFileId) {
        this.activeTabId = fileId;
      }
    } else {
      this.tabs.set(fileId, nextTab);
      this.tabOrder.push(fileId);
    }
    if (activate) {
      this.activeTabId = fileId;
    }
    this.notify();
    return { opened: true, ...(replaceFileId ? { replacedFileId: replaceFileId } : {}) };
  }

  openWorkbenchTab(
    viewId: string,
    state: Omit<WorkbenchTabState, 'fileId' | 'kind' | 'viewId'>,
    options?: OpenTabOptions,
  ): OpenTabResult {
    const fileId = createWorkbenchTabId(viewId, state.instanceId);
    const activate = options?.activate ?? true;
    const preview = options?.preview ?? true;
    const existingTab = this.tabs.get(fileId);
    if (existingTab) {
      const isActive = this.activeTabId === fileId;
      const nextPreview =
        isWorkbenchTabState(existingTab) && existingTab.isPreview && !preview
          ? false
          : isWorkbenchTabState(existingTab)
            ? existingTab.isPreview
            : preview;
      const hasChange =
        existingTab.fileName !== state.fileName ||
        !isWorkbenchTabState(existingTab) ||
        existingTab.viewId !== viewId ||
        existingTab.instanceId !== state.instanceId ||
        existingTab.params !== state.params ||
        (isWorkbenchTabState(existingTab) && existingTab.isPreview !== nextPreview);
      if (hasChange) {
        this.tabs.set(fileId, {
          ...existingTab,
          ...state,
          fileId,
          kind: 'workbench',
          viewId,
          isPreview: nextPreview,
        });
        if (!activate || isActive) {
          this.notify();
        }
      }
      if (activate) {
        this.activateTab(fileId);
      }
      return { opened: false };
    }
    const nextTab: WorkbenchTabState = {
      ...state,
      fileId,
      kind: 'workbench',
      viewId,
      isPreview: preview,
    };
    const replaceFileId = this.findReplaceablePreviewWorkbenchTabId(fileId, activate);
    if (replaceFileId) {
      const replaceIndex = this.tabOrder.indexOf(replaceFileId);
      this.tabs.delete(replaceFileId);
      this.tabs.set(fileId, nextTab);
      if (replaceIndex >= 0) {
        this.tabOrder.splice(replaceIndex, 1, fileId);
      } else {
        this.tabOrder.push(fileId);
      }
      if (this.activeTabId === replaceFileId) {
        this.activeTabId = fileId;
      }
    } else {
      this.tabs.set(fileId, nextTab);
      this.tabOrder.push(fileId);
    }
    if (activate || !this.activeTabId) {
      this.activeTabId = fileId;
    }
    this.notify();
    return { opened: true, ...(replaceFileId ? { replacedFileId: replaceFileId } : {}) };
  }

  closeTab(fileId: string): void {
    if (!this.tabs.has(fileId)) return;

    this.tabs.delete(fileId);
    const index = this.tabOrder.indexOf(fileId);
    if (index >= 0) {
      this.tabOrder.splice(index, 1);
    }

    if (this.activeTabId === fileId) {
      // Activate adjacent tab
      if (this.tabOrder.length === 0) {
        this.activeTabId = undefined;
      } else {
        const nextIndex = Math.min(index, this.tabOrder.length - 1);
        this.activeTabId = this.tabOrder[nextIndex];
      }
    }
    this.notify();
  }

  activateTab(fileId: string): void {
    if (!this.tabs.has(fileId)) return;
    if (this.activeTabId === fileId) return;
    this.activeTabId = fileId;
    this.notify();
  }

  /** Resolve a loading tree-node tab to its resource file in one notification. */
  resolveLoadingTab(fileId: string, target: FileTabState): void {
    this.mutationGuard?.(target.fileId);
    const source = this.tabs.get(fileId);
    if (!isFileTabState(source) || source.loadState !== 'loading') return;
    const existing = this.tabs.get(target.fileId);
    this.tabs.delete(fileId);
    this.tabs.set(
      target.fileId,
      isFileTabState(existing) && !isFileTabUnavailable(existing)
        ? { ...existing, openedFromFileId: fileId }
        : target,
    );
    this.tabOrder = existing
      ? this.tabOrder.filter((id) => id !== fileId)
      : this.tabOrder.map((id) => (id === fileId ? target.fileId : id));
    if (this.activeTabId === fileId) this.activeTabId = target.fileId;
    this.notify();
  }

  updateTab(fileId: string, patch: TabStatePatch): void {
    if (patch.isDirty || patch.isGenerating) this.mutationGuard?.(fileId);
    const tab = this.tabs.get(fileId);
    if (!tab) return;
    const normalizedPatch =
      tab.isPreview === true && patch.isDirty === true ? { ...patch, isPreview: false } : patch;
    // Skip notification if nothing actually changed
    const keys = Object.keys(normalizedPatch) as (keyof typeof normalizedPatch)[];
    const currentTab = tab as unknown as Record<string, unknown>;
    const nextPatch = normalizedPatch as Record<string, unknown>;
    const hasChange = keys.some((key) => currentTab[key as string] !== nextPatch[key as string]);
    if (!hasChange) return;
    Object.assign(tab, normalizedPatch);
    this.notify();
  }

  markDirty(fileId: string, dirty: boolean): void {
    if (dirty) this.mutationGuard?.(fileId);
    const tab = this.tabs.get(fileId);
    if (!tab) return;
    const currentPreview = tab.isPreview;
    const nextPreview = dirty ? false : currentPreview;
    if (tab.isDirty === dirty && currentPreview === nextPreview) return;
    tab.isDirty = dirty;
    tab.isPreview = nextPreview;
    this.notify();
  }

  pinTab(fileId: string): void {
    const tab = this.tabs.get(fileId);
    if (!tab || !tab.isPreview) return;
    tab.isPreview = false;
    this.notify();
  }

  getTab(fileId: string): TabState | undefined {
    const tab = this.tabs.get(fileId);
    return tab ? { ...tab } : undefined;
  }

  getActiveTab(): TabState | undefined {
    if (!this.activeTabId) return undefined;
    return this.getTab(this.activeTabId);
  }

  getActiveTabId(): string | undefined {
    return this.activeTabId;
  }

  getTabs(): TabState[] {
    return this.tabOrder
      .map((id) => this.tabs.get(id))
      .filter((tab): tab is TabState => Boolean(tab))
      .map((tab) => ({ ...tab }));
  }

  getSnapshot(): TabManagerSnapshot {
    return {
      tabs: this.getTabs(),
      activeTabId: this.activeTabId,
    };
  }

  restoreSnapshot(snapshot: TabManagerSnapshot): void {
    for (const tab of snapshot.tabs) if (isFileTabState(tab)) this.mutationGuard?.(tab.fileId);
    this.tabs.clear();
    this.tabOrder = [];

    for (const tab of snapshot.tabs) {
      const normalizedTab: TabState = isWorkbenchTabState(tab)
        ? { ...tab }
        : { ...tab, kind: 'file' as const };
      this.tabs.set(tab.fileId, normalizedTab);
      this.tabOrder.push(tab.fileId);
    }

    if (snapshot.activeTabId && this.tabs.has(snapshot.activeTabId)) {
      this.activeTabId = snapshot.activeTabId;
    } else {
      this.activeTabId = this.tabOrder[0];
    }

    this.notify();
  }

  closeOtherTabs(fileId: string): void {
    const idsToClose = this.tabOrder.filter((id) => id !== fileId);
    for (const id of idsToClose) {
      this.tabs.delete(id);
    }
    this.tabOrder = this.tabs.has(fileId) ? [fileId] : [];
    this.activeTabId = this.tabOrder[0];
    this.notify();
  }

  closeAllTabs(): void {
    this.tabs.clear();
    this.tabOrder = [];
    this.activeTabId = undefined;
    this.notify();
  }

  closeSavedTabs(): void {
    const dirtyIds = new Set([...this.tabs.values()].filter((t) => t.isDirty).map((t) => t.fileId));
    for (const id of this.tabOrder) {
      if (!dirtyIds.has(id)) this.tabs.delete(id);
    }
    this.tabOrder = this.tabOrder.filter((id) => dirtyIds.has(id));
    if (this.activeTabId && !this.tabs.has(this.activeTabId)) {
      this.activeTabId = this.tabOrder[0];
    }
    this.notify();
  }

  moveTab(fromIndex: number, toIndex: number): void {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      fromIndex >= this.tabOrder.length ||
      toIndex < 0 ||
      toIndex >= this.tabOrder.length
    )
      return;
    const id = this.tabOrder.splice(fromIndex, 1)[0];
    if (!id) return;
    this.tabOrder.splice(toIndex, 0, id);
    this.notify();
  }

  saveHistorySnapshot(fileId: string, snapshot: HistorySnapshot<unknown>): void {
    const tab = this.tabs.get(fileId);
    if (!tab) return;
    tab.historySnapshot = snapshot;
  }

  clearHistorySnapshot(fileId: string): void {
    const tab = this.tabs.get(fileId);
    if (!tab || tab.historySnapshot === undefined) return;
    tab.historySnapshot = undefined;
  }

  getHistorySnapshot(fileId: string): HistorySnapshot<unknown> | undefined {
    return this.tabs.get(fileId)?.historySnapshot;
  }

  subscribe(listener: TabManagerListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private findReplaceablePreviewTabId(
    fileId: string,
    activate: boolean,
    replacePreviewFileId?: string,
  ): string | undefined {
    const canReplace = (id: string | undefined): id is string => {
      if (!id || id === fileId) return false;
      const tab = this.tabs.get(id);
      return Boolean(tab && isFileTabState(tab) && tab.isPreview === true && !tab.isDirty);
    };
    if (replacePreviewFileId !== undefined) {
      return canReplace(replacePreviewFileId) &&
        (activate || replacePreviewFileId !== this.activeTabId)
        ? replacePreviewFileId
        : undefined;
    }
    if (activate && canReplace(this.activeTabId)) {
      return this.activeTabId;
    }
    return this.tabOrder.find((id) => canReplace(id) && (activate || id !== this.activeTabId));
  }

  private findReplaceablePreviewWorkbenchTabId(
    fileId: string,
    activate: boolean,
  ): string | undefined {
    const canReplace = (id: string | undefined): id is string => {
      if (!id || id === fileId) return false;
      const tab = this.tabs.get(id);
      return Boolean(tab && isWorkbenchTabState(tab) && tab.isPreview === true && !tab.isDirty);
    };
    if (activate && canReplace(this.activeTabId)) {
      return this.activeTabId;
    }
    return this.tabOrder.find((id) => canReplace(id) && (activate || id !== this.activeTabId));
  }
}
