import { projectWriteHeaders } from '@shenbi/editor-plugin-api';
import type { DocType, WorkspaceSyncedDocType } from '@shenbi/editor-core';
import type { FileVersionCommandHost, FileVersionKind } from './file-version-bindings';
import { saveAndSyncResourceDraft } from './resource-publication';
import {
  isProjectVersionTrackingScope,
  projectVersionTrackingKey,
} from './project-version-receipt';
import { shellError, shellText } from './i18n';

type Row = Record<string, unknown>;
type PendingCommit = {
  trackingKey: string;
  kind: FileVersionKind;
  sourceId: string;
  idempotencyKey: string;
  expectedGeneration: string;
  note?: string;
  failureOperationId?: string;
};

function isValidNote(value: unknown): value is string | undefined {
  return (
    value === undefined ||
    (typeof value === 'string' && value.length <= 2000 && !value.includes('\0'))
  );
}

/** Keep the original operation across console remounts and browser reloads, including lost responses. */
export function createFileVersionCommitBinding(
  host: FileVersionCommandHost,
  kindForDocType: (type: DocType) => FileVersionKind,
) {
  const git = `/app/git/${encodeURIComponent(host.applicationId)}`;
  const version = `/app/version/${encodeURIComponent(host.applicationId)}`;
  const scope =
    host.commitScope && isProjectVersionTrackingScope(host.commitScope, host.applicationId)
      ? host.commitScope
      : undefined;
  const currentScope = () => {
    if (!scope?.isCurrent())
      throw shellError(() => shellText('messages.versionTrackingScopeRequired'));
    return scope;
  };
  let running = false;
  const invalid = () => shellError(() => shellText('messages.invalidFileVersionCommitResponse'));
  const pending = (fileId: string): PendingCommit | undefined => {
    if (!host.publication || !scope?.isCurrent()) return undefined;
    const trackingKey = projectVersionTrackingKey(scope, fileId);
    const text = localStorage.getItem(trackingKey);
    if (!text) return undefined;
    const value = JSON.parse(text) as PendingCommit;
    if (
      !value ||
      value.trackingKey !== trackingKey ||
      !['page', 'api', 'flow', 'document'].includes(value.kind) ||
      typeof value.sourceId !== 'string' ||
      !value.sourceId ||
      typeof value.idempotencyKey !== 'string' ||
      !value.idempotencyKey ||
      typeof value.expectedGeneration !== 'string' ||
      !/^\d+$/.test(value.expectedGeneration) ||
      !isValidNote(value.note) ||
      (value.failureOperationId !== undefined && typeof value.failureOperationId !== 'string')
    )
      throw invalid();
    return value;
  };
  const receipt = (value: unknown): Row => {
    const row = value as Row;
    if (
      !row ||
      typeof row !== 'object' ||
      Array.isArray(row) ||
      row.operationType !== 'SNAPSHOT' ||
      typeof row.operationId !== 'string' ||
      !row.operationId ||
      !['SUCCEEDED', 'FAILED', 'NEEDS_REVIEW', 'RUNNING'].includes(String(row.state)) ||
      (row.commitId != null && !/^[0-9a-f]{40}$/.test(String(row.commitId)))
    )
      throw invalid();
    return row;
  };
  const isUncommittedFailure = (row: Row) => {
    const checkpoint = row.checkpoint as Row | undefined;
    const result = row.result as Row | undefined;
    return (
      row.state === 'FAILED' &&
      ['PREPARED', 'ARTIFACT_READY'].includes(String(row.phase)) &&
      !row.commitId &&
      !row.localCommitId &&
      !checkpoint?.commitId &&
      !checkpoint?.localCommitId &&
      !result?.commitId &&
      !result?.localCommitId
    );
  };
  const requestCommand = (value: PendingCommit) => ({
    kind: value.kind,
    sourceId: value.sourceId,
    idempotencyKey: value.idempotencyKey,
    expectedGeneration: value.expectedGeneration,
    ...(value.note === undefined ? {} : { note: value.note }),
  });
  const complete = (fileId: string, original: PendingCommit, value: unknown) => {
    const row = receipt(value);
    currentScope();
    const trackingKey = original.trackingKey;
    if (pending(fileId)?.idempotencyKey === original.idempotencyKey) {
      if (row.state === 'SUCCEEDED') localStorage.removeItem(trackingKey);
      else
        localStorage.setItem(
          trackingKey,
          JSON.stringify({
            trackingKey,
            ...requestCommand(original),
            ...(isUncommittedFailure(row) ? { failureOperationId: row.operationId } : {}),
          }),
        );
    }
    return { ...row, fileId };
  };
  return {
    hasPending: (fileId: string) => Boolean(pending(fileId)),
    canDismissFailure: (fileId: string) => Boolean(pending(fileId)?.failureOperationId),
    dismiss: async (fileId: unknown, confirmed: unknown) => {
      const active = host.getActiveFile();
      if (typeof fileId !== 'string' || active?.fileId !== fileId || confirmed !== true)
        throw invalid();
      if (running) throw shellError(() => shellText('messages.fileVersionCommitInProgress'));
      const original = pending(fileId);
      if (!original?.failureOperationId)
        throw shellError(() => shellText('messages.fileVersionCommitCannotDismiss'));
      running = true;
      try {
        const observed = receipt(
          await host.client.request(`${version}/operations`, {
            query: { idempotencyKey: original.idempotencyKey },
            cache: 'no-store',
          }),
        );
        const current = host.getActiveFile();
        if (current?.fileId !== fileId || current.activation !== active.activation)
          throw shellError(() => shellText('messages.theCurrentFileChangedSelectTheVersionAgain'));
        if (observed.operationId !== original.failureOperationId || !isUncommittedFailure(observed))
          throw shellError(() => shellText('messages.fileVersionCommitCannotDismiss'));
        currentScope();
        if (pending(fileId)?.idempotencyKey === original.idempotencyKey)
          localStorage.removeItem(original.trackingKey);
        return { dismissed: true, fileId };
      } finally {
        running = false;
      }
    },
    execute: async (fileId: unknown, note?: unknown) => {
      const publication = host.publication;
      if (!publication)
        throw shellError(() => shellText('messages.fileVersionCommitHostUnavailable'));
      const initial = host.getActiveDocument();
      if (typeof fileId !== 'string' || !initial || initial.fileId !== fileId)
        throw shellError(() => shellText('messages.theCurrentFileChangedSelectTheVersionAgain'));
      if (initial.readOnlyReason) throw new Error(initial.readOnlyReason);
      if (!isValidNote(note))
        throw shellError(() => shellText('messages.invalidFileVersionCommitNote'));
      if (running) throw shellError(() => shellText('messages.fileVersionCommitInProgress'));
      const kind = kindForDocType(initial.docType);
      const trackingKey = projectVersionTrackingKey(currentScope(), fileId);
      running = true;
      try {
        const existing = pending(fileId);
        if (existing) {
          if (existing.kind !== kind) throw invalid();
          const observed = await host.client.request(`${version}/operations`, {
            query: { idempotencyKey: existing.idempotencyKey },
            cache: 'no-store',
          });
          currentScope();
          if (observed != null) {
            const operation = receipt(observed);
            if (operation.canRetry === true)
              return complete(
                fileId,
                existing,
                await host.client.request(
                  `${version}/operations/${encodeURIComponent(String(operation.operationId))}/retries`,
                  { method: 'POST' },
                ),
              );
            return complete(fileId, existing, operation);
          }
          // Reuse the original key when the server confirms that no operation was registered.
          return complete(
            fileId,
            existing,
            await host.client.request(`${git}/object-commits`, {
              method: 'POST',
              headers: projectWriteHeaders(existing.expectedGeneration),
              body: requestCommand(existing),
            }),
          );
        }
        const expectedGeneration = publication.vfs.captureProjectGeneration?.(
          publication.projectId,
        );
        const headers = projectWriteHeaders(expectedGeneration);
        const expectedDocument = JSON.stringify(initial.document);
        const assertUnchanged = () => {
          currentScope();
          const current = host.getActiveDocument();
          if (!current || current.fileId !== fileId || current.activation !== initial.activation)
            throw shellError(() =>
              shellText('messages.theCurrentFileChangedSelectTheVersionAgain'),
            );
          if (current.readOnlyReason) throw new Error(current.readOnlyReason);
          if (JSON.stringify(current.document) !== expectedDocument)
            throw shellError(() => shellText('messages.fileVersionCommitContentChanged'));
          if (
            publication.vfs.captureProjectGeneration?.(publication.projectId) !== expectedGeneration
          )
            throw shellError(() => shellText('messages.theCurrentProjectHasChanged'));
        };
        const { resourceId: sourceId, syncedState } = await saveAndSyncResourceDraft(publication, {
          fileId,
          resourceId: fileId,
          name: initial.fileName,
          docType: initial.docType as WorkspaceSyncedDocType,
          relatedFileIds: [fileId],
        });
        assertUnchanged();
        if (!syncedState?.remoteContentRevision || !publication.vfs.readRemoteFile)
          throw shellError(() =>
            shellText('messages.theWorkspaceCannotVerifyTheServerDraftSynchronizationStatus'),
          );
        await publication.vfs.readRemoteFile(publication.projectId, fileId, {
          expectedContentRevision: syncedState.remoteContentRevision,
        });
        assertUnchanged();
        const command: PendingCommit = {
          trackingKey,
          kind,
          sourceId,
          idempotencyKey: crypto.randomUUID(),
          expectedGeneration: expectedGeneration!,
          ...(note === undefined ? {} : { note }),
        };
        if (pending(fileId))
          throw shellError(() => shellText('messages.fileVersionCommitInProgress'));
        localStorage.setItem(trackingKey, JSON.stringify(command));
        try {
          return complete(
            fileId,
            command,
            await host.client.request(`${git}/object-commits`, {
              method: 'POST',
              headers,
              body: requestCommand(command),
            }),
          );
        } catch (error) {
          // Preserve unknown outcomes; an authoritative absent receipt permits a fresh attempt.
          currentScope();
          const observed = await host.client
            .request(`${version}/operations`, {
              query: { idempotencyKey: command.idempotencyKey },
              cache: 'no-store',
            })
            .catch(() => undefined);
          currentScope();
          if (observed === null && pending(fileId)?.idempotencyKey === command.idempotencyKey)
            localStorage.removeItem(trackingKey);
          if (observed != null) return complete(fileId, command, observed);
          throw error;
        }
      } finally {
        running = false;
      }
    },
  };
}
