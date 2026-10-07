import type { PluginContext, PluginFileOption } from '@shenbi/editor-plugin-api';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import { applicationsText } from '../i18n';

export interface RuntimeFeedbackResource {
  id: string;
  name: string;
}

export interface RuntimeFeedbackScope {
  applicationId: string;
  topUnit: string;
  userCode: string;
}

export function createRuntimeFeedbackContext(
  scope: RuntimeFeedbackScope,
  options: {
    resources?: RuntimeFeedbackResource[];
    client?: Pick<LocodeApiClient, 'request'>;
    storage?: Storage;
    notifications?: PluginContext['notifications'];
    dialogs?: PluginContext['dialogs'];
  } = {},
): PluginContext {
  const client = options.client ?? new LocodeApiClient();
  const storage = () => options.storage ?? window.localStorage;
  let reportedStorageError = false;
  const reportStorageError = () => {
    if (reportedStorageError) return;
    reportedStorageError = true;
    options.notifications?.warning?.(applicationsText('feedbackDraftStorageFailed'));
  };
  const workspaceId = JSON.stringify([scope.topUnit, scope.applicationId, scope.userCode]);
  const storageKey = (namespace: string, key: string) =>
    `locode:runtime-feedback:${JSON.stringify([workspaceId, namespace, key])}`;
  const resources: PluginFileOption[] = (options.resources ?? []).map((resource) => ({
    rawValue: resource.id,
    runtimeId: resource.id,
    remoteId: resource.id,
    label: resource.name,
    fileName: resource.name,
    fileType: 'page',
    category: 'page',
    status: 'available',
  }));
  const unavailableFileOperation = async (): Promise<never> => {
    throw new Error(applicationsText('runtimeEditingUnavailable'));
  };

  return {
    backend: {
      ...scope,
      request: (path, requestOptions) => client.request(path, requestOptions),
    },
    workspace: { getWorkspaceId: () => workspaceId },
    persistence: {
      async getJSON<T>(namespace: string, key: string) {
        try {
          const value = storage().getItem(storageKey(namespace, key));
          if (value === null) return undefined;
          return JSON.parse(value) as T;
        } catch {
          reportStorageError();
          return undefined;
        }
      },
      async setJSON(namespace, key, value) {
        try {
          storage().setItem(storageKey(namespace, key), JSON.stringify(value));
        } catch {
          reportStorageError();
        }
      },
      async remove(namespace, key) {
        try {
          storage().removeItem(storageKey(namespace, key));
        } catch {
          reportStorageError();
        }
      },
    },
    filesystem: {
      createFile: unavailableFileOperation,
      readFile: unavailableFileOperation,
      writeFile: unavailableFileOperation,
      deleteFile: unavailableFileOperation,
      queryFileOptions: (type) => (type === 'page' ? resources : []),
    },
    ...(options.notifications ? { notifications: options.notifications } : {}),
    ...(options.dialogs ? { dialogs: options.dialogs } : {}),
  };
}
