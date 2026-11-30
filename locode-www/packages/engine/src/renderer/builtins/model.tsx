import {
  createElement,
  Suspense,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type ReactElement,
} from 'react';
import type { ActionChain, PageSchema, PropValue } from '@shenbi/schema';
import { useDesignRuntime } from '../../runtime/design-runtime';
import { usePageRuntime } from '../../runtime/page-runtime';
import { isRuntimeAccessHandledError } from '../../runtime/access-error';
import { compileSchema } from '../../compiler/schema';
import { NodeRenderer } from '../node-renderer';
import type { NestedModuleInvoker } from '../../types/contracts';
import { useShenbi, ShenbiContext } from '../shenbi-context';
import type { CompiledNode } from '../../types/contracts';
import type { ComponentResolver } from '../../types/contracts';

export interface ModelProps {
  /** 要引用的子页面文件 ID */
  fileId?: string;
  /**
   * 宿主传入的参数值，覆盖子页面 Schema 中 params 的默认值。
   * 键名须与子页面 params 定义一致。
   * 示例：{ projectId: "{{state.currentProjectId}}" }（表达式在宿主侧求值后传入）
   */
  params?: Record<string, any>;
  /** 子页面定义加载期间的占位方式。 */
  loadingVariant?: 'spinner' | 'skeleton';
  /**
   * 其他属性（包括 NodeRenderer 注入的事件处理器，如 onSave、onChange 等）。
   * 当子页面调用 emit('save', data) 时，会自动触发 onSave(data)。
   */
  [key: string]: any;
}

/** NodeRenderer 注入的 DOM 标记，需挂到真实根节点上画布才能用选框命中 */
const MAX_MODEL_DEPTH = 32;
const EMPTY_FILE_CHAIN: readonly string[] = [];

const SHENBI_NODE_ID = 'data-shenbi-node-id';
const SHENBI_COMPONENT_TYPE = 'data-shenbi-component-type';

function createDesignPlaceholder(text = '请选择页面模块'): ReactElement {
  return createElement(
    'div',
    {
      'data-testid': 'shenbi-model-placeholder',
      style: {
        display: 'flex',
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px dashed #93c5fd',
        borderRadius: 6,
        background: 'rgba(59, 130, 246, 0.06)',
        color: '#64748b',
        fontSize: 12,
        lineHeight: '18px',
        padding: '8px 12px',
      },
    },
    text,
  );
}

function createModelLoading(
  variant: ModelProps['loadingVariant'],
  resolver: ComponentResolver,
): ReactElement {
  if (variant === 'skeleton') {
    const Skeleton = resolver.resolve('Skeleton');
    return createElement(
      'div',
      {
        'data-testid': 'shenbi-model-loading',
        role: 'status',
        'aria-label': '模块加载中',
        'aria-busy': true,
        style: { width: '100%', minHeight: 240, paddingTop: 8 },
      },
      Skeleton
        ? createElement(Skeleton, { active: true, round: true, paragraph: { rows: 5 } })
        : [38, 100, 100, 100, 100, 62].map((width, index) =>
            createElement('div', {
              key: index,
              'aria-hidden': true,
              style: {
                width: `${width}%`,
                height: 16,
                marginBottom: 16,
                borderRadius: 8,
                background: '#f2f2f2',
              },
            }),
          ),
    );
  }
  return createElement(
    'div',
    {
      'data-testid': 'shenbi-model-loading',
      style: {
        display: 'flex',
        minHeight: 96,
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: 16,
        boxSizing: 'border-box',
        color: '#64748b',
        fontSize: 12,
      },
    },
    createElement(
      'svg',
      {
        width: 16,
        height: 16,
        viewBox: '0 0 50 50',
        role: 'img',
        'aria-label': 'loading',
        style: {
          flex: '0 0 auto',
        },
      },
      createElement('circle', {
        cx: 25,
        cy: 25,
        r: 20,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 5,
        strokeLinecap: 'round',
        strokeDasharray: '31.4 31.4',
      }),
      createElement('animateTransform', {
        attributeName: 'transform',
        type: 'rotate',
        from: '0 25 25',
        to: '360 25 25',
        dur: '0.9s',
        repeatCount: 'indefinite',
      }),
    ),
    '模块加载中...',
  );
}

function stripShenbiDomMarkers(rest: Record<string, any>): Record<string, any> {
  const next = { ...rest };
  delete next[SHENBI_NODE_ID];
  delete next[SHENBI_COMPONENT_TYPE];
  return next;
}

/**
 * Model 组件：将另一个页面作为可复用组件嵌入。
 *
 * 数据流约定：
 * - 参数注入：子页面在 Context 中声明 params（含默认值），宿主通过 Model 节点的
 *   props.params 属性覆盖这些值。
 * - 事件通信：子页面通过 emit 动作发出事件，宿主在 Model 节点的 events 上
 *   绑定对应的处理器（如 onSave → 子页面 emit('save', data)）。
 *   NodeRenderer 会将 events 编译为 props 上的 onXxx 回调函数。
 */
export function Model(props: ModelProps): ReactElement | null {
  const {
    fileId: requestedFileId,
    params: hostParams,
    loadingVariant,
    [SHENBI_NODE_ID]: shenbiNodeId,
    [SHENBI_COMPONENT_TYPE]: shenbiComponentType,
    ...restProps
  } = props;
  const parentCtx = useShenbi();
  // A schema-valued slot can introduce a Model after static validation. Its own
  // lifecycle is outside the host page's declared queries.
  const fileId =
    parentCtx.mode === 'runtime' && parentCtx.runtime.assistantPage ? undefined : requestedFileId;
  const eventHandlers = stripShenbiDomMarkers(restProps);
  const { fileLoader, resolver } = parentCtx;
  const designMode = parentCtx.mode === 'design';
  const parentChain = parentCtx.modelFileChain ?? EMPTY_FILE_CHAIN;
  const referenceError =
    fileId && parentChain.includes(fileId)
      ? `页面模块循环引用: ${[...parentChain, fileId].join(' → ')}`
      : parentChain.length >= MAX_MODEL_DEPTH + 1
        ? `页面模块嵌套超过 ${MAX_MODEL_DEPTH} 层: ${fileId}`
        : undefined;
  const [loadedFileId, setLoadedFileId] = useState<string>();
  const loadedFileIdRef = useRef(loadedFileId);
  loadedFileIdRef.current = loadedFileId;
  const [schema, setSchema] = useState<PageSchema | null>(null);
  const canonicalFileId = loadedFileId === fileId ? schema?.id || fileId : fileId;
  const modelFileChain = useMemo(
    () => (canonicalFileId ? [...parentChain, canonicalFileId] : parentChain),
    [parentChain, canonicalFileId],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const shellProps: Record<string, unknown> = {
    style: {
      position: 'relative' as const,
      width: '100%',
      minWidth: 0,
      minHeight: 0,
    },
  };
  if (shenbiNodeId !== undefined && shenbiNodeId !== null && shenbiNodeId !== '') {
    shellProps[SHENBI_NODE_ID] = shenbiNodeId;
  }
  if (
    shenbiComponentType !== undefined &&
    shenbiComponentType !== null &&
    shenbiComponentType !== ''
  ) {
    shellProps[SHENBI_COMPONENT_TYPE] = shenbiComponentType;
  } else if (shellProps[SHENBI_NODE_ID]) {
    shellProps[SHENBI_COMPONENT_TYPE] = 'Model';
  }

  const wrapInShell = (inner: ReactElement) => createElement('div', shellProps as any, inner);

  useEffect(() => {
    if (!fileId || referenceError) {
      setSchema(null);
      return;
    }

    if (!fileLoader) {
      console.warn('Model: fileLoader is not configured in ShenbiContext');
      return;
    }

    let isMounted = true;
    if (loadedFileIdRef.current !== fileId) {
      setSchema(null);
    }
    setError(null);
    setLoading(true);
    fileLoader(fileId, { accessScope: 'operation' })
      .then((s) => {
        if (isMounted) {
          if (parentChain.includes(s.id || fileId)) {
            throw new Error(`页面模块循环引用: ${[...parentChain, s.id || fileId].join(' → ')}`);
          }
          setLoadedFileId(fileId);
          setSchema(s);
          setError(null);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(
            isRuntimeAccessHandledError(err) || err instanceof Error ? err : new Error(String(err)),
          );
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [fileId, fileLoader, referenceError]);

  if (!fileId) {
    return designMode ? wrapInShell(createDesignPlaceholder()) : null;
  }

  const resolvedReferenceError =
    canonicalFileId && parentChain.includes(canonicalFileId)
      ? `页面模块循环引用: ${[...parentChain, canonicalFileId].join(' → ')}`
      : referenceError;
  if (resolvedReferenceError) {
    return wrapInShell(createDesignPlaceholder(resolvedReferenceError));
  }

  if (loading || (schema && loadedFileId !== fileId)) {
    return wrapInShell(createModelLoading(loadingVariant, resolver));
  }

  if (error) {
    if (isRuntimeAccessHandledError(error)) {
      return wrapInShell(createDesignPlaceholder(error.message));
    }
    return wrapInShell(
      createElement('div', { style: { padding: 8, color: 'red' } }, `加载失败: ${error.message}`),
    );
  }

  if (!schema) {
    return designMode ? wrapInShell(createDesignPlaceholder('页面模块暂无预览')) : null;
  }

  const modelNodeId =
    shenbiNodeId !== undefined && shenbiNodeId !== null && String(shenbiNodeId).trim() !== ''
      ? String(shenbiNodeId)
      : null;

  return wrapInShell(
    createElement(
      Suspense,
      {
        fallback: createModelLoading(loadingVariant, resolver),
      },
      createElement(designMode ? ModelDesignContent : ModelRuntimeContent, {
        schema,
        hostParams: hostParams ?? {},
        eventHandlers,
        resolver,
        nestedModuleRegistry: parentCtx.nestedModuleRegistry,
        modelNodeId,
        designMode,
        modelFileChain,
      }),
    ),
  );
}

interface ModelContentProps {
  schema: PageSchema;
  /** 宿主覆盖的参数值 */
  hostParams: Record<string, any>;
  /** 宿主绑定的事件处理回调（由 NodeRenderer 编译自 events） */
  eventHandlers: Record<string, any>;
  resolver: any;
  nestedModuleRegistry: Map<string, NestedModuleInvoker> | undefined;
  modelNodeId: string | null;
  designMode: boolean;
  modelFileChain: readonly string[];
}

function ModelRuntimeContent(props: ModelContentProps): ReactElement | null {
  const { schema, hostParams, eventHandlers, nestedModuleRegistry } = props;
  // 从父级 ShenbiContext 继承 gatewayLoader / gatewayExecutor / fileLoader
  const parentCtx = useShenbi();

  // 保持 eventHandlers 的稳定引用，避免子运行时不必要的重建
  const handlersRef = useRef(eventHandlers);
  handlersRef.current = eventHandlers;

  // emit 桥接：子页面 emit('save', data) → 触发宿主 events 中的 onSave(data)
  const onEmit = useCallback((event: string, data?: any) => {
    const handlerName = `on${event.charAt(0).toUpperCase()}${event.slice(1)}`;
    const handler = handlersRef.current[handlerName];
    if (typeof handler === 'function') {
      return handler(data);
    }
  }, []);

  // 子页面的 params = 子页面 Schema 中声明的默认值 + 宿主传入的覆盖值
  const runtime = usePageRuntime(schema, {
    applicationId: parentCtx.runtime.applicationId,
    accessScope: 'operation',
    accessScopeExplicit: true,
    params: hostParams,
    onEmit,
    ...(parentCtx.runtime.workspace ? { workspace: parentCtx.runtime.workspace } : {}),
    ...(parentCtx.runtime.workspaceActive !== undefined
      ? { workspaceActive: parentCtx.runtime.workspaceActive }
      : {}),
    ...(parentCtx.runtime.fetcher ? { fetcher: parentCtx.runtime.fetcher } : {}),
    ...(parentCtx.message ? { message: parentCtx.message } : {}),
    ...(parentCtx.notification ? { notification: parentCtx.notification } : {}),
    ...(parentCtx.confirm ? { confirm: parentCtx.confirm } : {}),
    ...(parentCtx.router ? { router: parentCtx.router } : {}),
    ...(parentCtx.getPopupContainer ? { getPopupContainer: parentCtx.getPopupContainer } : {}),
    ...(parentCtx.gatewayLoader ? { gatewayLoader: parentCtx.gatewayLoader } : {}),
    ...(parentCtx.gatewayExecutor ? { gatewayExecutor: parentCtx.gatewayExecutor } : {}),
    ...(parentCtx.gatewayDownloader ? { gatewayDownloader: parentCtx.gatewayDownloader } : {}),
    ...(nestedModuleRegistry ? { nestedModuleRegistry } : {}),
  });

  return createElement(ModelContent, { ...props, runtime });
}

function ModelDesignContent(props: ModelContentProps): ReactElement | null {
  const runtime = useDesignRuntime(props.schema, props.hostParams);
  return createElement(ModelContent, { ...props, runtime });
}

function ModelContent({
  schema,
  resolver,
  nestedModuleRegistry,
  modelNodeId,
  designMode,
  modelFileChain,
  runtime,
}: ModelContentProps & { runtime: ReturnType<typeof usePageRuntime> }): ReactElement | null {
  const parentCtx = useShenbi();
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;

  // 向宿主页登记本 Model 子运行时，供父级 callModuleMethod 转发
  useEffect(() => {
    if (!nestedModuleRegistry || !modelNodeId || designMode) {
      return undefined;
    }
    const invoker: NestedModuleInvoker = {
      invokeMethod: async (name: string, params?: Record<string, unknown>) => {
        const chain: ActionChain = [
          {
            type: 'callMethod',
            name,
            ...(params !== undefined && Object.keys(params).length > 0
              ? { params: params as Record<string, PropValue> }
              : {}),
          },
        ];
        await runtimeRef.current.executeActions(chain);
      },
    };
    nestedModuleRegistry.set(modelNodeId, invoker);
    return () => {
      nestedModuleRegistry.delete(modelNodeId);
    };
  }, [nestedModuleRegistry, modelNodeId, designMode]);

  const compiledBody = useMemo(() => {
    return compileSchema(schema.body, resolver) as CompiledNode | CompiledNode[];
  }, [schema.body, resolver]);
  const compiledDialogs = useMemo(() => {
    if (!schema.dialogs || schema.dialogs.length === 0) {
      return undefined;
    }
    return compileSchema(schema.dialogs, resolver) as CompiledNode[];
  }, [schema.dialogs, resolver]);
  const isEmptyBody = Array.isArray(schema.body) ? schema.body.length === 0 : !schema.body;

  const contextValue = useMemo(
    () => ({
      runtime,
      resolver,
      mode: parentCtx.mode,
      modelFileChain,
      ...(parentCtx.fileLoader ? { fileLoader: parentCtx.fileLoader } : {}),
      ...(parentCtx.gatewayLoader ? { gatewayLoader: parentCtx.gatewayLoader } : {}),
      ...(parentCtx.gatewayExecutor ? { gatewayExecutor: parentCtx.gatewayExecutor } : {}),
      ...(parentCtx.gatewayDownloader ? { gatewayDownloader: parentCtx.gatewayDownloader } : {}),
      ...(parentCtx.getPopupContainer ? { getPopupContainer: parentCtx.getPopupContainer } : {}),
      ...(parentCtx.message ? { message: parentCtx.message } : {}),
      ...(parentCtx.notification ? { notification: parentCtx.notification } : {}),
      ...(parentCtx.confirm ? { confirm: parentCtx.confirm } : {}),
      ...(parentCtx.router ? { router: parentCtx.router } : {}),
      ...(nestedModuleRegistry ? { nestedModuleRegistry } : {}),
    }),
    [
      runtime,
      resolver,
      parentCtx.mode,
      modelFileChain,
      parentCtx.fileLoader,
      parentCtx.gatewayLoader,
      parentCtx.gatewayExecutor,
      parentCtx.gatewayDownloader,
      parentCtx.getPopupContainer,
      parentCtx.message,
      parentCtx.notification,
      parentCtx.confirm,
      parentCtx.router,
      nestedModuleRegistry,
    ],
  );

  const elements =
    designMode && isEmptyBody
      ? createDesignPlaceholder('页面模块暂无内容')
      : Array.isArray(compiledBody)
        ? compiledBody.map((node, i) => createElement(NodeRenderer, { key: node.id ?? i, node }))
        : createElement(NodeRenderer, { node: compiledBody });
  const dialogElements = compiledDialogs?.map((dialog, i) => {
    const dialogId = dialog.id ?? `dialog_${i}`;
    const isDrawer = dialog.componentType === 'Drawer';
    const visibleKey = isDrawer ? `__drawer_${dialogId}` : `__dialog_${dialogId}`;
    const isOpen = runtime.state[visibleKey] === true;
    const payload = runtime.dialogPayloads[dialogId];

    if (!isOpen) {
      return null;
    }

    return createElement(NodeRenderer, {
      key: dialogId,
      node: dialog,
      extraContext: { dialogPayload: payload, dialogId },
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

  // 使用嵌套的 ShenbiContext 实现运行时隔离
  return createElement(ShenbiContext, { value: contextValue as any }, elements, dialogElements);
}
