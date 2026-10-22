import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useCallback, useMemo, useRef, useState } from 'react';
import mobileZhCN from 'antd-mobile/es/locales/zh-CN';
import mobileEnUS from 'antd-mobile/es/locales/en-US';
import MobileConfigProvider from 'antd-mobile/es/components/config-provider';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  decodePageParameterValues,
  resolvePageSchemaSurface,
  type PageSchema,
  type PageSurface,
} from '@shenbi/schema';
import {
  compileSchema,
  ShenbiPage,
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
import { createApplicationRuntimeRouterAdapter, readRuntimePageQuery } from './runtime-router';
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
  schema: PageSchema;
  fetcher: typeof fetch;
  agentRuntimeFetcher?: typeof fetch | undefined;
  agentRuntimeBasePath?: string | undefined;
  gatewayExecutor: GatewayExecutor;
  gatewayDownloader?: GatewayDownloader | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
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

function RuntimePageViewContent({
  capabilityStore,
  schema,
  fetcher,
  agentRuntimeFetcher,
  agentRuntimeBasePath,
  gatewayExecutor,
  gatewayDownloader,
  applicationId,
  topUnit,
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
    ...(workspacePage
      ? {
          workspace: workspacePage.adapter,
          workspaceRoot: true,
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

  const runtimeSurface = resolvePageSchemaSurface(schema, surface);
  const nativeShell = isNativeShellRuntime();
  const effectiveBody = useMemo(
    () =>
      runtimeSurface === 'mobile' && nativeShell
        ? stripMobileNativeShellHeader(schema.body)
        : schema.body,
    [nativeShell, runtimeSurface, schema.body],
  );
  const compiledBody = useMemo(
    () => compileSchema(effectiveBody, resolver),
    [effectiveBody, resolver],
  );
  const compiledDialogs = useMemo(
    () => (schema.dialogs ? compileSchema(schema.dialogs, resolver) : undefined),
    [schema, resolver],
  );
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
        router.push({ pageId: target.pageId, applicationId, params: target.params });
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
            ...(applicationId ? { applicationId } : {}),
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
