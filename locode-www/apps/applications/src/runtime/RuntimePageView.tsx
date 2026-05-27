import { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import type { PageSchema } from '@shenbi/schema';
import {
  compileSchema,
  ShenbiPage,
  type GatewayExecutor,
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
import { zhCNRuntimeLocale } from './antd-runtime-locale';

export interface RuntimePageViewProps {
  schema: PageSchema;
  fetcher: typeof fetch;
  gatewayExecutor: GatewayExecutor;
  fileLoader?: ((fileId: string) => Promise<PageSchema>) | undefined;
}

export function RuntimePageView({
  schema,
  fetcher,
  gatewayExecutor,
  fileLoader,
}: RuntimePageViewProps) {
  const [pageRoot, setPageRoot] = useState<HTMLElement | null>(null);
  const nestedModuleRegistryRef = useRef(new Map<string, NestedModuleInvoker>());
  const resolver = useMemo(() => createRuntimeResolver(schema), [schema]);
  const supportsScopedMessage = typeof message.useMessage === 'function';
  const supportsScopedNotification = typeof notification.useNotification === 'function';
  const [messageApi, messageContextHolder] = supportsScopedMessage
    ? message.useMessage()
    : [message, null];
  const [notificationApi, notificationContextHolder] = supportsScopedNotification
    ? notification.useNotification()
    : [notification, null];

  const getPopupContainer = useCallback(
    (triggerNode?: HTMLElement) => {
      return (triggerNode?.ownerDocument?.body as HTMLElement) ?? pageRoot ?? document.body;
    },
    [pageRoot],
  );

  const runtime = usePageRuntime(schema, {
    fetcher,
    gatewayExecutor,
    message: messageApi,
    notification: notificationApi,
    getPopupContainer,
    nestedModuleRegistry: nestedModuleRegistryRef.current,
  });

  const compiledBody = useMemo(() => compileSchema(schema.body, resolver), [schema]);
  const compiledDialogs = useMemo(
    () => (schema.dialogs ? compileSchema(schema.dialogs, resolver) : undefined),
    [schema],
  );

  return (
    <ConfigProvider
      getPopupContainer={getPopupContainer}
      locale={zhCNRuntimeLocale}
      theme={noMotionTheme}
    >
      <AntdApp style={{ height: '100%', minHeight: '100%', width: '100%' }}>
        {messageContextHolder}
        {notificationContextHolder}
        <Suspense fallback={<div className="applications-runtime-loading">页面组件加载中...</div>}>
          <ShenbiPage
            schema={schema}
            resolver={resolver}
            runtime={runtime}
            compiledBody={compiledBody}
            compiledDialogs={compiledDialogs as any}
            fileLoader={fileLoader}
            gatewayExecutor={gatewayExecutor}
            onRootReady={setPageRoot}
            mode="runtime"
            nestedModuleRegistry={nestedModuleRegistryRef.current}
          />
        </Suspense>
      </AntdApp>
    </ConfigProvider>
  );
}
