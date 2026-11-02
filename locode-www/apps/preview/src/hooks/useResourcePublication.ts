import { createDisplayError } from '@shenbi/i18n/core';
import { previewText } from '../frontend-i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ResourcePublicationApi,
  loadResourcePublicationTargets,
  saveAndSyncResourceDraft,
  publishResourceBatch,
  publicationKey,
  type ResourcePublicationHost,
  type ResourcePublicationResult,
  type ResourcePublicationTarget,
  type PublicationVfs,
} from '../../../locode-shell/src/locode/resource-publication';

interface Options {
  enabled: boolean;
  applicationId: string;
  projectId: string;
  vfs: PublicationVfs;
  activeFileId?: string | undefined;
  getDirtyFileIds: ResourcePublicationHost['getDirtyFileIds'];
  getFileRevision?: ResourcePublicationHost['getFileRevision'];
  saveFile: ResourcePublicationHost['saveFile'];
}

export function useResourcePublication(options: Options) {
  const { enabled, applicationId, projectId, vfs, activeFileId } = options;
  const callbacks = useRef(options);
  callbacks.current = options;
  const [targets, setTargets] = useState<ResourcePublicationTarget[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, ResourcePublicationResult>>({});
  const [open, setOpen] = useState(false);
  const scope = useMemo(
    () => ({
      api: new ResourcePublicationApi(applicationId),
      abort: new AbortController(),
      request: 0,
      busy: false,
    }),
    [applicationId, projectId, vfs, enabled],
  );

  const host = useMemo<ResourcePublicationHost>(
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
      const errors = { ...scope.api.queryErrors };
      const next = await loadResourcePublicationTargets(vfs, projectId, statuses);
      if (request === scope.request && !scope.abort.signal.aborted) {
        setTargets(
          next.map((target) =>
            errors[target.docType === 'api' ? 'api' : 'page']
              ? { ...target, status: undefined }
              : target,
          ),
        );
        setError(Object.values(errors).join('；') || undefined);
      }
    } catch (failure) {
      const local = await loadResourcePublicationTargets(vfs, projectId, []).catch(() => undefined);
      if (request === scope.request && !scope.abort.signal.aborted) {
        setError(
          failure instanceof Error
            ? failure.message
            : previewText('failedToQueryPublicationStatus'),
        );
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
    async (selection: readonly ResourcePublicationTarget[]) => {
      if (!enabled || scope.busy || scope.abort.signal.aborted) return [];
      const frozen = selection.filter(
        (target) => target.status && target.status.status !== 'unknown',
      );
      if (frozen.length === 0) return [];
      scope.busy = true;
      setBusy(true);
      setResults(
        Object.fromEntries(
          frozen.map((target) => [
            publicationKey(target),
            {
              resourceId: target.resourceId,
              docType: target.docType,
              phase: 'queued',
            },
          ]),
        ),
      );
      try {
        return await publishResourceBatch(host, frozen, (result) => {
          if (!scope.abort.signal.aborted)
            setResults((previous) => ({ ...previous, [publicationKey(result)]: result }));
        });
      } finally {
        scope.busy = false;
        if (!scope.abort.signal.aborted) {
          setBusy(false);
          await refresh();
        }
      }
    },
    [enabled, scope, host, refresh],
  );

  const preparePreview = useCallback(
    async (target: ResourcePublicationTarget) => {
      if (scope.busy)
        throw createDisplayError(() => previewText('savingOrPublishingTryAgainShortly'));
      scope.busy = true;
      setBusy(true);
      try {
        return await saveAndSyncResourceDraft(host, target);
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
    async (target: ResourcePublicationTarget) => {
      if (scope.busy)
        throw createDisplayError(() => previewText('savingOrPublishingTryAgainShortly'));
      scope.busy = true;
      setBusy(true);
      try {
        const related = target.fileId
          ? ((await vfs.getResourcePublicationFileIds?.(projectId, target.fileId)) ??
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
