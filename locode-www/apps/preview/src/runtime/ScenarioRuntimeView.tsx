import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as antd from 'antd';
import { Line, Column, Bar, Area, Pie, Gauge } from '@ant-design/charts';
import { type ActionChain, type PageSchema } from '@shenbi/schema';
import {
  antdResolver,
  compileSchema,
  Container,
  type GatewayExecutor,
  ShenbiPage,
  type NestedModuleInvoker,
  type RuntimeActionDebugEvent,
  usePageRuntime,
  useDesignRuntime,
} from '@shenbi/engine';
import { usePageDebugStore } from '@shenbi/editor-ui';
import { installMockFetch } from '../mock/mock-fetch';
import { AntdSchemaIcon } from './AntdSchemaIcon';

const resolver = antdResolver(antd);
resolver.register('Container', Container);
resolver.register('Icon', AntdSchemaIcon);

const OriginalForm = antd.Form;
const OriginalSelect = antd.Select;
const noMotionTheme = { token: { motion: false } };
const SafeForm = forwardRef(function SafeForm(props: any, ref: any) {
  return (
    <antd.ConfigProvider theme={noMotionTheme}>
      <OriginalForm {...props} ref={ref} />
    </antd.ConfigProvider>
  );
});
const SafeSelect = forwardRef(function SafeSelect(props: any, ref: any) {
  const nextProps = { ...props };
  const mode = nextProps.mode;
  if ((mode === 'multiple' || mode === 'tags') && !Array.isArray(nextProps.value)) {
    if (nextProps.value == null || nextProps.value === '') {
      nextProps.value = [];
    } else {
      nextProps.value = [nextProps.value];
    }
  }
  return <OriginalSelect {...nextProps} ref={ref} />;
});
Object.assign(SafeForm, OriginalForm);
Object.assign(SafeSelect, OriginalSelect);
resolver.register('Form', SafeForm as any);
resolver.register('Select', SafeSelect as any);

// Ant Design Charts
resolver.register('Chart.Line', Line);
resolver.register('Chart.Column', Column);
resolver.register('Chart.Bar', Bar);
resolver.register('Chart.Area', Area);
resolver.register('Chart.Pie', Pie);
resolver.register('Chart.Gauge', Gauge);

export interface ScenarioRuntimeViewProps {
  schema: PageSchema;
  gatewayLoader?: (fileId: string) => Promise<Record<string, unknown>>;
  gatewayExecutor?: GatewayExecutor;
  fileLoader?: (fileId: string) => Promise<PageSchema>;
  fileId?: string;
  debugActive?: boolean;
  debugRunEpoch?: number;
  activeSubviewTreeId?: string;
  forcedOpenDialogId?: string;
  mockParams?: Record<string, unknown>;
  /** 编辑画布模式：使用惰性 runtime，不执行副作用 */
  designMode?: boolean;
}

export function ScenarioRuntimeView({
  schema,
  gatewayLoader,
  gatewayExecutor,
  fileLoader,
  fileId,
  debugActive = false,
  activeSubviewTreeId,
  forcedOpenDialogId,
  mockParams,
  designMode = false,
}: ScenarioRuntimeViewProps) {
  const runtimeFileId = fileId ?? schema.id ?? 'page-runtime';
  const [pageRoot, setPageRoot] = useState<HTMLElement | null>(null);
  const nestedModuleRegistryRef = useRef(new Map<string, NestedModuleInvoker>());
  const recordActionEvent = usePageDebugStore((state) => state.recordActionEvent);
  const createActionDebugController = usePageDebugStore(
    (state) => state.createActionDebugController,
  );
  const bindRuntime = usePageDebugStore((state) => state.bindRuntime);
  const unbindRuntime = usePageDebugStore((state) => state.unbindRuntime);
  const updateRuntimeSnapshot = usePageDebugStore((state) => state.updateRuntimeSnapshot);
  const supportsScopedMessage = typeof antd.message.useMessage === 'function';
  const supportsScopedNotification = typeof antd.notification.useNotification === 'function';
  const [messageApi, messageContextHolder] = supportsScopedMessage
    ? antd.message.useMessage()
    : [antd.message, null];
  const [notificationApi, notificationContextHolder] = supportsScopedNotification
    ? antd.notification.useNotification()
    : [antd.notification, null];

  useEffect(() => {
    const isTest = process.env.NODE_ENV === 'test';
    const controller = installMockFetch({
      minDelayMs: isTest ? 0 : 200,
      maxDelayMs: isTest ? 0 : 500,
    });
    return () => {
      controller.restore();
    };
  }, []);

  const getPopupContainer = useCallback(
    (triggerNode?: HTMLElement) => {
      return (triggerNode?.ownerDocument?.body as HTMLElement) ?? pageRoot ?? document.body;
    },
    [pageRoot],
  );

  const handleRuntimeActionDebugEvent = useCallback(
    (event: RuntimeActionDebugEvent) => {
      if (!debugActive) {
        return;
      }
      recordActionEvent(runtimeFileId, event);
    },
    [debugActive, recordActionEvent, runtimeFileId],
  );
  const actionDebugController = useMemo(
    () => createActionDebugController(runtimeFileId),
    [createActionDebugController, runtimeFileId],
  );

  // ----- Runtime selection: design mode uses inert runtime -----
  const designRuntime = useDesignRuntime(schema);
  const fullRuntime = usePageRuntime(
    schema,
    designMode
      ? {}
      : {
          message: messageApi,
          notification: notificationApi,
          getPopupContainer,
          nestedModuleRegistry: nestedModuleRegistryRef.current,
          ...(debugActive
            ? {
                onActionDebugEvent: handleRuntimeActionDebugEvent,
                actionDebugController,
              }
            : {}),
          gatewayLoader,
          ...(gatewayExecutor ? { gatewayExecutor } : {}),
          ...(mockParams ? { params: mockParams } : {}),
        },
  );
  const runtime = designMode ? designRuntime : fullRuntime;
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;
  const schemaRef = useRef(schema);
  schemaRef.current = schema;

  const readRuntimeSnapshot = useCallback(
    () => ({
      state: runtimeRef.current.state,
      computed: runtimeRef.current.computed,
      dataSources: runtimeRef.current.dataSources,
    }),
    [],
  );
  const executeRuntimeActions = useCallback(
    (actions: ActionChain, eventData?: any, extraContext?: Record<string, any>) =>
      runtimeRef.current.executeActions(actions, eventData, extraContext),
    [],
  );
  const getRuntimeMethodNames = useCallback(() => Object.keys(schemaRef.current.methods ?? {}), []);

  useEffect(() => {
    if (!debugActive) {
      return;
    }
    bindRuntime(runtimeFileId, {
      dispatch: runtimeRef.current.dispatch,
      readSnapshot: readRuntimeSnapshot,
      executeActions: executeRuntimeActions,
      getMethodNames: getRuntimeMethodNames,
    });
    return () => {
      unbindRuntime(runtimeFileId);
    };
  }, [
    bindRuntime,
    debugActive,
    runtimeFileId,
    unbindRuntime,
    readRuntimeSnapshot,
    executeRuntimeActions,
    getRuntimeMethodNames,
  ]);

  useEffect(() => {
    if (!debugActive) {
      return;
    }
    updateRuntimeSnapshot(runtimeFileId, {
      state: runtime.state,
      computed: runtime.computed,
      dataSources: runtime.dataSources,
    });
  }, [
    debugActive,
    runtime.computed,
    runtime.dataSources,
    runtime.state,
    runtimeFileId,
    updateRuntimeSnapshot,
  ]);

  const compiledBody = useMemo(() => compileSchema(schema.body, resolver), [schema]);
  const compiledDialogs = useMemo(
    () => (schema.dialogs ? compileSchema(schema.dialogs, resolver) : undefined),
    [schema],
  );

  return (
    <antd.ConfigProvider getPopupContainer={getPopupContainer} theme={noMotionTheme}>
      {/* App 根节点随内容增高；给 Modal/Drawer 等浮层提供稳定 min 高度，避免 iframe 内百分比链断裂 */}
      <antd.App style={{ minHeight: '100vh', width: '100%' }}>
        {messageContextHolder}
        {notificationContextHolder}
        <ShenbiPage
          schema={schema}
          resolver={resolver}
          runtime={runtime}
          compiledBody={compiledBody}
          compiledDialogs={compiledDialogs as any}
          onRootReady={setPageRoot}
          mode={designMode ? 'design' : 'runtime'}
          nestedModuleRegistry={nestedModuleRegistryRef.current}
          {...(fileLoader ? { fileLoader } : {})}
          {...(gatewayLoader ? { gatewayLoader } : {})}
          {...(gatewayExecutor ? { gatewayExecutor } : {})}
          {...(activeSubviewTreeId ? { activeSubviewTreeId } : {})}
          {...(forcedOpenDialogId ? { forcedOpenDialogId } : {})}
        />
      </antd.App>
    </antd.ConfigProvider>
  );
}
