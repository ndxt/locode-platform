import type { AssistantPageInstance } from '@shenbi/engine';
import { applicationsText } from '../../i18n';
import type { AgentNavigationTarget } from './agent-runtime-client';

export interface ActiveAssistantPage {
  pageId: string;
  definitionDigest: string;
  bindingId: string;
}

export interface MountedAssistantPage {
  pageId: string;
  definitionDigest: string;
  actions: string[];
  instance: AssistantPageInstance;
}

function changedPage(): Error {
  return new Error(applicationsText('assistantPageChanged'));
}

/** One authenticated assistant workspace. Bind to the mounted instance, never to its title or URL. */
export class AssistantPageWorkspace {
  private mounted = new Map<string, MountedAssistantPage>();
  private selected?: string | undefined;
  private generation = 0;
  private automaticOpenBlocked = false;
  private listeners = new Set<() => void>();
  private bindings = new Map<
    string,
    {
      generation: number;
      revision: number;
      page: MountedAssistantPage;
      snapshots: Map<string, string>;
    }
  >();

  private notify() {
    for (const listener of this.listeners) listener();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  select(tabId: string | undefined, automaticOpenBlocked = false) {
    if (this.selected === tabId && this.automaticOpenBlocked === automaticOpenBlocked) return;
    this.automaticOpenBlocked = automaticOpenBlocked;
    this.selected = tabId;
    this.invalidate();
  }

  private invalidate() {
    this.generation++;
    this.bindings.clear();
    this.notify();
  }

  get allowsAutomaticOpen() {
    return !this.automaticOpenBlocked;
  }

  get version() {
    return this.generation;
  }

  register(tabId: string, page: MountedAssistantPage) {
    this.mounted.set(tabId, page);
    if (tabId === this.selected) this.invalidate();
    return () => {
      if (this.mounted.get(tabId) !== page) return;
      this.mounted.delete(tabId);
      if (tabId === this.selected) this.invalidate();
    };
  }

  capture(): ActiveAssistantPage | undefined {
    const page = this.selected && this.mounted.get(this.selected);
    if (!page) return;
    const snapshots = new Map<string, string>();
    for (const id of page.actions) {
      try {
        snapshots.set(id, JSON.stringify(page.instance.snapshot(id)));
      } catch {
        // A form may still be mounting. A future turn can bind when it is ready.
      }
    }
    if (!snapshots.size) return;
    const bindingId = crypto.randomUUID();
    if (this.bindings.size >= 16) this.bindings.delete(this.bindings.keys().next().value!);
    this.bindings.set(bindingId, {
      generation: this.generation,
      revision: page.instance.revision,
      page,
      snapshots,
    });
    return { pageId: page.pageId, definitionDigest: page.definitionDigest, bindingId };
  }

  unchanged(bindingId: string) {
    const b = this.bindings.get(bindingId);
    if (!b || b.generation !== this.generation || b.revision !== b.page.instance.revision)
      return false;
    try {
      for (const [id, snapshot] of b.snapshots) {
        if (JSON.stringify(b.page.instance.snapshot(id)) !== snapshot) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  resolve(target: ActiveAssistantPage, actionId: string) {
    const binding = this.bindings.get(target.bindingId);
    const mounted = () =>
      Boolean(
        binding &&
        this.generation === binding.generation &&
        this.selected &&
        this.mounted.get(this.selected) === binding.page,
      );
    if (
      !binding ||
      binding.revision !== binding.page.instance.revision ||
      !mounted() ||
      binding.page.pageId !== target.pageId ||
      binding.page.definitionDigest !== target.definitionDigest ||
      !binding.snapshots.has(actionId)
    ) {
      throw changedPage();
    }
    const snapshot = binding.page.instance.snapshot(actionId);
    if (binding.snapshots.get(actionId) !== JSON.stringify(snapshot)) throw changedPage();
    return { instance: binding.page.instance, isCurrent: mounted, snapshot };
  }

  /** Compare the effective filters of proposals from one assistant message, on this device only. */
  distinctCurrentQueries(targets: AgentNavigationTarget[]) {
    if (targets.length < 2) return targets;
    const seen = new Set<string>();
    return targets.filter((target) => {
      const action = target.pageAction;
      if (
        action?.mode !== 'current' ||
        !action.bindingId ||
        !target.navigationId ||
        action.receipt ||
        !action.gateways?.length
      )
        return true;
      try {
        const { snapshot } = this.resolve(
          {
            pageId: target.pageId,
            definitionDigest: target.definitionDigest,
            bindingId: action.bindingId,
          },
          action.actionId,
        );
        const fields = { ...snapshot, ...action.values };
        const sources = action.gateways.map((g) => [
          g.gatewayFileId,
          g.definitionDigest,
          sortedEntries(g.bindings),
        ]);
        if (action.gateways.some((g) => !g.gatewayFileId || !g.definitionDigest)) return true;
        const key = JSON.stringify([
          target.applicationId,
          target.pageId,
          target.definitionDigest,
          action.bindingId,
          action.actionId,
          sources,
          sortedEntries(fields),
        ]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      } catch {
        // Without a matching live binding the omitted filters cannot be established.
        return true;
      }
    });
  }

  async whenReady(
    tabId: string,
    pageId: string,
    definitionDigest: string,
    stillSelected: () => boolean,
  ) {
    return new Promise<ActiveAssistantPage>((resolve, reject) => {
      const finish = (target?: ActiveAssistantPage) => {
        clearTimeout(timer);
        clearInterval(retry);
        this.listeners.delete(check);
        if (target) resolve(target);
        else reject(changedPage());
      };
      const check = () => {
        if (!stillSelected()) return finish();
        if (this.selected !== tabId) return;
        const page = this.mounted.get(tabId);
        if (!page) return;
        if (page.pageId !== pageId || page.definitionDigest !== definitionDigest) return finish();
        const target = this.capture();
        if (target) finish(target);
      };
      const timer = setTimeout(finish, 15000);
      // Form refs register after layout and may arrive in a lazy component.
      const retry = setInterval(check, 100);
      this.listeners.add(check);
      check();
    });
  }
}

function sortedEntries(values: Record<string, unknown>) {
  return Object.keys(values)
    .sort()
    .map((key) => [key, values[key]]);
}
