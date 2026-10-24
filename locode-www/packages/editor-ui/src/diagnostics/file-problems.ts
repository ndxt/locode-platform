import type {
  FileProblem,
  FileProblemsPage,
  FileProblemsReport,
  ReadFileProblemsRequest,
} from '@shenbi/editor-plugin-api';
import type { FileTabState } from '@shenbi/editor-core';

export const FILE_PROBLEMS_TIMEOUT_MS = 12_000;
const OUTPUT_BUDGET = 12_000;
const supportedTypes = new Set(['page', 'mobile', 'api', 'flow', 'db', 'ontology']);

/** Content/report identity only; this is never an editor or VFS write token. */
export function problemsFingerprint(value: unknown): string {
  const text = JSON.stringify(value) ?? '';
  let left = 2166136261;
  let right = 5381;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    left = Math.imul(left ^ code, 16777619);
    right = Math.imul(right, 33) ^ code;
  }
  return `${text.length}:${(left >>> 0).toString(36)}:${(right >>> 0).toString(36)}`;
}

export function fileProblemsInputVersion(scope: string, fileId: string, content: unknown) {
  return content === undefined ? undefined : problemsFingerprint([scope, fileId, content]);
}

export interface FileProblemsHostState {
  scope: string;
  activeTabId?: string | undefined;
  navigationVersion: number;
  tabs: readonly FileTabState[];
}

export interface FileProblemsSnapshot {
  report: FileProblemsReport;
  source: FileProblemsPage['source'];
}

export interface FileProblemsHost {
  getState(): FileProblemsHostState;
  readReport(fileId: string): FileProblemsSnapshot | undefined;
  execute(command: string, payload: Record<string, unknown>): unknown | Promise<unknown>;
  subscribe(listener: () => void): () => void;
  resolvePaths?(fileIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

function abortError(message = 'Problem reading was cancelled.') {
  return new DOMException(message, 'AbortError');
}

function requestOf(value: unknown): ReadFileProblemsRequest {
  if (!value || typeof value !== 'object') throw new Error('A fileId is required.');
  const request = value as ReadFileProblemsRequest;
  if (typeof request.fileId !== 'string' || !request.fileId.trim())
    throw new Error('A fileId is required.');
  for (const key of ['offset', 'limit'] as const) {
    const number = request[key];
    if (
      number !== undefined &&
      (!Number.isSafeInteger(number) || number < (key === 'limit' ? 1 : 0))
    )
      throw new Error(`${key} must be a valid positive page bound.`);
  }
  if ((request.offset ?? 0) > 0 && !request.reportVersion)
    throw new Error('Continuation pages require reportVersion.');
  return request;
}

function fileOf(tab: FileTabState | undefined, fileId: string): FileProblemsPage['file'] {
  return {
    id: fileId,
    path: tab?.filePath ?? '',
    type: tab?.fileType ?? '',
    ...(tab?.fileName ? { name: tab.fileName } : {}),
  };
}

export function pageFileProblems(
  file: FileProblemsPage['file'],
  snapshot: FileProblemsSnapshot,
  request: ReadFileProblemsRequest,
  context: { scope: string; navigationVersion: number; opened: boolean; activated: boolean },
): FileProblemsPage {
  const { report, source } = snapshot;
  const reportVersion = problemsFingerprint([
    context.scope,
    context.navigationVersion,
    file,
    report,
  ]);
  const offset = request.offset ?? 0;
  const result: FileProblemsPage = {
    file,
    status: report.status,
    source,
    reportVersion,
    issues: [],
    total: report.issues.length,
    offset,
    hasMore: false,
    complete: false,
    opened: context.opened,
    activated: context.activated,
    ...(report.details ? { details: report.details } : {}),
  };
  if (request.reportVersion && request.reportVersion !== reportVersion) {
    return { ...result, status: 'stale', details: { reason: 'report-version-changed' } };
  }
  if (offset > report.issues.length) throw new Error('offset exceeds the report size.');
  if (JSON.stringify(result).length > OUTPUT_BUDGET / 2) {
    result.status = 'incomplete';
    result.details = { reason: 'report-metadata-exceeds-output-budget' };
  }
  const issues: FileProblem[] = [];
  const end = Math.min(report.issues.length, offset + Math.min(request.limit ?? 20, 100));
  for (let index = offset; index < end; index++) {
    const candidate = report.issues[index]!;
    if (
      JSON.stringify({ ...result, issues: [...issues, candidate] }).length >
      OUTPUT_BUDGET - 512
    ) {
      if (!issues.length) {
        result.status = 'incomplete';
        result.details = {
          ...result.details,
          reason: 'issue-exceeds-output-budget',
          issueOffset: index,
        };
      }
      break;
    }
    issues.push(candidate);
  }
  result.issues = issues;
  result.hasMore = offset + issues.length < report.issues.length;
  if (result.hasMore && issues.length) result.nextOffset = offset + issues.length;
  result.complete = result.status === 'ready' && !result.hasMore;
  return result;
}

/** Serial navigation and report reads. All rule execution remains in the existing provider effect. */
export function createFileProblemsReader(
  host: FileProblemsHost,
  timeoutMs = FILE_PROBLEMS_TIMEOUT_MS,
) {
  let queue = Promise.resolve();
  let disposed = false;
  let cancellationEpoch = 0;
  const pending = new Set<() => void>();

  const cancelNavigation = (message: string) => {
    cancellationEpoch++;
    return abortError(message);
  };
  const run = async (
    request: ReadFileProblemsRequest,
    scope: string,
    initiallyOpen: boolean,
    epoch: number,
  ) => {
    const deadline = Date.now() + timeoutMs;
    if (
      disposed ||
      epoch !== cancellationEpoch ||
      request.signal?.aborted ||
      host.getState().scope !== scope
    )
      throw abortError();
    const initial = host.getState();
    const initialTab = initial.tabs.find((tab) => tab.fileId === request.fileId);
    if (initiallyOpen && !initialTab) throw cancelNavigation('The file was closed.');
    if (initialTab && !supportedTypes.has(initialTab.fileType))
      throw new Error(`Problems are unavailable for file type ${initialTab.fileType}.`);
    const continuation = Boolean(request.reportVersion || request.offset);
    const existing = initialTab ? host.readReport(request.fileId) : undefined;
    let opened = false;
    let activated = false;
    const context = () => ({
      scope,
      navigationVersion: host.getState().navigationVersion,
      opened,
      activated,
    });
    const readSnapshot = async (): Promise<FileProblemsSnapshot> => {
      if (continuation) {
        if (!initialTab || !existing) {
          return {
            source: initialTab?.isDirty ? 'working' : 'saved',
            report: { status: 'stale', issues: [], revision: 'unavailable' },
          };
        }
        return existing;
      }

      return await new Promise<FileProblemsSnapshot>((resolve, reject) => {
        let sawTarget = initial.activeTabId === request.fileId;
        let sawTab = Boolean(initialTab);
        let commandDone = true;
        let commandError: unknown;
        let settled = false;
        let unsubscribe = () => {};
        let timer: ReturnType<typeof setTimeout> | undefined;
        const finish = (snapshot?: FileProblemsSnapshot, error?: unknown) => {
          if (settled) return;
          settled = true;
          unsubscribe();
          if (timer !== undefined) clearTimeout(timer);
          pending.delete(check);
          request.signal?.removeEventListener('abort', check);
          if (error) reject(error);
          else resolve(snapshot!);
        };
        const check = () => {
          try {
            const state = host.getState();
            if (disposed || state.scope !== scope)
              return finish(undefined, cancelNavigation('The workspace changed.'));
            if (request.signal?.aborted) return finish(undefined, abortError());
            const tab = state.tabs.find((item) => item.fileId === request.fileId);
            if (sawTab && !tab) return finish(undefined, cancelNavigation('The file was closed.'));
            sawTab ||= Boolean(tab);
            if (state.activeTabId === request.fileId) sawTarget = true;
            else if (sawTarget || state.activeTabId !== initial.activeTabId)
              return finish(undefined, cancelNavigation('The active file changed.'));
            if (commandError) return finish(undefined, commandError);
            if (!commandDone || state.activeTabId !== request.fileId || !tab) return;
            if (tab.loadState === 'error') {
              return finish({
                source: 'saved',
                report: {
                  status: 'failed',
                  issues: [],
                  revision: 'load-error',
                  details: { reason: tab.loadError ?? 'file-load-failed' },
                },
              });
            }
            if (tab.loadState === 'loading') return;
            if (!supportedTypes.has(tab.fileType))
              return finish(
                undefined,
                new Error(`Problems are unavailable for file type ${tab.fileType}.`),
              );
            const snapshot = host.readReport(request.fileId);
            if (
              snapshot &&
              snapshot.report.status !== 'checking' &&
              (initial.activeTabId === request.fileId ||
                !existing ||
                snapshot.report.revision !== existing.report.revision)
            )
              finish(snapshot);
          } catch (error) {
            finish(undefined, error);
          }
        };
        unsubscribe = host.subscribe(check);
        pending.add(check);
        request.signal?.addEventListener('abort', check, { once: true });
        timer = setTimeout(() => {
          check();
          if (settled) return;
          const snapshot = host.readReport(request.fileId);
          finish({
            source: snapshot?.source ?? 'saved',
            report: {
              issues: [],
              revision: 'pending',
              ...snapshot?.report,
              status: 'checking',
              details: { ...snapshot?.report.details, reason: 'report-not-ready' },
            },
          });
        }, timeoutMs);
        if (
          existing &&
          existing.report.status !== 'checking' &&
          (initial.activeTabId === request.fileId || existing.report.status === 'ready')
        ) {
          finish(existing);
        } else {
          if (!initialTab || initial.activeTabId !== request.fileId) {
            opened = !initialTab;
            activated = initial.activeTabId !== request.fileId;
            commandDone = false;
            Promise.resolve()
              .then(() => {
                if (
                  request.signal?.aborted ||
                  disposed ||
                  epoch !== cancellationEpoch ||
                  host.getState().scope !== scope
                )
                  throw abortError();
                return host.execute(initialTab ? 'tab.activate' : 'tab.open', {
                  fileId: request.fileId,
                  ...(!initialTab ? { activate: true, preview: false } : {}),
                });
              })
              .then(
                () => {
                  commandDone = true;
                  check();
                },
                (error: unknown) => {
                  commandError = error;
                  check();
                },
              );
          }
          check();
        }
      });
    };
    const ready = await readSnapshot();

    const before = host.getState();
    if (disposed || request.signal?.aborted || before.scope !== scope) throw abortError();
    let snapshot = ready;
    if (host.resolvePaths) {
      const ids = [
        ...new Set(
          ready.report.issues
            .map((issue) => issue.origin?.fileId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      let pathTimeout: ReturnType<typeof setTimeout> | undefined;
      let paths: ReadonlyMap<string, string>;
      try {
        paths = ids.length
          ? await Promise.race([
              host.resolvePaths(ids).catch(() => new Map<string, string>()),
              new Promise<ReadonlyMap<string, string>>((resolve) => {
                pathTimeout = setTimeout(
                  () => resolve(new Map()),
                  Math.max(0, deadline - Date.now()),
                );
              }),
            ])
          : new Map<string, string>();
      } finally {
        if (pathTimeout !== undefined) clearTimeout(pathTimeout);
      }
      if (disposed || request.signal?.aborted || host.getState().scope !== scope)
        throw abortError();
      if (host.getState().navigationVersion !== before.navigationVersion)
        throw cancelNavigation('The active file changed.');
      if (!host.getState().tabs.some((item) => item.fileId === request.fileId))
        throw cancelNavigation('The file was closed.');
      const current = host.readReport(request.fileId);
      if (!current && !continuation) throw abortError('The report is no longer available.');
      if (current && current.report.revision !== ready.report.revision) {
        snapshot = {
          ...current,
          report: {
            ...current.report,
            status: 'stale',
            details: { reason: 'report-changed-during-read' },
          },
        };
      } else if (paths.size) {
        snapshot = {
          ...ready,
          report: {
            ...ready.report,
            issues: ready.report.issues.map((issue) =>
              issue.origin?.fileId && paths.has(issue.origin.fileId)
                ? { ...issue, origin: { ...issue.origin, path: paths.get(issue.origin.fileId)! } }
                : issue,
            ),
          },
        };
      }
    }
    const tab = host.getState().tabs.find((item) => item.fileId === request.fileId);
    if (!tab && !continuation) throw cancelNavigation('The file was closed.');
    return pageFileProblems(fileOf(tab, request.fileId), snapshot, request, context());
  };

  return {
    read(value: unknown): Promise<FileProblemsPage> {
      const request = requestOf(value);
      const state = host.getState();
      const scope = state.scope;
      const epoch = cancellationEpoch;
      const initiallyOpen = state.tabs.some((tab) => tab.fileId === request.fileId);
      const result = queue.then(() => run(request, scope, initiallyOpen, epoch));
      queue = result.then(
        () => {},
        () => {},
      );
      if (request.signal) {
        const signal = request.signal;
        return new Promise((resolve, reject) => {
          const abort = () => reject(abortError());
          if (signal.aborted) return abort();
          signal.addEventListener('abort', abort, { once: true });
          result.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
        });
      }
      return result;
    },
    dispose() {
      disposed = true;
      for (const check of [...pending]) check();
    },
  };
}
