import { FLOW_RELEASE_COMMANDS as IDS } from '@shenbi/editor-plugin-app-settings';
import { projectWriteHeaders } from '@shenbi/editor-plugin-api';
import type { FlowUserOption } from '@shenbi/editor-plugin-workflow';
import { getLocodeErrorDetails } from './client';
import {
  fileVersionToDocument,
  projectFileVersionDefinition,
  type FileVersionCommandHost,
} from './file-version-bindings';
import { shellError, shellText } from './i18n';
import {
  saveAndSyncResourceDraft,
  type ResourceDraftPublicationHost,
} from './resource-publication';

type Row = Record<string, unknown>;
export interface FlowReleaseCommandHost extends Pick<
  FileVersionCommandHost,
  'client' | 'applicationId' | 'getActiveFile' | 'getActiveDocument' | 'resolveFileIdentity'
> {
  publication: ResourceDraftPublicationHost;
  listUsers(): Promise<FlowUserOption[]>;
}

function record(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
  return value as Row;
}

/** Published workflow versions are runtime definitions, separate from project Git history. */
export function createFlowReleaseCommandBindings(
  host: FlowReleaseCommandHost,
): Record<string, (payload?: unknown) => Promise<unknown>> {
  let publishing = false;
  const active = (fileId: unknown) => {
    const file = host.getActiveFile();
    if (!file || file.fileId !== fileId || file.fileType !== 'flow')
      throw shellError(() => shellText('messages.theCurrentFileChangedSelectTheVersionAgain'));
    return file;
  };
  const capture = (fileId: unknown) => {
    const initial = active(fileId);
    const assertCurrent = () => {
      const current = active(fileId);
      if (current.activation !== initial.activation)
        throw shellError(() => shellText('messages.theCurrentFileChangedSelectTheVersionAgain'));
      return current;
    };
    return { initial, assertCurrent };
  };
  const identity = async (fileId: unknown) => {
    const captured = capture(fileId);
    const { nativeId } = await host.resolveFileIdentity(captured.initial.fileId);
    captured.assertCurrent();
    return { ...captured, flowCode: nativeId };
  };
  const assertIdentity = (row: Row, flowCode: string) => {
    if (row.flowCode !== flowCode || row.applicationId !== host.applicationId)
      throw shellError(() => shellText('messages.theNativeFileIdentityDoesNotBelongToThisProject'));
  };
  const status = async (flowCode: string) => {
    const row = record(
      await host.client.request(`/flow/define/publication-status/${encodeURIComponent(flowCode)}`, {
        cache: 'no-store',
      }),
    );
    assertIdentity(row, flowCode);
    if (typeof row.draftDigest !== 'string' || !row.draftDigest)
      throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
    return row;
  };
  return {
    [IDS.history]: async (payload) => {
      const { initial, assertCurrent, flowCode } = await identity(record(payload).fileId);
      if (!flowCode) return { fileId: initial.fileId, flowCode: null, versions: [] };
      const result = record(
        await host.client.request(`/flow/define/versions/${encodeURIComponent(flowCode)}`, {
          query: { pageSize: -1 },
          cache: 'no-store',
        }),
      );
      assertCurrent();
      if (!Array.isArray(result.objList))
        throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
      const versions = result.objList.map((value) => {
        const row = record(value);
        assertIdentity(row, flowCode);
        if (!Number.isInteger(row.flowVersion) || Number(row.flowVersion) < 0)
          throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
        if (row.lastUpdator != null && typeof row.lastUpdator !== 'string')
          throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
        // Avoid retaining every full historical graph in the list UI.
        return {
          flowVersion: Number(row.flowVersion),
          flowState: row.flowState,
          flowName: row.flowName,
          flowPublishTime: row.flowPublishTime,
          lastUpdateTime: row.lastUpdateTime,
          lastUpdator: row.lastUpdator,
        };
      });
      const published = versions
        .filter((row) => row.flowVersion > 0)
        .sort((a, b) => b.flowVersion - a.flowVersion);
      const labels = new Map<string, string>();
      if (published.some((row) => typeof row.lastUpdator === 'string' && row.lastUpdator.trim())) {
        // An unavailable directory must not hide history or substitute the current user.
        const users = await host.listUsers().catch(() => []);
        assertCurrent();
        for (const user of Array.isArray(users) ? users : []) {
          if (
            typeof user?.userCode === 'string' &&
            typeof user.label === 'string' &&
            user.label.trim()
          )
            labels.set(user.userCode, user.label);
        }
      }
      return {
        fileId: initial.fileId,
        flowCode,
        versions: published.map((row) => {
          const label =
            typeof row.lastUpdator === 'string' ? labels.get(row.lastUpdator.trim()) : undefined;
          return { ...row, ...(label ? { lastUpdatorLabel: label } : {}) };
        }),
      };
    },
    [IDS.definition]: async (payload) => {
      const input = record(payload);
      if (!Number.isInteger(input.flowVersion) || Number(input.flowVersion) <= 0)
        throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
      const { initial, assertCurrent, flowCode } = await identity(input.fileId);
      if (!flowCode) throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
      const row = record(
        await host.client.request(
          `/flow/define/detail/${encodeURIComponent(flowCode)}/${input.flowVersion}`,
          { cache: 'no-store' },
        ),
      );
      assertCurrent();
      assertIdentity(row, flowCode);
      if (row.flowVersion !== input.flowVersion)
        throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
      const native = projectFileVersionDefinition('flow', row);
      return {
        fileId: initial.fileId,
        flowCode,
        flowVersion: row.flowVersion,
        content: JSON.stringify(native, null, 2),
        document: fileVersionToDocument('flow', native),
      };
    },
    [IDS.publish]: async (payload) => {
      if (publishing) throw shellError(() => shellText('messages.flowPublicationInProgress'));
      const { initial, assertCurrent } = capture(record(payload).fileId);
      const expectedGeneration = host.publication.vfs.captureProjectGeneration?.(
        host.publication.projectId,
      );
      const headers = projectWriteHeaders(expectedGeneration);
      const document = host.getActiveDocument();
      if (!document || document.fileId !== initial.fileId)
        throw shellError(() => shellText('messages.theCurrentFileChangedSelectTheVersionAgain'));
      if (document.readOnlyReason) throw new Error(document.readOnlyReason);
      const expectedDocument = JSON.stringify(document.document);
      const assertUnchanged = () => {
        assertCurrent();
        const current = host.getActiveDocument();
        if (current?.readOnlyReason) throw new Error(current.readOnlyReason);
        if (!current || JSON.stringify(current.document) !== expectedDocument)
          throw shellError(() =>
            shellText(
              'messages.changesMadeAfterPublicationStartedWereKeptCheckThemAndPublishAgain',
            ),
          );
        if (
          host.publication.vfs.captureProjectGeneration?.(host.publication.projectId) !==
          expectedGeneration
        )
          throw shellError(() => shellText('messages.theCurrentProjectHasChanged'));
      };
      publishing = true;
      try {
        const { resourceId: flowCode, syncedState } = await saveAndSyncResourceDraft(
          host.publication,
          {
            fileId: initial.fileId,
            resourceId: initial.fileId,
            name: initial.fileName,
            fileType: 'flow',
            relatedFileIds: [initial.fileId],
          },
        );
        assertUnchanged();
        const before = await status(flowCode);
        assertUnchanged();
        // Workspace content revisions are distinct from workflow publication digests.
        // Check the acknowledged server revision after reading the publication digest.
        if (!syncedState?.remoteContentRevision || !host.publication.vfs.readRemoteFile)
          throw shellError(() =>
            shellText('messages.theWorkspaceCannotVerifyTheServerDraftSynchronizationStatus'),
          );
        await host.publication.vfs.readRemoteFile(host.publication.projectId, initial.fileId, {
          expectedContentRevision: syncedState.remoteContentRevision,
        });
        assertUnchanged();
        let result: Row;
        try {
          result = record(
            await host.client.request(`/flow/define/publish/${encodeURIComponent(flowCode)}`, {
              method: 'POST',
              headers,
              body: { expectedDraftDigest: before.draftDigest },
            }),
          );
        } catch (error) {
          if (String(getLocodeErrorDetails(error)?.code ?? '').startsWith('PROJECT_')) throw error;
          // Reconcile a lost response without replaying a request that creates a version.
          const observed = await status(flowCode).catch(() => undefined);
          if (
            !observed?.hasPublishedVersion ||
            observed.publishedDigest !== before.draftDigest ||
            !Number.isInteger(observed.flowVersion) ||
            Number(observed.flowVersion) <= 0
          )
            throw error;
          result = observed;
        }
        if (
          result.flowCode !== flowCode ||
          !Number.isInteger(result.flowVersion) ||
          Number(result.flowVersion) <= 0
        )
          throw shellError(() => shellText('messages.invalidFlowReleaseResponse'));
        return {
          fileId: initial.fileId,
          flowCode,
          flowVersion: result.flowVersion,
          unchanged:
            before.hasPublishedVersion === true && before.flowVersion === result.flowVersion,
        };
      } finally {
        publishing = false;
      }
    },
  };
}
