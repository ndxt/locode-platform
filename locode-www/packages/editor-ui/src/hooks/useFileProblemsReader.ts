import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import {
  isFileTabState,
  isFileTabUnavailable,
  type FileTabState,
  type TabState,
} from '@shenbi/editor-core';
import type {
  DiagnosticProviderContribution,
  FileProblemsReport,
  FileProblemsStatus,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import { getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { formatValidationIssue } from '../diagnostics/validation-message';
import {
  createFileProblemsReader,
  fileProblemsInputVersion,
  problemsFingerprint,
  type FileProblemsSnapshot,
  type FileProblemsHost,
} from '../diagnostics/file-problems';

interface FileProblemsReaderOptions {
  scope: string;
  tabs?: readonly TabState[] | undefined;
  activeTabId?: string | undefined;
  providers: readonly DiagnosticProviderContribution[];
  pluginContext: PluginContext;
  refreshVersion: string;
  getContent(tab: FileTabState): unknown;
}

const statusOrder: readonly FileProblemsStatus[] = [
  'failed',
  'checking',
  'stale',
  'incomplete',
  'ready',
];

export function useFileProblemsReader(options: FileProblemsReaderOptions) {
  const latest = useRef(options);
  latest.current = options;
  const navigation = useRef({ scope: options.scope, id: options.activeTabId, version: 0 });
  if (navigation.current.scope !== options.scope || navigation.current.id !== options.activeTabId) {
    navigation.current = {
      scope: options.scope,
      id: options.activeTabId,
      version: navigation.current.version + 1,
    };
  }
  const listeners = useRef(new Set<() => void>());

  const host = useMemo<FileProblemsHost>(
    () => ({
      getState: () => ({
        scope: latest.current.scope,
        activeTabId: latest.current.activeTabId,
        navigationVersion: navigation.current.version,
        tabs: (latest.current.tabs ?? []).filter(isFileTabState),
      }),
      subscribe: (listener) => {
        listeners.current.add(listener);
        const unsubscribe = useDiagnosticStore.subscribe(listener);
        return () => {
          listeners.current.delete(listener);
          unsubscribe();
        };
      },
      execute: (command, payload) =>
        latest.current.pluginContext.commands?.execute(command, payload),
      readReport: (fileId): FileProblemsSnapshot | undefined => {
        const current = latest.current;
        const tab = current.tabs?.find(
          (item): item is FileTabState => isFileTabState(item) && item.fileId === fileId,
        );
        if (!tab || isFileTabUnavailable(tab)) return undefined;
        const content = current.getContent(tab);
        const inputVersion = fileProblemsInputVersion(current.scope, fileId, content);
        const stored = useDiagnosticStore.getState().files[fileId];
        const providers = current.providers.filter(
          (provider) => !provider.fileTypes?.length || provider.fileTypes.includes(tab.fileType),
        );
        const context = {
          file: { id: fileId, type: tab.fileType, path: tab.filePath, name: tab.fileName },
          content:
            content && typeof content === 'object' && !Array.isArray(content)
              ? (content as Record<string, unknown>)
              : undefined,
          pluginContext: current.pluginContext,
          refreshVersion: current.refreshVersion,
        };
        const reports = providers.map((provider): { id: string; report: FileProblemsReport } => ({
          id: provider.id,
          report: provider.readReport?.(context) ?? {
            status:
              stored?.status === 'error'
                ? 'failed'
                : stored?.status === 'ready'
                  ? 'ready'
                  : 'checking',
            issues: stored?.providers[provider.id] ?? [],
            revision: `${stored?.revision ?? ''}:${stored?.updatedAt ?? ''}`,
          },
        }));
        const issues = reports
          .flatMap(({ report }) => report.issues)
          .map((issue) => ({
            ...issue,
            message: issue.message ?? formatValidationIssue(issue),
            origin: {
              fileId,
              ...issue.origin,
              ...(!issue.origin?.fileId || issue.origin.fileId === fileId
                ? { path: issue.origin?.path ?? tab.filePath }
                : {}),
            },
          }));
        let status: FileProblemsStatus =
          statusOrder.find((level) => reports.some(({ report }) => report.status === level)) ??
          'incomplete';
        if (
          !stored ||
          !inputVersion ||
          inputVersion !== stored.inputVersion ||
          stored.status === 'checking'
        )
          status = 'checking';
        else if (stored.status === 'error') status = 'failed';
        if (!providers.length) status = 'incomplete';
        return {
          source:
            tab.isDirty ||
            issues.some((issue) => issue.origin?.unsaved) ||
            reports.some(({ report }) => Number(report.details?.unsavedTableCount) > 0)
              ? 'working'
              : 'saved',
          report: {
            status,
            issues,
            revision: problemsFingerprint([
              inputVersion,
              stored?.inputVersion,
              stored?.status,
              stored?.updatedAt,
              reports.map(({ id, report }) => [id, report.revision]),
            ]),
            details: {
              ...(inputVersion ? { contentVersion: inputVersion } : {}),
              ...(providers.length
                ? {
                    providers: reports.map(({ id, report }) => ({
                      id,
                      status: report.status,
                      ...report.details,
                    })),
                  }
                : { reason: 'no-problem-provider' }),
            },
          },
        };
      },
      resolvePaths: async (fileIds) => {
        const result = new Map<string, string>();
        for (const tab of latest.current.tabs ?? []) {
          if (fileIds.includes(tab.fileId) && isFileTabState(tab))
            result.set(tab.fileId, tab.filePath);
        }
        if (fileIds.every((id) => result.has(id))) return result;
        const tree = await getPluginStorageAccess(latest.current.pluginContext)
          .filesystem?.listTree?.()
          .catch(() => undefined);
        const walk = (nodes: NonNullable<typeof tree>) => {
          for (const node of nodes) {
            if (fileIds.includes(node.id)) result.set(node.id, node.path);
            if (node.children) walk(node.children);
          }
        };
        if (tree) walk(tree);
        return result;
      },
    }),
    [],
  );

  const readerRef = useRef<ReturnType<typeof createFileProblemsReader> | undefined>(undefined);
  useLayoutEffect(() => {
    const reader = createFileProblemsReader(host);
    readerRef.current = reader;
    return () => {
      reader.dispose();
      if (readerRef.current === reader) readerRef.current = undefined;
    };
  }, [host]);
  useLayoutEffect(() => {
    for (const notify of [...listeners.current]) notify();
  });
  return useCallback((request: unknown) => {
    const reader = readerRef.current;
    if (!reader) return Promise.reject(new DOMException('The workspace was closed.', 'AbortError'));
    return reader.read(request);
  }, []);
}
