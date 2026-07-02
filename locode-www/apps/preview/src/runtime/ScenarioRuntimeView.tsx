import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import * as antd from 'antd';
import * as antdMobile from 'antd-mobile';
import type { UploadFile, UploadProps } from 'antd';
import { Line, Column, Bar, Area, Pie, Gauge } from '@ant-design/charts';
import { Bubble, Sender, XProvider } from '@ant-design/x';
import type { BubbleItemType } from '@ant-design/x';
import {
  mobileBuiltinContracts,
  resolvePageSchemaSurface,
  type ActionChain,
  type PageSchema,
  type PageSurface,
} from '@shenbi/schema';
import {
  antdResolver,
  compileSchema,
  Container,
  createResolver,
  type GatewayExecutor,
  ShenbiPage,
  type NestedModuleInvoker,
  type RuntimeActionDebugEvent,
  usePageRuntime,
  useDesignRuntime,
} from '@shenbi/engine';
import { usePageDebugStore } from '@shenbi/editor-ui';
import { installMockFetch } from '../mock/mock-fetch';
import { normalizeAntdTableProps } from './antdTableProps';
import { AntdSchemaIcon } from './AntdSchemaIcon';

const pageResolver = antdResolver(antd);
pageResolver.register('Container', Container);
pageResolver.register('Icon', AntdSchemaIcon);
pageResolver.register('AgentBubble', AgentBubblePreview);
pageResolver.register('FileUpload', FileUploadPreview);

const OriginalForm = antd.Form;
const OriginalModal = antd.Modal;
const OriginalDrawer = antd.Drawer;
const OriginalSelect = antd.Select;
const OriginalTable = antd.Table;
const noMotionTheme = { token: { motion: false } };

function isRecord(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function AgentBubblePreview(props: {
  title?: string;
  welcomeMessage?: string;
  displayMode?: 'floating' | 'inline';
  placeholder?: string;
  width?: number;
  height?: number;
}) {
  const title = props.title ?? 'AI 助手';
  const welcomeMessage = props.welcomeMessage ?? '您好，请问有什么可以帮您？';
  const displayMode = props.displayMode ?? 'floating';
  const placeholder = props.placeholder ?? '输入问题，Shift + Enter 换行';
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<BubbleItemType[]>(() =>
    welcomeMessage
      ? [
          {
            key: 'welcome',
            role: 'ai',
            content: welcomeMessage,
          },
        ]
      : [],
  );
  const handleSubmit = useCallback((message: string) => {
    const text = message.trim();
    if (!text) {
      return;
    }
    setInput('');
    setMessages((items) => [
      ...items,
      { key: `user-${items.length}`, role: 'user', content: text },
      {
        key: `preview-${items.length}`,
        role: 'ai',
        content: '这是编辑器画布预览，真实 Agent 对话请在应用运行态中测试。',
      },
    ]);
  }, []);
  const content = (
    <XProvider>
      <antd.Card
        size="small"
        title={title}
        style={{
          width: props.width ?? 360,
          maxWidth: '100%',
          height: Math.min(props.height ?? 360, 520),
          display: 'flex',
          flexDirection: 'column',
        }}
        styles={{
          body: {
            flex: 1,
            minHeight: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          },
        }}
      >
        <Bubble.List
          autoScroll
          items={messages}
          role={{
            user: { placement: 'end', variant: 'filled' },
            ai: { placement: 'start', variant: 'outlined' },
          }}
          style={{ flex: 1, minHeight: 0, padding: 16 }}
        />
        <div style={{ borderTop: '1px solid rgba(5, 5, 5, 0.08)', padding: 12 }}>
          <Sender
            value={input}
            placeholder={placeholder}
            submitType="enter"
            onChange={setInput}
            onSubmit={handleSubmit}
          />
        </div>
      </antd.Card>
    </XProvider>
  );

  if (displayMode === 'inline') {
    return content;
  }

  return (
    <div style={{ position: 'relative', minHeight: 96 }}>
      <antd.Button shape="circle" type="primary" aria-label="AI 助手预览">
        AI
      </antd.Button>
    </div>
  );
}

interface FileUploadPreviewProps extends Omit<UploadProps, 'value' | 'onChange' | 'fileList'> {
  value?: string | string[] | undefined;
  defaultValue?: string | string[] | undefined;
  onChange?: ((value: string | string[]) => void) | undefined;
  buttonText?: ReactNode;
}

function toValueList(value: string | string[] | undefined): string[] {
  if (!value) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  const normalized = String(value).trim();
  return normalized ? [normalized] : [];
}

function createPreviewUploadFile(fileId: string): UploadFile {
  return {
    uid: fileId,
    name: fileId,
    status: 'done',
  };
}

function FileUploadPreview({
  value,
  defaultValue,
  onChange,
  buttonText = '上传',
  multiple = false,
  maxCount,
  disabled = false,
  children,
  ...uploadProps
}: FileUploadPreviewProps) {
  const currentValue = value ?? defaultValue;
  const resolvedMaxCount = maxCount ?? (multiple ? undefined : 1);
  const valueKey = useMemo(() => toValueList(currentValue).join('\u0001'), [currentValue]);
  const [fileList, setFileList] = useState<UploadFile[]>(() =>
    toValueList(currentValue).map(createPreviewUploadFile),
  );

  useEffect(() => {
    setFileList(toValueList(currentValue).map(createPreviewUploadFile));
  }, [valueKey, currentValue]);

  const emitValue = useCallback(
    (nextList: UploadFile[]) => {
      const ids = nextList.map((file) => String(file.uid)).filter(Boolean);
      const shouldEmitArray = Array.isArray(currentValue) || multiple || resolvedMaxCount !== 1;
      onChange?.(shouldEmitArray ? ids : (ids[0] ?? ''));
    },
    [currentValue, multiple, onChange, resolvedMaxCount],
  );

  const handleUploadChange = useCallback<NonNullable<UploadProps['onChange']>>(
    ({ fileList: nextList }) => {
      const normalizedList = nextList.map((file) => ({
        ...file,
        status: file.status ?? 'done',
      }));
      setFileList(normalizedList);
      emitValue(normalizedList);
    },
    [emitValue],
  );

  const handleCustomRequest = useCallback<NonNullable<UploadProps['customRequest']>>(
    ({ file, onSuccess }) => {
      const payload = {
        fileId:
          typeof file === 'object' && file && 'name' in file
            ? String((file as { name?: unknown }).name)
            : String(file),
      };
      window.setTimeout(() => {
        onSuccess?.(payload);
      }, 0);
    },
    [],
  );

  const normalizedUploadProps: UploadProps = {
    ...uploadProps,
    customRequest: handleCustomRequest,
    disabled,
    fileList,
    multiple,
    onChange: handleUploadChange,
    ...(resolvedMaxCount !== undefined ? { maxCount: resolvedMaxCount } : {}),
  };

  return (
    <antd.Upload {...normalizedUploadProps}>
      {children ?? <antd.Button disabled={disabled}>{buttonText}</antd.Button>}
    </antd.Upload>
  );
}

function mergeStyleSlot(styles: unknown, slot: string, styleValue: unknown): Record<string, any> {
  const nextStyles = isRecord(styles) ? { ...styles } : {};
  nextStyles[slot] = {
    ...(isRecord(nextStyles[slot]) ? nextStyles[slot] : {}),
    ...(isRecord(styleValue) ? styleValue : {}),
  };
  return nextStyles;
}

function normalizeAntd6ModalProps(props: any): any {
  if (!antd.version?.startsWith('6.')) {
    return props;
  }

  const nextProps = { ...props };
  if ('bodyStyle' in nextProps) {
    nextProps.styles = mergeStyleSlot(nextProps.styles, 'body', nextProps.bodyStyle);
    delete nextProps.bodyStyle;
  }
  if ('maskStyle' in nextProps) {
    nextProps.styles = mergeStyleSlot(nextProps.styles, 'mask', nextProps.maskStyle);
    delete nextProps.maskStyle;
  }
  if ('destroyOnClose' in nextProps) {
    nextProps.destroyOnHidden = nextProps.destroyOnHidden ?? nextProps.destroyOnClose;
    delete nextProps.destroyOnClose;
  }
  if ('maskClosable' in nextProps) {
    const maskConfig = isRecord(nextProps.mask)
      ? { ...nextProps.mask }
      : typeof nextProps.mask === 'boolean'
        ? { enabled: nextProps.mask }
        : {};
    nextProps.mask = {
      ...maskConfig,
      closable: maskConfig.closable ?? nextProps.maskClosable,
    };
    delete nextProps.maskClosable;
  }
  if ('autoFocusButton' in nextProps) {
    nextProps.focusable = {
      ...(isRecord(nextProps.focusable) ? nextProps.focusable : {}),
      autoFocusButton: nextProps.autoFocusButton,
    };
    delete nextProps.autoFocusButton;
  }
  if ('focusTriggerAfterClose' in nextProps) {
    nextProps.focusable = {
      ...(isRecord(nextProps.focusable) ? nextProps.focusable : {}),
      focusTriggerAfterClose: nextProps.focusTriggerAfterClose,
    };
    delete nextProps.focusTriggerAfterClose;
  }
  return nextProps;
}

function normalizeAntd6DrawerProps(props: any): any {
  if (!antd.version?.startsWith('6.')) {
    return props;
  }

  const nextProps = { ...props };
  const stylePropMap: Record<string, string> = {
    headerStyle: 'header',
    bodyStyle: 'body',
    footerStyle: 'footer',
    contentWrapperStyle: 'wrapper',
    maskStyle: 'mask',
    drawerStyle: 'section',
  };
  Object.entries(stylePropMap).forEach(([deprecatedProp, slot]) => {
    if (deprecatedProp in nextProps) {
      nextProps.styles = mergeStyleSlot(nextProps.styles, slot, nextProps[deprecatedProp]);
      delete nextProps[deprecatedProp];
    }
  });

  if ('destroyInactivePanel' in nextProps) {
    nextProps.destroyOnHidden = nextProps.destroyOnHidden ?? nextProps.destroyInactivePanel;
    delete nextProps.destroyInactivePanel;
  }
  if ('destroyOnClose' in nextProps) {
    nextProps.destroyOnHidden = nextProps.destroyOnHidden ?? nextProps.destroyOnClose;
    delete nextProps.destroyOnClose;
  }
  if ('maskClosable' in nextProps) {
    const maskConfig = isRecord(nextProps.mask)
      ? { ...nextProps.mask }
      : typeof nextProps.mask === 'boolean'
        ? { enabled: nextProps.mask }
        : {};
    nextProps.mask = {
      ...maskConfig,
      closable: maskConfig.closable ?? nextProps.maskClosable,
    };
    delete nextProps.maskClosable;
  }
  if (nextProps.size === undefined && ('width' in nextProps || 'height' in nextProps)) {
    nextProps.size =
      nextProps.placement === 'top' || nextProps.placement === 'bottom'
        ? (nextProps.height ?? nextProps.width)
        : (nextProps.width ?? nextProps.height);
  }
  delete nextProps.width;
  delete nextProps.height;

  if (isRecord(nextProps.styles) && 'content' in nextProps.styles) {
    nextProps.styles = {
      ...nextProps.styles,
      section: {
        ...(isRecord(nextProps.styles.section) ? nextProps.styles.section : {}),
        ...(isRecord(nextProps.styles.content) ? nextProps.styles.content : {}),
      },
    };
    delete nextProps.styles.content;
  }
  if (isRecord(nextProps.classNames) && 'content' in nextProps.classNames) {
    nextProps.classNames = {
      ...nextProps.classNames,
      section: nextProps.classNames.section ?? nextProps.classNames.content,
    };
    delete nextProps.classNames.content;
  }
  return nextProps;
}

const SafeForm = forwardRef(function SafeForm(props: any, ref: any) {
  return (
    <antd.ConfigProvider theme={noMotionTheme}>
      <OriginalForm {...props} ref={ref} />
    </antd.ConfigProvider>
  );
});
const SafeModal = forwardRef(function SafeModal(props: any, ref: any) {
  return <OriginalModal {...normalizeAntd6ModalProps(props)} ref={ref} />;
});
const SafeDrawer = forwardRef(function SafeDrawer(props: any, ref: any) {
  return <OriginalDrawer {...normalizeAntd6DrawerProps(props)} ref={ref} />;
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
const SafeTable = forwardRef(function SafeTable(props: any, ref: any) {
  return <OriginalTable {...normalizeAntdTableProps(props)} ref={ref} />;
});
Object.assign(SafeForm, OriginalForm);
Object.assign(SafeModal, OriginalModal);
Object.assign(SafeDrawer, OriginalDrawer);
Object.assign(SafeSelect, OriginalSelect);
Object.assign(SafeTable, OriginalTable);
pageResolver.register('Form', SafeForm as any);
pageResolver.register('Modal', SafeModal as any);
pageResolver.register('Drawer', SafeDrawer as any);
pageResolver.register('Select', SafeSelect as any);
pageResolver.register('Table', SafeTable as any);

// Ant Design Charts
pageResolver.register('Chart.Line', Line);
pageResolver.register('Chart.Column', Column);
pageResolver.register('Chart.Bar', Bar);
pageResolver.register('Chart.Area', Area);
pageResolver.register('Chart.Pie', Pie);
pageResolver.register('Chart.Gauge', Gauge);

function resolveDotPath(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (!current || (typeof current !== 'object' && typeof current !== 'function')) {
      return undefined;
    }
    return (current as Record<string, unknown>)[key];
  }, source);
}

function createAntdMobileResolver() {
  const mobileResolver = createResolver();
  for (const contract of mobileBuiltinContracts) {
    if (!contract.runtimeType?.startsWith('antdMobile.')) {
      continue;
    }
    const runtimeComponent = resolveDotPath(
      antdMobile as Record<string, unknown>,
      contract.runtimeType.slice('antdMobile.'.length),
    );
    if (typeof runtimeComponent === 'function' || typeof runtimeComponent === 'object') {
      mobileResolver.register(contract.componentType, runtimeComponent as any);
    }
  }
  mobileResolver.register('Container', Container);
  mobileResolver.register('Icon', AntdSchemaIcon);
  mobileResolver.register('Toast', () => null);
  return mobileResolver;
}

const mobileResolver = createAntdMobileResolver();

export interface ScenarioRuntimeViewProps {
  schema: PageSchema;
  surface?: PageSurface | undefined;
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
  surface,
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

  const runtimeSurface = resolvePageSchemaSurface(schema, surface);
  const resolver = runtimeSurface === 'mobile' ? mobileResolver : pageResolver;
  const compiledBody = useMemo(() => compileSchema(schema.body, resolver), [schema, resolver]);
  const compiledDialogs = useMemo(
    () => (schema.dialogs ? compileSchema(schema.dialogs, resolver) : undefined),
    [schema, resolver],
  );
  const isContentViewport = schema.viewport?.mode === 'content';
  const appStyle = isContentViewport
    ? { minHeight: 0, width: '100%' }
    : designMode
      ? { height: '100%', minHeight: '100%', width: '100%' }
      : { minHeight: '100vh', width: '100%' };

  const pageElement = (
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
  );

  return (
    <antd.ConfigProvider getPopupContainer={getPopupContainer} theme={noMotionTheme}>
      {/* 固定画布保留百分比高度链；内容画布交给 iframe 按实际内容测量。 */}
      <antd.App style={appStyle}>
        {messageContextHolder}
        {notificationContextHolder}
        {runtimeSurface === 'mobile' ? (
          <antdMobile.ConfigProvider>{pageElement}</antdMobile.ConfigProvider>
        ) : (
          pageElement
        )}
      </antd.App>
    </antd.ConfigProvider>
  );
}
