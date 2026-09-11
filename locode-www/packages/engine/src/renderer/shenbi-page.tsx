import { createElement, useMemo, useRef, useCallback, type ReactElement } from 'react';
import type { PageSchema } from '@shenbi/schema';
import type {
  ComponentResolver,
  GatewayDownloader,
  GatewayExecutor,
  NestedModuleInvoker,
  PageRuntime,
  CompiledNode,
  ShenbiRenderMode,
  RuntimeConfirmAdapter,
  RuntimeMessageAdapter,
  RuntimeNotificationAdapter,
  RuntimeRouterAdapter,
} from '../types/contracts';
import { compileSchema } from '../compiler/schema';
import { ShenbiContext, NodeRenderer, PageErrorBoundary } from './node-renderer';

export interface ShenbiPageProps {
  /** Actual VFS file ID when it differs from schema.id. */
  fileId?: string | undefined;
  schema: PageSchema;
  resolver: ComponentResolver;
  runtime: PageRuntime;
  compiledBody: CompiledNode | CompiledNode[];
  compiledDialogs?: CompiledNode[];
  onRootReady?: (element: HTMLDivElement | null) => void;
  activeSubviewTreeId?: string;
  forcedOpenDialogId?: string;
  fileLoader?: ((fileId: string) => Promise<PageSchema>) | undefined;
  gatewayLoader?: ((fileId: string) => Promise<Record<string, unknown>>) | undefined;
  gatewayExecutor?: GatewayExecutor | undefined;
  gatewayDownloader?: GatewayDownloader | undefined;
  message?: RuntimeMessageAdapter;
  notification?: RuntimeNotificationAdapter;
  confirm?: RuntimeConfirmAdapter | undefined;
  router?: RuntimeRouterAdapter | undefined;
  /** 渲染模式：'design'（编辑画布，无副作用）或 'runtime'（完整运行），默认 'runtime' */
  mode?: ShenbiRenderMode;
  /** 与 usePageRuntime 共用同一 Map，供嵌套 Model 登记与 callModuleMethod */
  nestedModuleRegistry?: Map<string, NestedModuleInvoker> | undefined;
}

export function ShenbiPage({
  schema,
  fileId,
  resolver,
  runtime,
  compiledBody,
  compiledDialogs,
  onRootReady,
  activeSubviewTreeId,
  forcedOpenDialogId,
  fileLoader,
  gatewayLoader,
  gatewayExecutor,
  gatewayDownloader,
  message,
  notification,
  confirm,
  router,
  mode = 'runtime',
  nestedModuleRegistry,
}: ShenbiPageProps): ReactElement | null {
  const containerRef = useRef<HTMLDivElement>(null);
  const handleContainerRef = useCallback(
    (element: HTMLDivElement | null) => {
      containerRef.current = element;
      onRootReady?.(element);
    },
    [onRootReady],
  );

  const getPopupContainer = useCallback((): HTMLElement => {
    return containerRef.current ?? document.body;
  }, []);

  const contextValue = useMemo(
    () => ({
      runtime,
      resolver,
      mode,
      modelFileChain: fileId || schema.id ? [fileId || schema.id!] : [],
      getPopupContainer,
      ...(fileLoader ? { fileLoader } : {}),
      ...(gatewayLoader ? { gatewayLoader } : {}),
      ...(gatewayExecutor ? { gatewayExecutor } : {}),
      ...(gatewayDownloader ? { gatewayDownloader } : {}),
      ...(message ? { message } : {}),
      ...(notification ? { notification } : {}),
      ...(confirm ? { confirm } : {}),
      ...(router ? { router } : {}),
      ...(nestedModuleRegistry ? { nestedModuleRegistry } : {}),
    }),
    [
      runtime,
      resolver,
      mode,
      fileId,
      schema.id,
      getPopupContainer,
      fileLoader,
      gatewayLoader,
      gatewayExecutor,
      gatewayDownloader,
      message,
      notification,
      confirm,
      router,
      nestedModuleRegistry,
    ],
  );

  const resolvedDialogs = useMemo<CompiledNode[] | undefined>(() => {
    if (compiledDialogs && compiledDialogs.length > 0) {
      return compiledDialogs;
    }
    if (!schema.dialogs || schema.dialogs.length === 0) {
      return undefined;
    }
    return compileSchema(schema.dialogs, resolver) as CompiledNode[];
  }, [compiledDialogs, resolver, schema.dialogs]);

  // 如果处于 drill-in 模式，只需渲染该 node
  if (activeSubviewTreeId) {
    let subviewNode: CompiledNode | null = null;
    if (resolvedDialogs) {
      if (activeSubviewTreeId.startsWith('dialogs.')) {
        const indexStr = activeSubviewTreeId.split('.')[1];
        const index = parseInt(indexStr || '', 10);
        // Fallback to direct index access on resolvedDialogs to support nodes without explicit IDs
        if (resolvedDialogs[index]) {
          subviewNode = resolvedDialogs[index];
        } else {
          // If indexing failed, try identifying via schema node ID comparison
          const schemaNode = schema.dialogs?.[index];
          const realId =
            typeof schemaNode === 'object' && schemaNode !== null && 'id' in schemaNode
              ? String(schemaNode.id)
              : undefined;
          if (realId) {
            subviewNode = resolvedDialogs.find((d) => d.id === realId) ?? null;
          }
        }
      }
    }
    if (!subviewNode) return null; // 正常情况下必然在 dialog 里面

    const isDrawer = subviewNode.componentType === 'Drawer';
    const dialogId = subviewNode.id ?? '';
    const visibleKey = isDrawer ? `__drawer_${dialogId}` : `__dialog_${dialogId}`;
    const payload = runtime.dialogPayloads[dialogId];

    // 在钻入模式下强制其渲染且开启，不渲染主干 body
    return createElement(
      PageErrorBoundary,
      null,
      createElement(
        ShenbiContext,
        { value: contextValue },
        createElement(
          'div',
          {
            ref: handleContainerRef,
            style: {
              width: '100%',
              // 钻入模式仅渲染 Drawer/Modal，子节点多为 position:absolute，不参与文档流高度。
              // 若只用 minHeight + flex，部分环境下包含块高度异常，Drawer 的 height:100% 会塌成内容高度。
              minHeight: '100vh',
              height: '100vh',
              position: 'relative',
              overflow: 'hidden',
              boxSizing: 'border-box',
            },
            'data-shenbi-page-root': true,
          },
          createElement(NodeRenderer, {
            key: dialogId,
            node: subviewNode,
            extraContext: { dialogPayload: payload, dialogId, __isDrillIn: true },
            open: true,
            ...(isDrawer
              ? {
                  onClose: () => {
                    runtime.dispatch({ type: 'SET', key: visibleKey, value: false });
                  },
                }
              : {
                  onCancel: () => {
                    runtime.dispatch({ type: 'SET', key: visibleKey, value: false });
                  },
                }),
          }),
        ),
      ),
    );
  }

  const bodyElements = Array.isArray(compiledBody)
    ? compiledBody.map((node, i) => createElement(NodeRenderer, { key: node.id ?? i, node }))
    : createElement(NodeRenderer, { node: compiledBody });

  const dialogElements = resolvedDialogs?.map((dialog, i) => {
    const dialogId = dialog.id ?? `dialog_${i}`;
    const isDrawer = dialog.componentType === 'Drawer';
    const visibleKey = isDrawer ? `__drawer_${dialogId}` : `__dialog_${dialogId}`;
    const isForcedOpen = forcedOpenDialogId === dialogId;
    const isOpen = isForcedOpen || runtime.state[visibleKey] === true;
    const payload = runtime.dialogPayloads[dialogId];

    if (!isOpen) {
      return null;
    }

    return createElement(NodeRenderer, {
      key: dialogId,
      node: dialog,
      extraContext: { dialogPayload: payload, dialogId, __isForcedOpen: isForcedOpen },
      open: isOpen,
      ...(isDrawer
        ? {
            onClose: () => {
              runtime.dispatch({ type: 'SET', key: visibleKey, value: false });
            },
          }
        : {
            onCancel: () => {
              runtime.dispatch({ type: 'SET', key: visibleKey, value: false });
            },
          }),
    });
  });

  const isContentViewport = schema.viewport?.mode === 'content';

  // 页面根容器：position: relative 使浮层能够正确相对于页面定位。
  const containerStyle = {
    position: 'relative' as const,
    width: '100%',
    ...(isContentViewport
      ? {
          minHeight: 0,
          height: 'auto',
        }
      : {
          minHeight: '100%',
          height: '100%',
        }),
    boxSizing: 'border-box' as const,
  };

  // React 19: 直接用 <ShenbiContext> 作为 Provider
  return createElement(
    PageErrorBoundary,
    null,
    createElement(
      ShenbiContext,
      { value: contextValue },
      createElement(
        'div',
        { ref: handleContainerRef, style: containerStyle, 'data-shenbi-page-root': true },
        bodyElements,
        dialogElements,
      ),
    ),
  );
}
