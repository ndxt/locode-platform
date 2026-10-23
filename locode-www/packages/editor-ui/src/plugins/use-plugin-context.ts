import { useEffect, useMemo, useRef } from 'react';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import type {
  PluginBackendService,
  PluginContext,
  PluginDialogService,
  PluginFileSystemService,
} from '@shenbi/editor-plugin-api';

type PluginPatchSelectedNodeService = NonNullable<
  NonNullable<PluginContext['document']>['patchSelectedNode']
>;
type PluginNotificationService = PluginContext['notifications'];

export interface UsePluginContextOptions {
  schema: PageSchema;
  selectedNode: SchemaNode | undefined;
  selectedNodeId: string | undefined;
  replaceSchema: (schema: PageSchema) => void;
  patchSelectedNode: PluginPatchSelectedNodeService;
  executeCommand: (commandId: string, payload?: unknown) => unknown | Promise<unknown>;
  notifications?: PluginNotificationService;
  dialogs?: PluginDialogService;
  filesystem?: PluginFileSystemService;
  backend?: PluginBackendService;
}

export function usePluginContext(options: UsePluginContextOptions): PluginContext {
  const activeSchemaRef = useRef(options.schema);
  const selectedNodeRef = useRef(options.selectedNode);
  const selectedNodeIdRef = useRef(options.selectedNodeId);
  const replaceSchemaRef = useRef(options.replaceSchema);
  const patchSelectedNodeRef = useRef(options.patchSelectedNode);
  const executeCommandRef = useRef(options.executeCommand);
  const notificationsRef = useRef(options.notifications);
  const dialogsRef = useRef(options.dialogs);
  const filesystemRef = useRef(options.filesystem);
  const backendRef = useRef(options.backend);
  const documentListenersRef = useRef(new Set<(schema: PageSchema) => void>());
  const selectionListenersRef = useRef(new Set<(nodeId: string | undefined) => void>());
  replaceSchemaRef.current = options.replaceSchema;
  patchSelectedNodeRef.current = options.patchSelectedNode;
  executeCommandRef.current = options.executeCommand;
  notificationsRef.current = options.notifications;
  dialogsRef.current = options.dialogs;
  filesystemRef.current = options.filesystem;
  backendRef.current = options.backend;
  const backendScopeRef = useRef({
    applicationId: options.backend?.applicationId,
    topUnit: options.backend?.topUnit,
    userCode: options.backend?.userCode,
    active: true,
  });
  if (
    backendScopeRef.current.applicationId !== options.backend?.applicationId ||
    backendScopeRef.current.topUnit !== options.backend?.topUnit ||
    backendScopeRef.current.userCode !== options.backend?.userCode
  )
    backendScopeRef.current = {
      applicationId: options.backend?.applicationId,
      topUnit: options.backend?.topUnit,
      userCode: options.backend?.userCode,
      active: true,
    };
  const backendScope = backendScopeRef.current;
  useEffect(() => {
    backendScope.active = true;
    return () => {
      backendScope.active = false;
    };
  }, [backendScope]);

  useEffect(() => {
    activeSchemaRef.current = options.schema;
    for (const listener of documentListenersRef.current) {
      listener(options.schema);
    }
  }, [options.schema]);

  useEffect(() => {
    selectedNodeRef.current = options.selectedNode;
    selectedNodeIdRef.current = options.selectedNodeId;
    for (const listener of selectionListenersRef.current) {
      listener(options.selectedNodeId);
    }
  }, [options.selectedNode, options.selectedNodeId]);

  const hasNotifications = Boolean(options.notifications);
  const hasDialogs = Boolean(options.dialogs);
  const hasFilesystem = Boolean(options.filesystem);
  const hasFilesystemListTree = Boolean(options.filesystem?.listTree);
  const hasFilesystemSubscribe = Boolean(options.filesystem?.subscribe);
  const hasFilesystemReloadFile = Boolean(options.filesystem?.reloadFile);
  const hasFilesystemExecuteFile = Boolean(options.filesystem?.executeFile);
  const hasFilesystemStartDebugSession = Boolean(options.filesystem?.startDebugSession);
  const hasFilesystemSendDebugCommand = Boolean(options.filesystem?.sendDebugCommand);
  const hasFilesystemStopDebugSession = Boolean(options.filesystem?.stopDebugSession);
  const hasFilesystemQueryFileOptions = Boolean(options.filesystem?.queryFileOptions);
  const hasBackend = Boolean(options.backend);
  const hasBackendCaptureProjectGeneration = Boolean(options.backend?.captureProjectGeneration);
  const backendApplicationId = options.backend?.applicationId;
  const backendTopUnit = options.backend?.topUnit;
  const backendUserCode = options.backend?.userCode;

  return useMemo<PluginContext>(() => {
    const context: PluginContext = {
      document: {
        getSchema: () => activeSchemaRef.current,
        replaceSchema: (schema) => replaceSchemaRef.current(schema),
        patchSelectedNode: {
          props: (patch) => patchSelectedNodeRef.current.props?.(patch),
          children: (children) => patchSelectedNodeRef.current.children?.(children),
          columns: (columns) => patchSelectedNodeRef.current.columns?.(columns),
          style: (patch) => patchSelectedNodeRef.current.style?.(patch),
          events: (patch) => patchSelectedNodeRef.current.events?.(patch),
          eventMeta: (patch) => patchSelectedNodeRef.current.eventMeta?.(patch),
          logic: (patch) => patchSelectedNodeRef.current.logic?.(patch),
        },
        subscribe: (listener) => {
          documentListenersRef.current.add(listener);
          listener(activeSchemaRef.current);
          return () => {
            documentListenersRef.current.delete(listener);
          };
        },
      },
      selection: {
        getSelectedNode: () => selectedNodeRef.current,
        getSelectedNodeId: () => selectedNodeIdRef.current,
        subscribe: (listener) => {
          selectionListenersRef.current.add(listener);
          listener(selectedNodeIdRef.current);
          return () => {
            selectionListenersRef.current.delete(listener);
          };
        },
      },
      commands: {
        execute: (...args) => {
          const [commandId, payload] = args;
          return args.length > 1
            ? executeCommandRef.current(commandId, payload)
            : executeCommandRef.current(commandId);
        },
      },
    };

    if (hasNotifications) {
      context.notifications = {
        info: (message) => notificationsRef.current?.info?.(message),
        success: (message) => notificationsRef.current?.success?.(message),
        warning: (message) => notificationsRef.current?.warning?.(message),
        error: (message) => notificationsRef.current?.error?.(message),
      };
    }

    if (hasDialogs) {
      context.dialogs = {
        confirm: async (message) => (await dialogsRef.current?.confirm?.(message)) ?? false,
        prompt: async (message, defaultValue) =>
          (await dialogsRef.current?.prompt?.(message, defaultValue)) ?? null,
      };
    }

    if (hasFilesystem) {
      context.filesystem = {
        ...(hasFilesystemSubscribe
          ? { subscribe: (listener: () => void) => filesystemRef.current!.subscribe!(listener) }
          : {}),
        ...(hasFilesystemListTree
          ? {
              listTree: () => filesystemRef.current?.listTree?.() ?? Promise.resolve([]),
            }
          : {}),
        createFile: (name, fileType, content, parentId, createOptions) =>
          filesystemRef.current!.createFile(name, fileType, content, parentId, createOptions),
        readFile: (fileId) => filesystemRef.current!.readFile(fileId),
        ...(hasFilesystemReloadFile
          ? { reloadFile: (fileId: string) => filesystemRef.current!.reloadFile!(fileId) }
          : {}),
        writeFile: (fileId, content) => filesystemRef.current!.writeFile(fileId, content),
        deleteFile: (fileId, deleteOptions) =>
          filesystemRef.current!.deleteFile(fileId, deleteOptions),
        ...(hasFilesystemExecuteFile
          ? {
              executeFile: (fileId, request, executionOptions) =>
                filesystemRef.current!.executeFile!(fileId, request, executionOptions),
            }
          : {}),
        ...(hasFilesystemStartDebugSession
          ? {
              startDebugSession: (fileId, request, executionOptions) =>
                filesystemRef.current!.startDebugSession!(fileId, request, executionOptions),
            }
          : {}),
        ...(hasFilesystemSendDebugCommand
          ? {
              sendDebugCommand: (sessionId, command) =>
                filesystemRef.current!.sendDebugCommand!(sessionId, command),
            }
          : {}),
        ...(hasFilesystemStopDebugSession
          ? {
              stopDebugSession: (sessionId) => filesystemRef.current!.stopDebugSession!(sessionId),
            }
          : {}),
        ...(hasFilesystemQueryFileOptions
          ? {
              queryFileOptions: (type) => filesystemRef.current?.queryFileOptions?.(type) ?? [],
            }
          : {}),
      };
    }

    if (hasBackend) {
      const origin = backendScopeRef.current;
      const assertBackendScope = () => {
        const current = backendRef.current;
        if (!current || !origin.active || backendScopeRef.current !== origin)
          throw new DOMException('Workspace context changed', 'AbortError');
      };
      context.backend = {
        ...(backendRef.current?.applicationId
          ? { applicationId: backendRef.current.applicationId }
          : {}),
        ...(backendRef.current?.topUnit ? { topUnit: backendRef.current.topUnit } : {}),
        ...(backendRef.current?.userCode ? { userCode: backendRef.current.userCode } : {}),
        ...(hasBackendCaptureProjectGeneration
          ? {
              captureProjectGeneration: () => {
                assertBackendScope();
                return backendRef.current!.captureProjectGeneration!();
              },
            }
          : {}),
        request: (path, requestOptions) => {
          assertBackendScope();
          return backendRef.current!.request(path, requestOptions);
        },
      };
    }

    return context;
  }, [
    backendApplicationId,
    backendTopUnit,
    backendUserCode,
    hasBackend,
    hasBackendCaptureProjectGeneration,
    hasDialogs,
    hasFilesystem,
    hasFilesystemListTree,
    hasFilesystemSubscribe,
    hasFilesystemReloadFile,
    hasFilesystemExecuteFile,
    hasFilesystemStartDebugSession,
    hasFilesystemSendDebugCommand,
    hasFilesystemStopDebugSession,
    hasFilesystemQueryFileOptions,
    hasNotifications,
  ]);
}
