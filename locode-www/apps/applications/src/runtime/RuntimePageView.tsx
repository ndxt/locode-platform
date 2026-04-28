import { forwardRef, useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App as AntdApp,
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  Col,
  ConfigProvider,
  DatePicker,
  Divider,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Layout,
  Modal,
  Popconfirm,
  Radio,
  Result,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
  notification,
} from 'antd';
import type { PageSchema } from '@shenbi/schema';
import {
  antdResolver,
  compileSchema,
  Container,
  PageEmbed,
  ShenbiPage,
  type GatewayExecutor,
  type NestedModuleInvoker,
  usePageRuntime,
} from '@shenbi/engine';

const runtimeAntdComponents = {
  Alert,
  App: AntdApp,
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Divider,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Layout,
  Modal,
  Popconfirm,
  Radio,
  Result,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
};

const resolver = antdResolver(runtimeAntdComponents);
resolver.register('Container', Container);
resolver.register('PageEmbed', PageEmbed);

const OriginalForm = Form;
const OriginalSelect = Select;
const noMotionTheme = { token: { motion: false } };

const SafeForm = forwardRef(function SafeForm(props: any, ref: any) {
  return (
    <ConfigProvider theme={noMotionTheme}>
      <OriginalForm {...props} ref={ref} />
    </ConfigProvider>
  );
});

const SafeSelect = forwardRef(function SafeSelect(props: any, ref: any) {
  const nextProps = { ...props };
  if ((nextProps.mode === 'multiple' || nextProps.mode === 'tags') && !Array.isArray(nextProps.value)) {
    nextProps.value = nextProps.value == null || nextProps.value === '' ? [] : [nextProps.value];
  }
  return <OriginalSelect {...nextProps} ref={ref} />;
});

Object.assign(SafeForm, OriginalForm);
Object.assign(SafeSelect, OriginalSelect);
resolver.register('Form', SafeForm as any);
resolver.register('Select', SafeSelect as any);

export interface RuntimePageViewProps {
  schema: PageSchema;
  fetcher: typeof fetch;
  gatewayExecutor: GatewayExecutor;
}

export function RuntimePageView({ schema, fetcher, gatewayExecutor }: RuntimePageViewProps) {
  const [pageRoot, setPageRoot] = useState<HTMLElement | null>(null);
  const nestedModuleRegistryRef = useRef(new Map<string, NestedModuleInvoker>());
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
    <ConfigProvider getPopupContainer={getPopupContainer} theme={noMotionTheme}>
      <AntdApp style={{ minHeight: '100vh', width: '100%' }}>
        {messageContextHolder}
        {notificationContextHolder}
        <ShenbiPage
          schema={schema}
          resolver={resolver}
          runtime={runtime}
          compiledBody={compiledBody}
          compiledDialogs={compiledDialogs as any}
          gatewayExecutor={gatewayExecutor}
          onRootReady={setPageRoot}
          mode="runtime"
          nestedModuleRegistry={nestedModuleRegistryRef.current}
        />
      </AntdApp>
    </ConfigProvider>
  );
}
