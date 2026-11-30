import { buildRuntimePath } from '../../../../application-runtime-path';
import { matchRuntimeEntryPath } from '../entry-path';
import type { ReactNode } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import type { RuntimeRouterAdapter } from '@shenbi/engine';
import { RuntimeNavigationCancelled } from '@shenbi/engine';
import {
  isWorkspaceRefreshTarget,
  type RuntimeWorkspaceAdapter,
  type WorkspaceNavigation,
  type WorkspaceRefreshTarget,
  type WorkspaceRefreshResult,
} from '@shenbi/schema';
import {
  isRuntimeDraftPreviewSearch,
  resolveRuntimeNavigateTarget,
  runtimePageEntryQuery,
  runtimeQueryNavigationState,
} from '../runtime-router';
import { buildRuntimeMenuNavigationState } from '../runtime-menu-context';
import { changedWorkspaceAuthIdentity } from '../../../../locode-shell/src/locode/auth-identity';

export interface WorkspaceLocation {
  pathname: string;
  search: string;
  hash: string;
  state?: unknown;
}
export interface WorkspacePageSnapshot {
  assistantDigest?: string | undefined;
  pageId?: string | undefined;
  ready: boolean;
  title?: string | undefined;
}
export interface WorkspaceTab {
  id: string;
  pageId: string;
  identity: string;
  route: WorkspaceLocation;
  businessKey?: string | undefined;
  openerId?: string | undefined;
  initialTitle?: string | undefined;
  dynamicTitle?: string | undefined;
  pageTitle?: string | undefined;
  menuId?: string | undefined;
  revision: number;
  content?: ReactNode;
  assistantEntryDigest?: string;
  assistantRejected?: boolean;
  dirtyOwners: Set<object>;
  refresh?: (() => Promise<void> | void) | undefined;
  pending: boolean;
  refreshing: boolean;
  captureScroll?: (() => () => void) | undefined;
  adapter: RuntimeWorkspaceAdapter;
  router: RuntimeRouterAdapter;
}
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const routeKey = (route: WorkspaceLocation) =>
  `${route.pathname}?${[...new URLSearchParams(route.search)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')}${route.hash}`;
const freshId = () =>
  `tab-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

function isSameWorkspaceEntry(tab: WorkspaceTab, location: WorkspaceLocation) {
  const history = record(record(location.state).__workspace);
  const before = new URLSearchParams(tab.route.search);
  const after = new URLSearchParams(location.search);
  return (
    tab.route.pathname === location.pathname &&
    tab.route.hash === location.hash &&
    before.get('view') === after.get('view') &&
    before.get('__locodePreview') === after.get('__locodePreview') &&
    tab.id === history.tabId &&
    tab.identity === history.identity &&
    runtimePageEntryQuery(tab.route) === runtimePageEntryQuery(location)
  );
}

export class WorkspaceController {
  tabs: WorkspaceTab[] = [];
  private selectedId: string | undefined;
  private selectionVersion = 0;
  get activeId() {
    return this.selectedId;
  }
  private set activeId(id: string | undefined) {
    if (this.selectedId !== id) this.selectionVersion++;
    this.selectedId = id;
  }
  version = 0;
  disposed = false;
  private listeners = new Set<() => void>();
  private navigations = Promise.resolve();
  private approvedDestination: string | undefined;
  private flushBeforeLeave: (() => boolean | Promise<boolean>) | undefined;
  private authSnapshot = this.readAuthSnapshot();
  private readAuthSnapshot() {
    try {
      return localStorage.getItem('locode2_store');
    } catch {
      return null;
    }
  }
  private latestLocation: WorkspaceLocation | undefined;
  private pendingBack:
    | {
        origin: WorkspaceLocation | undefined;
        resolve: () => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout> | undefined;
      }
    | undefined;
  constructor(
    readonly applicationId: string,
    private navigate: NavigateFunction,
    private confirm: () => Promise<boolean>,
    private report: (reason: 'limit' | 'refresh', error?: unknown) => void,
    private storageKey?: string,
    private reload?: () => void,
  ) {
    if (storageKey) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
        if (saved?.version === 1 && Array.isArray(saved.tabs)) {
          for (const item of saved.tabs.slice(0, 20)) {
            if (
              typeof item.id !== 'string' ||
              !this.pageId(item.route?.pathname) ||
              typeof item.route?.search !== 'string' ||
              typeof item.route?.hash !== 'string'
            )
              continue;
            const restored = this.create(item.route, item.id);
            restored.identity =
              typeof item.identity === 'string' ? item.identity : routeKey(item.route);
            for (const field of [
              'businessKey',
              'openerId',
              'initialTitle',
              'pageTitle',
              'menuId',
            ] as const) {
              if (typeof item[field] === 'string') restored[field] = item[field];
            }
            this.tabs.push(restored);
          }
          if (this.tabs.some((tab) => tab.id === saved.activeId)) this.activeId = saved.activeId;
        }
      } catch {
        /* Storage is optional. */
      }
    }
  }
  updateHost(
    navigate: NavigateFunction,
    confirm: () => Promise<boolean>,
    reload?: () => void,
    flushBeforeLeave?: () => boolean | Promise<boolean>,
  ) {
    this.navigate = navigate;
    this.confirm = confirm;
    this.reload = reload;
    this.flushBeforeLeave = flushBeforeLeave;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.version;
  private changed() {
    if (this.disposed) return;
    this.version++;
    if (this.storageKey) {
      try {
        sessionStorage.setItem(
          this.storageKey,
          JSON.stringify({
            version: 1,
            activeId: this.activeId,
            tabs: this.tabs.map((tab) => ({
              id: tab.id,
              identity: tab.identity,
              businessKey: tab.businessKey,
              openerId: tab.openerId,
              initialTitle: tab.initialTitle,
              pageTitle: tab.dynamicTitle ?? tab.pageTitle,
              menuId: tab.menuId,
              route: {
                ...tab.route,
                search: this.safeSearch(tab.route.search),
                state: {
                  __locodeMenuNavigation: record(tab.route.state).__locodeMenuNavigation,
                },
              },
            })),
          }),
        );
      } catch {
        /* Quota/privacy settings do not disable the workspace. */
      }
    }
    this.listeners.forEach((listener) => listener());
  }
  private safeSearch(search: string) {
    const params = new URLSearchParams(search);
    for (const key of ['token', 'unit', 'accessToken']) params.delete(key);
    return params.size ? `?${params}` : '';
  }
  pageId(pathname: unknown): string | undefined {
    if (typeof pathname !== 'string') return;
    const route = matchRuntimeEntryPath(pathname);
    return route?.applicationId === this.applicationId ? route.pageId : undefined;
  }
  title(tab: WorkspaceTab) {
    return tab.dynamicTitle || tab.initialTitle || tab.pageTitle || tab.pageId;
  }
  get dirty() {
    return this.tabs.some((tab) => tab.dirtyOwners.size > 0);
  }
  leavesWorkspace(location: WorkspaceLocation) {
    const entry = matchRuntimeEntryPath(location.pathname);
    return (
      entry?.applicationId !== this.applicationId ||
      entry.documentsRoute === true ||
      entry.swaggerRoute === true ||
      new URLSearchParams(location.search).get('view') === 'standalone' ||
      isRuntimeDraftPreviewSearch(location.search) !==
        isRuntimeDraftPreviewSearch(this.latestLocation?.search ?? '')
    );
  }
  async confirmLeave() {
    if (this.disposed || changedWorkspaceAuthIdentity(this.authSnapshot, this.readAuthSnapshot()))
      return false;
    if (this.flushBeforeLeave && !(await this.flushBeforeLeave())) return false;
    return this.guard(this.tabs);
  }
  async guard(tabs: WorkspaceTab[]) {
    const allowed = !tabs.some((tab) => tab.dirtyOwners.size > 0) || (await this.confirm());
    return (
      allowed &&
      !this.disposed &&
      !changedWorkspaceAuthIdentity(this.authSnapshot, this.readAuthSnapshot())
    );
  }
  private create(route: WorkspaceLocation, id = freshId()): WorkspaceTab {
    const tab: WorkspaceTab = {
      id,
      pageId: this.pageId(route.pathname)!,
      identity: routeKey(route),
      route,
      revision: 0,
      dirtyOwners: new Set(),
      pending: false,
      refreshing: false,
      adapter: {
        isCurrent: () => !changedWorkspaceAuthIdentity(this.authSnapshot, this.readAuthSnapshot()),
        instanceId: id,
        refreshTabs: (target) => this.refreshTabs(id, target),
        registerRefresh: (handler) => {
          if (this.disposed || !this.tabs.includes(tab) || !tab.adapter.isCurrent?.())
            return () => {};
          tab.refresh = handler;
          void this.flush(tab);
          return () => {
            if (tab.refresh === handler) tab.refresh = undefined;
          };
        },
        setTitle: (title) => {
          if (this.disposed || !this.tabs.includes(tab) || !tab.adapter.isCurrent?.()) return;
          if (tab.dynamicTitle !== title) {
            tab.dynamicTitle = title;
            this.changed();
          }
        },
        setDirty: (owner, dirty) => {
          if (this.disposed || !this.tabs.includes(tab) || !tab.adapter.isCurrent?.()) return;
          const previous = tab.dirtyOwners.has(owner);
          if (dirty) tab.dirtyOwners.add(owner);
          else tab.dirtyOwners.delete(owner);
          if (previous !== dirty) {
            this.changed();
            void this.flush(tab);
          }
        },
      },
      router: {
        push: (to) => this.open(to, id),
        replace: (to) => this.open(to, id, true),
        back: async () => {
          if (this.disposed || !this.tabs.includes(tab) || tab.id !== this.activeId)
            throw new RuntimeNavigationCancelled();
          this.cancelBack();
          await new Promise<void>((resolve, reject) => {
            const pending = {
              origin: this.latestLocation,
              resolve,
              reject,
              timer: undefined as ReturnType<typeof setTimeout> | undefined,
            };
            this.pendingBack = pending;
            // No movement at the beginning of history is a cancelled operation, not success.
            pending.timer = setTimeout(() => {
              if (this.pendingBack === pending) this.cancelBack();
            }, 1500);
            void Promise.resolve(this.navigate(-1)).catch((error) => {
              if (this.pendingBack === pending) {
                this.cancelBack();
                reject(error);
              }
            });
          });
        },
        setQuery: (query) => this.open({ query }, id),
        getLocation: () => tab.route,
        replaceQuery: (search) => {
          if (
            this.disposed ||
            !this.tabs.includes(tab) ||
            !tab.adapter.isCurrent?.() ||
            tab.route.search === search
          )
            return;
          tab.route = {
            ...tab.route,
            search,
            state: runtimeQueryNavigationState(tab.route, search),
          };
          if (tab.id === this.activeId) this.write(tab, true);
          this.changed();
        },
      },
    };
    return tab;
  }
  receive(location: WorkspaceLocation, page: WorkspacePageSnapshot, content: ReactNode) {
    if (this.pendingBack && location !== this.pendingBack.origin) this.finishBack();
    this.latestLocation = location;
    if (record(location.state).__workspaceEmpty === true) {
      if (this.activeId !== undefined) {
        this.activeId = undefined;
        this.changed();
      }
      return;
    }
    const pageId = this.pageId(location.pathname);
    if (!pageId) {
      const active = this.tabs.find((tab) => tab.id === this.activeId);
      if (active && location.pathname === buildRuntimePath('', this.applicationId, 'app'))
        this.write(active, true);
      return;
    }
    const history = record(record(location.state).__workspace);
    const requested = history.tabId;
    let tab = this.tabs.find((item) => item.id === requested);
    if (!tab && typeof requested !== 'string')
      tab = this.tabs.find((item) => routeKey(item.route) === routeKey(location));
    if (!tab) {
      if (this.tabs.length >= 20) {
        this.report('limit');
        const active = this.tabs.find((item) => item.id === this.activeId);
        if (active) this.write(active, true);
        return;
      }
      tab = this.create(location);
      this.tabs.push(tab);
    } else if (routeKey(tab.route) !== routeKey(location) && isSameWorkspaceEntry(tab, location)) {
      tab.route = location;
      this.changed();
    } else if (routeKey(tab.route) !== routeKey(location)) {
      tab.route = location;
      tab.identity = typeof history.identity === 'string' ? history.identity : routeKey(location);
      tab.pageId = pageId;
      tab.businessKey = typeof history.businessKey === 'string' ? history.businessKey : undefined;
      tab.initialTitle = typeof history.title === 'string' ? history.title : undefined;
      tab.pageTitle = undefined;
      delete tab.assistantEntryDigest;
      delete tab.assistantRejected;
      tab.content = undefined;
      tab.revision++;
      tab.dirtyOwners.clear();
      tab.refresh = undefined;
      tab.pending = false;
      tab.refreshing = false;
      tab.dynamicTitle = undefined;
    }
    let changed = this.activeId !== tab.id;
    this.activeId = tab.id;
    if (!tab.content && !tab.assistantRejected && page.ready && page.pageId === tab.pageId) {
      if (tab.assistantEntryDigest && page.assistantDigest !== tab.assistantEntryDigest) {
        tab.assistantRejected = true;
      } else {
        tab.content = content;
      }
      tab.pageTitle = page.title;
      changed = true;
    }
    if (requested !== tab.id) this.write(tab, true);
    if (changed) this.changed();
    void this.flush(tab);
  }
  private write(tab: WorkspaceTab, replace: boolean) {
    this.navigate(
      { pathname: tab.route.pathname, search: tab.route.search, hash: tab.route.hash },
      {
        replace,
        state: {
          ...record(tab.route.state),
          __workspace: {
            tabId: tab.id,
            entryId: freshId(),
            menuId: tab.menuId,
            identity: tab.identity,
            businessKey: tab.businessKey,
            title: tab.initialTitle,
          },
        },
      },
    );
  }
  activate(id: string) {
    this.cancelBack();
    const tab = this.tabs.find((item) => item.id === id);
    if (!tab) return;
    this.activeId = id;
    this.write(tab, true);
    this.changed();
    void this.flush(tab);
  }
  open(to: unknown, sourceId?: string, replace = false, menuId?: string): Promise<void> {
    return this.enqueueOpen(to, sourceId, replace, menuId).then(() => undefined);
  }
  openForAssistant(to: unknown, definitionDigest: string) {
    if (!/^[a-f0-9]{64}$/.test(definitionDigest)) throw new RuntimeNavigationCancelled();
    return this.enqueueOpen(to, undefined, false, undefined, definitionDigest);
  }
  private enqueueOpen(
    to: unknown,
    sourceId: string | undefined,
    replace: boolean,
    menuId: string | undefined,
    assistantDigest?: string,
  ) {
    const operation = this.navigations.then(() =>
      this.openNow(to, sourceId, replace, menuId, assistantDigest),
    );
    this.navigations = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }
  private openingReceipt(tab: WorkspaceTab, created: boolean) {
    const revision = tab.revision;
    const selection = this.selectionVersion;
    return {
      tabId: tab.id,
      created,
      stillSelected: () =>
        this.activeId === tab.id &&
        this.selectionVersion === selection &&
        tab.revision === revision &&
        !this.disposed &&
        !tab.assistantRejected &&
        tab.adapter.isCurrent?.() !== false,
    };
  }
  private async openNow(
    to: unknown,
    sourceId: string | undefined,
    replace: boolean,
    menuId: string | undefined,
    assistantDigest?: string,
  ) {
    if (this.disposed || changedWorkspaceAuthIdentity(this.authSnapshot, this.readAuthSnapshot()))
      throw new RuntimeNavigationCancelled();
    const source = this.tabs.find((tab) => tab.id === (sourceId ?? this.activeId));
    if (sourceId && !source) throw new RuntimeNavigationCancelled();
    this.cancelBack();
    const background = Boolean(sourceId && sourceId !== this.activeId);
    const base = source?.route ?? {
      pathname: buildRuntimePath('', this.applicationId, 'app'),
      search: '',
      hash: '',
    };
    const menuSearch = record(to).search;
    const resolved = resolveRuntimeNavigateTarget(
      to,
      menuId ? { ...base, search: typeof menuSearch === 'string' ? menuSearch : '' } : base,
      this.applicationId,
    );
    let route: WorkspaceLocation;
    if (typeof resolved === 'string') {
      if (!resolved.startsWith('/')) {
        if (background) throw new RuntimeNavigationCancelled();
        if (await this.confirmLeave()) this.navigate(resolved);
        else throw new RuntimeNavigationCancelled();
        return;
      }
      const parsed = new URL(resolved, 'http://runtime.local');
      route = { pathname: parsed.pathname, search: parsed.search, hash: parsed.hash };
    } else
      route = {
        pathname: resolved.pathname ?? base.pathname,
        search: resolved.search ?? '',
        hash: resolved.hash ?? '',
      };
    const pageId = this.pageId(route.pathname);
    const leaving = this.leavesWorkspace(route);
    if (!pageId || (leaving && this.flushBeforeLeave)) {
      if (background) throw new RuntimeNavigationCancelled();
      if (await (leaving ? this.confirmLeave() : this.guard(this.tabs))) {
        this.approvedDestination = routeKey(route);
        this.navigate(resolved, { replace });
      } else throw new RuntimeNavigationCancelled();
      return;
    }
    const intent = record(record(to).workspace) as WorkspaceNavigation;
    const isQuery =
      !record(to).pageId && !record(to).fileId && !record(to).pathname && Boolean(record(to).query);
    if (isQuery && source) {
      if (routeKey(route) === routeKey(source.route)) return;
      source.route = { ...route, state: runtimeQueryNavigationState(source.route, route.search) };
      if (source.id === this.activeId) this.write(source, replace);
      this.changed();
      return;
    }
    const destination = record(to);
    const identityQuery = new URLSearchParams();
    for (const [key, value] of Object.entries({
      ...record(destination.params),
      ...record(destination.query),
    })) {
      if (value !== null && value !== undefined) identityQuery.set(key, String(value));
    }
    const preview = new URLSearchParams(route.search).get('__locodePreview');
    if (preview) identityQuery.set('__locodePreview', preview);
    const identity =
      destination.pageId || destination.fileId
        ? routeKey({
            ...route,
            search: identityQuery.toString(),
            hash: typeof destination.hash === 'string' ? destination.hash : '',
          })
        : routeKey(route);
    let target =
      intent.target === 'tab' && intent.reuse !== 'never'
        ? this.tabs.find((tab) => tab.identity === identity && tab.businessKey === intent.key)
        : undefined;
    if (target) {
      // Restored and unopened tabs have no mounted instance yet.
      if (assistantDigest && !target.content && target.assistantEntryDigest !== assistantDigest) {
        target.assistantEntryDigest = assistantDigest;
        delete target.assistantRejected;
        target.revision++;
      }
      if (!background) {
        this.activeId = target.id;
        this.write(target, replace);
      }
      if (intent.refresh)
        await this.refreshTabs(source?.id ?? '', { key: target.businessKey ?? target.id }, target);
      this.changed();
      return this.openingReceipt(target, false);
    }
    if (intent.target === 'tab' || !source) {
      if (this.tabs.length >= 20) {
        this.report('limit');
        throw new RuntimeNavigationCancelled();
      }
      target = this.create(route);
      if (assistantDigest) target.assistantEntryDigest = assistantDigest;
      target.openerId = source?.id;
      this.tabs.push(target);
    } else {
      if (source.identity === identity) {
        if (intent.refresh) await this.refreshTabs(source.id, 'opener', source);
        return;
      }
      if (!(await this.guard([source]))) throw new RuntimeNavigationCancelled();
      target = source;
      target.route = route;
      target.identity = identity;
      target.pageId = pageId;
      delete target.assistantEntryDigest;
      delete target.assistantRejected;
      target.content = undefined;
      target.revision++;
      target.refresh = undefined;
      target.pending = false;
      target.refreshing = false;
      target.dirtyOwners.clear();
      target.dynamicTitle = undefined;
    }
    target.businessKey = intent.key;
    target.initialTitle = intent.title;
    target.pageTitle = undefined;
    target.menuId = menuId ?? source?.menuId;
    target.route = {
      ...route,
      state: menuId ? undefined : buildRuntimeMenuNavigationState(base, route, this.applicationId),
    };
    if (!background) {
      this.activeId = target.id;
      this.write(target, replace);
    }
    this.changed();
    return this.openingReceipt(target, true);
  }
  async refreshTabs(
    sourceId: string,
    target: WorkspaceRefreshTarget = 'opener',
    exact?: WorkspaceTab,
  ): Promise<WorkspaceRefreshResult> {
    if (!isWorkspaceRefreshTarget(target)) throw new TypeError('Invalid workspace refresh target');
    const source = this.tabs.find((tab) => tab.id === sourceId);
    if (this.disposed || source?.adapter.isCurrent?.() === false || (!source && !exact))
      return { accepted: 0, unsupported: 0, missing: true };
    const matches = exact
      ? [exact]
      : target === 'opener'
        ? this.tabs.filter((tab) => tab.id === source?.openerId)
        : this.tabs.filter((tab) =>
            'key' in target ? tab.businessKey === target.key : tab.pageId === target.pageId,
          );
    let accepted = 0;
    let unsupported = 0;
    for (const tab of matches) {
      if (!tab.refresh) {
        unsupported++;
        continue;
      }
      tab.pending = true;
      accepted++;
      void this.flush(tab);
    }
    this.changed();
    return { accepted, unsupported, missing: matches.length === 0 };
  }
  private async flush(tab: WorkspaceTab, force = false) {
    if (
      this.disposed ||
      tab.adapter.isCurrent?.() === false ||
      !this.tabs.includes(tab) ||
      tab.id !== this.activeId ||
      (!force && tab.dirtyOwners.size) ||
      !tab.pending ||
      !tab.refresh ||
      tab.refreshing
    )
      return;
    tab.pending = false;
    tab.refreshing = true;
    const revision = tab.revision;
    this.changed();
    const restoreScroll = tab.captureScroll?.();
    try {
      await tab.refresh();
    } catch (error) {
      if (tab.revision === revision && this.tabs.includes(tab) && tab.adapter.isCurrent?.())
        this.report('refresh', error);
    } finally {
      if (tab.revision === revision && this.tabs.includes(tab) && !this.disposed) {
        restoreScroll?.();
        tab.refreshing = false;
        this.changed();
        if (tab.pending)
          queueMicrotask(() => {
            void this.flush(tab);
          });
      }
    }
  }
  async refresh(id: string) {
    const tab = this.tabs.find((tab) => tab.id === id);
    if (!tab || !tab.refresh || !(await this.guard([tab]))) return;
    tab.pending = true;
    // An explicit refresh confirms permission to run despite the current dirty declaration.
    await this.flush(tab, true);
  }
  async reloadTab(id: string) {
    const tab = this.tabs.find((tab) => tab.id === id);
    if (!tab || !(await this.guard([tab]))) return;
    delete tab.assistantEntryDigest;
    delete tab.assistantRejected;
    tab.content = undefined;
    tab.revision++;
    tab.refresh = undefined;
    tab.pending = false;
    tab.refreshing = false;
    tab.dirtyOwners.clear();
    this.activate(id);
    this.reload?.();
  }
  async close(ids: string[]) {
    const removed = this.tabs.filter((tab) => ids.includes(tab.id));
    if (!(await this.guard(removed))) return false;
    const activeRemoved = removed.some((tab) => tab.id === this.activeId);
    const previousIndex = this.tabs.findIndex((tab) => tab.id === this.activeId);
    const opener = this.tabs.find(
      (tab) =>
        tab.id === removed.find((tab) => tab.id === this.activeId)?.openerId &&
        !ids.includes(tab.id),
    );
    this.tabs = this.tabs.filter((tab) => !ids.includes(tab.id));
    if (activeRemoved) {
      const next = opener ?? this.tabs[Math.max(0, previousIndex - 1)] ?? this.tabs[0];
      if (next) this.activate(next.id);
      else {
        this.activeId = undefined;
        this.navigate(
          { pathname: buildRuntimePath('', this.applicationId, 'app'), search: '', hash: '' },
          { replace: true, state: { __workspaceEmpty: true } },
        );
      }
    }
    this.changed();
    return true;
  }
  reorder(sourceId: string, targetId: string) {
    const from = this.tabs.findIndex((tab) => tab.id === sourceId);
    const to = this.tabs.findIndex((tab) => tab.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [tab] = this.tabs.splice(from, 1);
    this.tabs.splice(to, 0, tab!);
    this.changed();
  }
  shouldBlock(next: WorkspaceLocation): boolean {
    if (this.approvedDestination === routeKey(next)) {
      this.approvedDestination = undefined;
      return false;
    }
    if (this.flushBeforeLeave && this.leavesWorkspace(next)) return true;
    if (!this.pageId(next.pathname)) return this.dirty;
    const id = record(record(next.state).__workspace).tabId;
    const tab = this.tabs.find((item) => item.id === id);
    return Boolean(
      tab?.dirtyOwners.size &&
      routeKey(tab.route) !== routeKey(next) &&
      !isSameWorkspaceEntry(tab, next),
    );
  }
  blockBack() {
    if (this.pendingBack?.timer) {
      clearTimeout(this.pendingBack.timer);
      this.pendingBack.timer = undefined;
    }
  }
  cancelBack() {
    const pending = this.pendingBack;
    if (!pending) return;
    if (pending.timer) clearTimeout(pending.timer);
    this.pendingBack = undefined;
    pending.reject(new RuntimeNavigationCancelled());
  }
  private finishBack() {
    const pending = this.pendingBack;
    if (!pending) return;
    if (pending.timer) clearTimeout(pending.timer);
    this.pendingBack = undefined;
    pending.resolve();
  }
  dispose() {
    this.finishBack();
    this.disposed = true;
    this.listeners.clear();
    this.tabs = [];
  }
}
