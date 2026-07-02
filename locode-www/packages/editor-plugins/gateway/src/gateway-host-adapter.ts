import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import type {
  PluginDebugCommandRequest,
  PluginDebugSessionStartOptions,
  PluginDebugSessionState,
} from '@shenbi/editor-plugin-api';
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
  startDebugSession?:
    | ((
        request: Record<string, unknown>,
        options?: PluginDebugSessionStartOptions,
      ) => Promise<PluginDebugSessionState>)
    | undefined;
  sendDebugCommand?:
    | ((sessionId: string, command: PluginDebugCommandRequest) => Promise<PluginDebugSessionState>)
    | undefined;
  stopDebugSession?: ((sessionId: string) => Promise<PluginDebugSessionState>) | undefined;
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
      const document = await filesystem.readFile(fileId);
      return typeof document === 'string' ? undefined : document;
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
    ...(filesystem.startDebugSession
      ? {
          startDebugSession: async (
            request: Record<string, unknown>,
            options?: PluginDebugSessionStartOptions,
          ) => {
            return await filesystem.startDebugSession!(fileId, request, options);
          },
        }
      : {}),
    ...(filesystem.sendDebugCommand
      ? {
          sendDebugCommand: async (sessionId: string, command: PluginDebugCommandRequest) => {
            return await filesystem.sendDebugCommand!(sessionId, command);
          },
        }
      : {}),
    ...(filesystem.stopDebugSession
      ? {
          stopDebugSession: async (sessionId: string) => {
            return await filesystem.stopDebugSession!(sessionId);
          },
        }
      : {}),
    notifyError: (message: string) => {
      notifications?.error?.(message);
    },
  };
}
