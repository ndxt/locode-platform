import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import mobileZhCN from 'antd-mobile/es/locales/zh-CN';
import mobileEnUS from 'antd-mobile/es/locales/en-US';
import MobileConfigProvider from 'antd-mobile/es/components/config-provider';
import { useLocation, useNavigate } from 'react-router-dom';
import { buildRuntimePath } from '../../../application-runtime-path';
import {
  decodePageParameterValues,
  resolvePageSchemaSurface,
  type PageSchema,
  type PageSurface,
} from '@shenbi/schema';
import {
  compileSchema,
  ShenbiPage,
  type CompiledNode,
  type GatewayExecutor,
  type GatewayDownloader,
  type NestedModuleInvoker,
  usePageRuntime,
} from '@shenbi/engine';
import {
  AntdApp,
  ConfigProvider,
  createRuntimeResolver,
  message,
  noMotionTheme,
  notification,
} from './runtime-component-registry';
import { FileUploadRuntimeContext } from './file-upload-context';
import {
  buildRuntimePageSearch,
  createApplicationRuntimeRouterAdapter,
  readRuntimePageQuery,
} from './runtime-router';
import type { CapabilityStore } from './agent/capability-store';
import { AgentRuntimeContext } from './agent/agent-runtime-context';
import { SystemPickerRuntimeProvider } from '@shenbi/locode-runtime-components';
import { isNativeShellRuntime, stripMobileNativeShellHeader } from '../shell-session';
import { useWorkspacePage } from './workspace/ApplicationWorkspace';

type RuntimeModalType = 'confirm' | 'info' | 'success' | 'warning' | 'error';

interface RuntimeModalApi {
  confirm?: (config: Record<string, unknown>) => void;
  info?: (config: Record<string, unknown>) => void;
  success?: (config: Record<string, unknown>) => void;
  warning?: (config: Record<string, unknown>) => void;
  error?: (config: Record<string, unknown>) => void;
}

interface RuntimeConfirmConfig {
  type?: RuntimeModalType;
  centered?: boolean;
  title?: unknown;
  content?: unknown;
  onOk?: () => void | Promise<void>;
  onCancel?: () => void | Promise<void>;
}

export interface RuntimePageViewProps {
  capabilityStore?: CapabilityStore | undefined;
  definitionDigest?: string | undefined;
  schema: PageSchema;
  fetcher: typeof fetch;
  agentRuntimeFetcher?: typeof fetch | undefined;
  agentRuntimeBasePath?: string | undefined;
  gatewayExecutor: GatewayExecutor;
  gatewayDownloader?: GatewayDownloader | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  /** Owning application of the loaded page, including standalone page routes. */
  fileApplicationId?: string | undefined;
  fileApiPrefix?: string | undefined;
  fileLoader?: ((fileId: string) => Promise<PageSchema>) | undefined;
  params?: Record<string, unknown> | undefined;
  surface?: PageSurface | undefined;
  active?: boolean | undefined;
  routeResult?: unknown;
  routeResultVersion?: number | undefined;
  onBackResult?: ((result: unknown) => void) | undefined;
  onRouteResultConsumed?: ((version: number) => void) | undefined;
}

export function createRuntimeConfirmAdapter(
  modalApi: RuntimeModalApi | undefined,
  getPopupContainer: (triggerNode?: HTMLElement) => HTMLElement,
) {
  if (!modalApi) {
    return undefined;
  }

  return (config: RuntimeConfirmConfig) => {
    const modalType = config.type ?? 'confirm';
    const modalFn = modalApi[modalType] ?? modalApi.confirm;
    if (typeof modalFn !== 'function') {
      return;
    }

    modalFn({
      title: config.title,
      content: config.content,
      ...(config.centered !== undefined ? { centered: config.centered } : {}),
      onOk: config.onOk,
      onCancel: config.onCancel,
      getContainer: () => getPopupContainer(),
    });
  };
}

const defaultAgentRuntimeFetcher: typeof fetch = (...args) => globalThis.fetch(...args);

// A full-page assistant can be wrapped in several authored layout containers.
// Mark just that path on the fresh runtime nodes, so other page content keeps its own sizing.
function markAssistantPageLayout(body: CompiledNode | CompiledNode[]) {
  const roots = Array.isArray(body) ? body : [body];
  if (roots.length !== 1) return;
  const containers: CompiledNode[] = [];
  let node = roots[0];
  while (node?.componentType === 'Container' && !node.loop && node.compiledChildren?.length === 1) {
    containers.push(node);
    node = node.compiledChildren[0];
  }
  if (node?.componentType !== 'AgentBubble' || node.loop) return;
  for (const item of [...containers, node]) {
    item.staticProps['data-runtime-assistant-layout'] = true;
  }
}

function RuntimePageViewContent({
  capabilityStore,
  definitionDigest,
  schema,
  fetcher,
  agentRuntimeFetcher,
  agentRuntimeBasePath,
  gatewayExecutor,
  gatewayDownloader,
  applicationId,
  topUnit,
  fileApplicationId,
  fileApiPrefix,
  fileLoader,
  params,
  surface,
  active,
  routeResult,
  routeResultVersion,
  onBackResult,
  onRouteResultConsumed,
}: RuntimePageViewProps) {
  const locale = useCurrentLocale();
  const workspacePage = useWorkspacePage();
  const effectiveParams = useMemo(
    () =>
      workspacePage
        ? decodePageParameterValues(
            schema.paramsSchema,
            readRuntimePageQuery(workspacePage.location.search),
          )
        : params,
    [workspacePage?.location.search, schema.paramsSchema, params],
  );
  const [pageRoot, setPageRoot] = useState<HTMLElement | null>(null);
  const nestedModuleRegistryRef = useRef(new Map<string, NestedModuleInvoker>());
  const location = useLocation();
  const navigate = useNavigate();
  const resolver = useMemo(() => createRuntimeResolver(schema, surface), [schema, surface]);
  const router = useMemo(
    () =>
      workspacePage?.router ??
      createApplicationRuntimeRouterAdapter({ location, navigate, applicationId, onBackResult }),
    [applicationId, location, navigate, onBackResult, workspacePage?.router],
  );
  const getPopupContainer = useCallback(
    (triggerNode?: HTMLElement) => {
      return (
        workspacePage?.popupContainer ??
        (triggerNode?.ownerDocument?.body as HTMLElement) ??
        pageRoot ??
        document.body
      );
    },
    [pageRoot, workspacePage?.popupContainer],
  );
  const supportsScopedMessage = typeof message.useMessage === 'function';
  const supportsScopedNotification = typeof notification.useNotification === 'function';
  const [messageApi, messageContextHolder] = supportsScopedMessage
    ? message.useMessage(workspacePage ? { getContainer: () => getPopupContainer() } : undefined)
    : [message, null];
  const [notificationApi, notificationContextHolder] = supportsScopedNotification
    ? notification.useNotification(
        workspacePage ? { getContainer: () => getPopupContainer() } : undefined,
      )
    : [notification, null];
  const appContext = (
    AntdApp as typeof AntdApp & {
      useApp?: () => { modal?: RuntimeModalApi };
    }
  ).useApp?.();

  const confirm = useMemo(
    () => createRuntimeConfirmAdapter(appContext?.modal, getPopupContainer),
    [appContext?.modal, getPopupContainer],
  );

  const runtime = usePageRuntime(schema, {
    applicationId: applicationId ?? fileApplicationId,
    ...(workspacePage
      ? {
          workspace: workspacePage.adapter,
          workspaceRoot: true,
          assistantEntry: Boolean(
            definitionDigest && workspacePage.assistantWorkspace && workspacePage.assistantEntry,
          ),
          workspaceActive: workspacePage.active,
        }
      : {}),
    fetcher,
    gatewayExecutor,
    ...(gatewayDownloader ? { gatewayDownloader } : {}),
    message: messageApi,
    notification: notificationApi,
    router,
    getPopupContainer,
    nestedModuleRegistry: nestedModuleRegistryRef.current,
    ...(effectiveParams ? { params: effectiveParams } : {}),
    ...(confirm ? { confirm } : {}),
    ...(active !== undefined ? { active } : {}),
    ...(routeResult !== undefined ? { routeResult } : {}),
    ...(routeResultVersion !== undefined ? { routeResultVersion } : {}),
    ...(onRouteResultConsumed ? { onRouteResultConsumed } : {}),
  });

  const assistantWorkspace = workspacePage?.assistantWorkspace;
  const instanceId = workspacePage?.adapter.instanceId;
  const pageId = workspacePage?.pageId;
  const assistantInstance = runtime.assistantPage;
  useLayoutEffect(() => {
    if (
      assistantWorkspace &&
      instanceId &&
      pageId &&
      definitionDigest &&
      assistantInstance &&
      schema.assistantActions
    ) {
      return assistantWorkspace.register(instanceId, {
        pageId,
        definitionDigest,
        actions: Object.keys(schema.assistantActions),
        instance: assistantInstance,
      });
    }
  }, [assistantWorkspace, instanceId, pageId, definitionDigest, assistantInstance, schema]);
  const runtimeSurface = resolvePageSchemaSurface(schema, surface);
  const nativeShell = isNativeShellRuntime();
  const effectiveBody = useMemo(
    () =>
      runtimeSurface === 'mobile' && nativeShell
        ? stripMobileNativeShellHeader(schema.body)
        : schema.body,
    [nativeShell, runtimeSurface, schema.body],
  );
  const compiledBody = useMemo(() => {
    const body = compileSchema(effectiveBody, resolver);
    markAssistantPageLayout(body);
    return body;
  }, [effectiveBody, resolver]);
  const compiledDialogs = useMemo(
    () => (schema.dialogs ? compileSchema(schema.dialogs, resolver) : undefined),
    [schema, resolver],
  );
  const pageSearch = workspacePage?.location.search ?? location.search;
  const agentRuntimeContextValue = useMemo(
    () => ({
      capabilityStore,
      ...(workspacePage ? { pageInstanceId: workspacePage.adapter.instanceId } : {}),
      navigate: (target: {
        applicationId: string;
        pageId: string;
        params: Record<string, string>;
      }) => {
        if (target.applicationId !== applicationId || !/^[A-Za-z0-9_-]{1,128}$/.test(target.pageId))
          throw new Error(applicationsText('thePageDoesNotBelongToThe'));
        if (!router.push) throw new Error(applicationsText('theCurrentRuntimeDoesNotSupportPage'));
        // Only standalone presentation carries across a verified assistant navigation.
        const standalone = new URLSearchParams(pageSearch).get('view') === 'standalone';
        const path = buildRuntimePath('', target.applicationId, 'page', target.pageId);
        const search = buildRuntimePageSearch(standalone ? '?view=standalone' : '', target.params);
        return router.push(path + search);
      },
      fetcher: agentRuntimeFetcher ?? defaultAgentRuntimeFetcher,
      ...(agentRuntimeBasePath ? { basePath: agentRuntimeBasePath } : {}),
      ...(applicationId ? { applicationId } : {}),
    }),
    [
      agentRuntimeBasePath,
      agentRuntimeFetcher,
      applicationId,
      capabilityStore,
      pageSearch,
      router,
      workspacePage?.adapter,
    ],
  );

  const pageElement = (
    <AgentRuntimeContext.Provider value={agentRuntimeContextValue}>
      <SystemPickerRuntimeProvider
        fetcher={fetcher}
        topUnit={topUnit}
        applicationId={applicationId}
      >
        <FileUploadRuntimeContext.Provider
          value={{
            ...(fileApiPrefix ? { apiPrefix: fileApiPrefix } : {}),
            applicationId: applicationId ?? fileApplicationId,
            ...(topUnit ? { topUnit } : {}),
          }}
        >
          <ShenbiPage
            schema={schema}
            resolver={resolver}
            runtime={runtime}
            compiledBody={compiledBody}
            compiledDialogs={compiledDialogs as any}
            fileLoader={fileLoader}
            gatewayExecutor={gatewayExecutor}
            {...(gatewayDownloader ? { gatewayDownloader } : {})}
            message={messageApi}
            notification={notificationApi}
            router={router}
            {...(confirm ? { confirm } : {})}
            onRootReady={setPageRoot}
            mode="runtime"
            nestedModuleRegistry={nestedModuleRegistryRef.current}
          />
        </FileUploadRuntimeContext.Provider>
      </SystemPickerRuntimeProvider>
    </AgentRuntimeContext.Provider>
  );

  return (
    <>
      {messageContextHolder}
      {notificationContextHolder}
      {runtimeSurface === 'mobile' ? (
        <MobileConfigProvider locale={locale === 'zh-CN' ? mobileZhCN : mobileEnUS}>
          {pageElement}
        </MobileConfigProvider>
      ) : (
        pageElement
      )}
    </>
  );
}

export function RuntimePageView(props: RuntimePageViewProps) {
  useCurrentLocale();
  const [pageRoot, setPageRoot] = useState<HTMLElement | null>(null);
  const getPopupContainer = useCallback(
    (triggerNode?: HTMLElement) => {
      return (triggerNode?.ownerDocument?.body as HTMLElement) ?? pageRoot ?? document.body;
    },
    [pageRoot],
  );

  return (
    <ConfigProvider getPopupContainer={getPopupContainer} theme={noMotionTheme}>
      <AntdApp style={{ height: '100%', minHeight: '100%', width: '100%' }}>
        <RuntimePageViewContent {...props} />
      </AntdApp>
    </ConfigProvider>
  );
}
