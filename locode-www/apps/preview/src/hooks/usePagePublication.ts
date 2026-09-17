import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PagePublicationApi,
  loadPagePublicationTargets,
  saveAndSyncPageDraft,
  publishPageBatch,
  type PagePublicationHost,
  type PagePublicationResult,
  type PagePublicationTarget,
  type PublicationVfs,
} from '../../../locode-shell/src/locode/page-publication';

interface Options {
  enabled: boolean;
  applicationId: string;
  projectId: string;
  vfs: PublicationVfs;
  activeFileId?: string | undefined;
  getDirtyFileIds: PagePublicationHost['getDirtyFileIds'];
  getFileRevision?: PagePublicationHost['getFileRevision'];
  saveFile: PagePublicationHost['saveFile'];
}

export function usePagePublication(options: Options) {
  const { enabled, applicationId, projectId, vfs, activeFileId } = options;
  const callbacks = useRef(options);
  callbacks.current = options;
  const [targets, setTargets] = useState<PagePublicationTarget[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, PagePublicationResult>>({});
  const [open, setOpen] = useState(false);
  const scope = useMemo(
    () => ({
      api: new PagePublicationApi(applicationId),
      abort: new AbortController(),
      request: 0,
      busy: false,
    }),
    [applicationId, projectId, vfs, enabled],
  );

  const host = useMemo<PagePublicationHost>(
    () => ({
      api: scope.api,
      vfs,
      projectId,
      signal: scope.abort.signal,
      getDirtyFileIds: () => callbacks.current.getDirtyFileIds(),
      getFileRevision: (fileId) => callbacks.current.getFileRevision?.(fileId),
      saveFile: (fileId) => callbacks.current.saveFile(fileId),
    }),
    [scope, vfs, projectId],
  );

  const refresh = useCallback(async () => {
    if (!enabled || scope.abort.signal.aborted) return;
    const request = ++scope.request;
    setLoading(true);
    try {
      const statuses = await scope.api.list(scope.abort.signal);
      const next = await loadPagePublicationTargets(vfs, projectId, statuses);
      if (request === scope.request && !scope.abort.signal.aborted) {
        setTargets(next);
        setError(undefined);
      }
    } catch (failure) {
      const local = await loadPagePublicationTargets(vfs, projectId, []).catch(() => undefined);
      if (request === scope.request && !scope.abort.signal.aborted) {
        setError(failure instanceof Error ? failure.message : '发布状态查询失败');
        // Keep the names and local IDs, but never present stale publication status as authoritative.
        setTargets((previous) =>
          (local ?? previous).map((target) => ({ ...target, status: undefined })),
        );
      }
    } finally {
      if (request === scope.request && !scope.abort.signal.aborted) setLoading(false);
    }
  }, [enabled, scope, vfs, projectId]);

  useEffect(() => {
    if (!enabled) return;
    setTargets([]);
    setResults({});
    setError(undefined);
    setBusy(false);
    setOpen(false);
    // React StrictMode repeats setup/cleanup without constructing a new memoized scope.
    if (scope.abort.signal.aborted) scope.abort = new AbortController();
    host.signal = scope.abort.signal;
    void refresh();
    const focused = () => {
      void refresh();
    };
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = enabled
      ? vfs.subscribeWorkspace?.(projectId, () => {
          clearTimeout(refreshTimer);
          refreshTimer = setTimeout(focused, 150);
        })
      : undefined;
    window.addEventListener('focus', focused);
    return () => {
      scope.abort.abort();
      clearTimeout(refreshTimer);
      unsubscribe?.();
      window.removeEventListener('focus', focused);
    };
  }, [enabled, scope, host, refresh, vfs, projectId]);

  useEffect(() => {
    void refresh();
  }, [activeFileId, refresh]);

  const publish = useCallback(
    async (selection: readonly PagePublicationTarget[]) => {
      if (!enabled || error || scope.busy || scope.abort.signal.aborted) return [];
      scope.busy = true;
      setBusy(true);
      const frozen = [...selection];
      setResults(
        Object.fromEntries(
          frozen.map((target) => [
            target.pageId,
            {
              pageId: target.pageId,
              phase: 'queued',
            },
          ]),
        ),
      );
      try {
        return await publishPageBatch(host, frozen, (result) => {
          if (!scope.abort.signal.aborted)
            setResults((previous) => ({ ...previous, [result.pageId]: result }));
        });
      } finally {
        scope.busy = false;
        if (!scope.abort.signal.aborted) {
          setBusy(false);
          await refresh();
        }
      }
    },
    [enabled, error, scope, host, refresh],
  );

  const preparePreview = useCallback(
    async (target: PagePublicationTarget) => {
      if (scope.busy) throw new Error('正在保存或发布页面，请稍后再试');
      scope.busy = true;
      setBusy(true);
      try {
        return await saveAndSyncPageDraft(host, target);
      } finally {
        scope.busy = false;
        if (!scope.abort.signal.aborted) {
          setBusy(false);
          await refresh();
        }
      }
    },
    [host, scope, refresh],
  );

  const saveDraft = useCallback(
    async (target: PagePublicationTarget) => {
      if (scope.busy) throw new Error('正在保存或发布页面，请稍后再试');
      scope.busy = true;
      setBusy(true);
      try {
        const related = target.fileId
          ? ((await vfs.getPagePublicationFileIds?.(projectId, target.fileId)) ??
            target.relatedFileIds)
          : target.relatedFileIds;
        for (const fileId of related) {
          host.signal?.throwIfAborted();
          if (host.getDirtyFileIds().has(fileId) || fileId === target.fileId)
            await host.saveFile(fileId);
        }
      } finally {
        scope.busy = false;
        if (!scope.abort.signal.aborted) {
          setBusy(false);
          await refresh();
        }
      }
    },
    [host, scope, refresh, vfs, projectId],
  );

  return {
    targets,
    error,
    loading,
    busy,
    results,
    open,
    setOpen,
    refresh,
    publish,
    preparePreview,
    saveDraft,
  };
}
