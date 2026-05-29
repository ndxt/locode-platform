import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { getPluginFeedbackAccess, getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import type { GatewayDocumentSchema } from './types';

export interface GatewayHostAdapter {
  fileId: string;
  fileName: string;
  loadDocument: () => Promise<Record<string, unknown> | undefined>;
  saveDocument: (document: GatewayDocumentSchema) => Promise<void>;
  executeDocument?:
    | ((
        request: Record<string, unknown>,
        options?: {
          mode?: 'debug' | 'run';
          method?: string;
          query?: Record<string, unknown>;
          params?: Record<string, unknown>;
          headers?: Record<string, unknown>;
          cookies?: Record<string, unknown>;
          bodyMode?: 'json' | 'formData';
          formData?: Record<string, unknown>;
          runTargetNodeId?: string;
        },
      ) => Promise<{
        status: number;
        data: unknown;
        logs: unknown[];
        duration: number;
        error?: unknown;
      }>)
    | undefined;
  notifyError: (message: string) => void;
}

function stripGatewayFileExtension(fileName: string): string {
  return fileName.replace(/\.api(\.json)?$/i, '').trim() || fileName;
}

export function createGatewayHostAdapter(
  context: CanvasRendererRenderContext,
): GatewayHostAdapter | undefined {
  const pluginContext = context.environment.pluginContext;
  const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;
  const fileId = context.file.id;
  if (!filesystem || !fileId) {
    return undefined;
  }

  const notifications = pluginContext
    ? getPluginFeedbackAccess(pluginContext).notifications
    : undefined;
  const fileName = context.file.name
    ? stripGatewayFileExtension(context.file.name)
    : 'API Workflow';

  return {
    fileId,
    fileName,
    loadDocument: async () => {
      return await filesystem.readFile(fileId);
    },
    saveDocument: async (document) => {
      await filesystem.writeFile(fileId, document as unknown as Record<string, unknown>);
    },
    ...(filesystem.executeFile
      ? {
          executeDocument: async (
            request: Record<string, unknown>,
            options?: {
              mode?: 'debug' | 'run';
              method?: string;
              query?: Record<string, unknown>;
              params?: Record<string, unknown>;
              headers?: Record<string, unknown>;
              cookies?: Record<string, unknown>;
              bodyMode?: 'json' | 'formData';
              formData?: Record<string, unknown>;
              runTargetNodeId?: string;
            },
          ) => {
            return await filesystem.executeFile!(fileId, request, options);
          },
        }
      : {}),
    notifyError: (message: string) => {
      notifications?.error?.(message);
    },
  };
}
