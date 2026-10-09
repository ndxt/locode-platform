import { issueText } from './i18n';
import { useSyncExternalStore } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  getCapabilities,
  getCounts,
  getIssue,
  getLabelSuggestions,
  getMembers,
  getStats,
  listComments,
  listIssues,
} from './api';
import { parseIssueQuery } from './query';
import type {
  IssueCapabilities,
  IssueComment,
  IssueCounts,
  IssueListFilter,
  IssueMember,
  IssueRecord,
  IssueStats,
} from './types';

export interface IssueStoreSnapshot {
  applicationId?: string | undefined;
  query: string;
  page: number;
  pageSize: number;
  rows: IssueRecord[];
  total: number;
  counts: IssueCounts;
  capabilities?: IssueCapabilities | undefined;
  members: IssueMember[];
  labelSuggestions: string[];
  details: Record<string, IssueRecord | undefined>;
  comments: Record<string, IssueComment[] | undefined>;
  stats?: IssueStats | undefined;
  loadingList: boolean;
  loadingStats: boolean;
  error?: string | undefined;
}

const EMPTY_COUNTS: IssueCounts = { openCount: 0, closedCount: 0, totalCount: 0 };

function initialSnapshot(applicationId?: string): IssueStoreSnapshot {
  return {
    ...(applicationId ? { applicationId } : {}),
    query: 'is:open',
    page: 1,
    pageSize: 20,
    rows: [],
    total: 0,
    counts: EMPTY_COUNTS,
    members: [],
    labelSuggestions: [],
    details: {},
    comments: {},
    loadingList: false,
    loadingStats: false,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error || issueText('errors.requestFailed'));
}

export class IssueStore {
  private snapshot: IssueStoreSnapshot = initialSnapshot();
  private readonly listeners = new Set<() => void>();
  private generation = 0;
  private listRequest = 0;

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private patch(patch: Partial<IssueStoreSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  ensureApplication(context: PluginContext): number {
    const applicationId = context.backend?.applicationId;
    if (this.snapshot.applicationId !== applicationId) {
      this.generation += 1;
      this.snapshot = initialSnapshot(applicationId);
      this.listeners.forEach((listener) => listener());
    }
    return this.generation;
  }

  setQuery(query: string) {
    this.patch({ query, page: 1 });
  }

  setPage(page: number) {
    this.patch({ page: Math.max(1, page) });
  }

  async loadBootstrap(context: PluginContext) {
    const generation = this.ensureApplication(context);
    try {
      const [counts, capabilities, members, labelSuggestions] = await Promise.all([
        getCounts(context),
        getCapabilities(context),
        getMembers(context),
        getLabelSuggestions(context),
      ]);
      if (generation !== this.generation) return;
      this.patch({ counts, capabilities, members, labelSuggestions, error: undefined });
    } catch (error) {
      if (generation === this.generation) this.patch({ error: errorMessage(error) });
    }
  }

  async loadList(context: PluginContext, extraFilter: IssueListFilter = {}) {
    const generation = this.ensureApplication(context);
    const listRequest = ++this.listRequest;
    const { query, page, pageSize, capabilities } = this.snapshot;
    this.patch({ loadingList: true, error: undefined });
    try {
      const filter = {
        taskState: 'O' as const,
        ...parseIssueQuery(query, capabilities?.userCode ?? context.backend?.userCode),
        ...extraFilter,
      };
      const result = await listIssues(context, filter, page, pageSize);
      if (generation !== this.generation || listRequest !== this.listRequest) return;
      this.patch({ rows: result.rows, total: result.total, loadingList: false });
    } catch (error) {
      if (generation === this.generation && listRequest === this.listRequest) {
        this.patch({ loadingList: false, error: errorMessage(error) });
      }
    }
  }

  async loadDetail(context: PluginContext, taskId: string, force = false) {
    const generation = this.ensureApplication(context);
    if (!force && this.snapshot.details[taskId]) return this.snapshot.details[taskId];
    const detail = await getIssue(context, taskId);
    if (generation !== this.generation) return undefined;
    this.patch({ details: { ...this.snapshot.details, [taskId]: detail } });
    return detail;
  }

  async loadComments(context: PluginContext, taskId: string) {
    const generation = this.ensureApplication(context);
    const comments = await listComments(context, taskId);
    if (generation !== this.generation) return [];
    this.patch({ comments: { ...this.snapshot.comments, [taskId]: comments } });
    return comments;
  }

  async loadStats(context: PluginContext, taskState: 'O' | 'C' | 'all', days: 7 | 30 | 90) {
    const generation = this.ensureApplication(context);
    this.patch({ loadingStats: true, error: undefined });
    try {
      const stats = await getStats(context, taskState, days);
      if (generation !== this.generation) return;
      this.patch({ stats, loadingStats: false });
    } catch (error) {
      if (generation === this.generation) {
        this.patch({ loadingStats: false, error: errorMessage(error) });
      }
    }
  }

  async invalidate(context: PluginContext, taskId?: string) {
    if (taskId) {
      const details = { ...this.snapshot.details };
      const comments = { ...this.snapshot.comments };
      delete details[taskId];
      delete comments[taskId];
      this.patch({ details, comments, stats: undefined });
    } else {
      this.patch({ details: {}, comments: {}, stats: undefined });
    }
    await Promise.all([this.loadBootstrap(context), this.loadList(context)]);
  }
}

export function useIssueStore(store: IssueStore): IssueStoreSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
