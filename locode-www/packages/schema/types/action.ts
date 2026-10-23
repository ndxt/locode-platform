import type { PropValue } from './expression';

export interface RefreshTabsAction {
  type: 'refreshTabs';
  target?: PropValue;
}

export type GatewayHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';
export type FetchHttpMethod = GatewayHttpMethod | 'PATCH';

export interface BaseAction {
  type: string;
}

export interface SetStateAction extends BaseAction {
  type: 'setState';
  key: string;
  value: PropValue;
}

export interface CallMethodAction extends BaseAction {
  type: 'callMethod';
  /** 当前页面 methods 中的方法名 */
  name: string;
  params?: Record<string, PropValue>;
}

/** 在嵌套 Model 子页面运行时上调用方法（通过 moduleNodeId 解析 nestedModuleRegistry） */
export interface CallModuleMethodAction extends BaseAction {
  type: 'callModuleMethod';
  /** Model 组件节点 id（与画布 data-shenbi-node-id 一致） */
  moduleNodeId: string;
  /** 子页面 methods 中的方法名 */
  name: string;
  params?: Record<string, PropValue>;
}

export interface FetchAction extends BaseAction {
  type: 'fetch';
  datasource?: string;
  method?: FetchHttpMethod;
  url?: PropValue;
  headers?: Record<string, PropValue>;
  params?: Record<string, PropValue>;
  data?: PropValue;
  onSuccess?: ActionChain;
  onError?: ActionChain;
  onFinally?: ActionChain;
}

export interface NavigateAction extends BaseAction {
  type: 'navigate';
  to?: PropValue;
  replace?: boolean;
  back?: boolean;
  /**
   * Optional payload delivered to cached mobile parent pages when navigating back.
   * Plain back actions omit this so parent pages can preserve local state without refreshing.
   */
  result?: PropValue;
}

export interface MessageAction extends BaseAction {
  type: 'message';
  level?: 'info' | 'success' | 'warning' | 'error' | 'loading';
  content: PropValue;
}

export interface NotificationAction extends BaseAction {
  type: 'notification';
  level?: 'info' | 'success' | 'warning' | 'error';
  message: PropValue;
  description?: PropValue;
}

export interface ConfirmAction extends BaseAction {
  type: 'confirm';
  confirmType?: 'confirm' | 'info' | 'success' | 'warning' | 'error';
  centered?: boolean;
  title: PropValue;
  content?: PropValue;
  onOk?: ActionChain;
  onCancel?: ActionChain;
}

export interface ModalAction extends BaseAction {
  type: 'modal';
  id: string;
  open: boolean;
  payload?: PropValue;
}

export interface DrawerAction extends BaseAction {
  type: 'drawer';
  id: string;
  open: boolean;
  payload?: PropValue;
}

export interface ValidateAction extends BaseAction {
  type: 'validate';
  formRef: string;
  onSuccess?: ActionChain;
  onError?: ActionChain;
}

export interface ResetFormAction extends BaseAction {
  type: 'resetForm';
  formRef: string;
  fields?: string[];
}

export interface ConditionAction extends BaseAction {
  type: 'condition';
  if: PropValue;
  then?: ActionChain;
  else?: ActionChain;
}

export interface LoopAction extends BaseAction {
  type: 'loop';
  data: PropValue;
  itemKey?: string;
  indexKey?: string;
  body: ActionChain;
}

export interface ScriptAction extends BaseAction {
  type: 'script';
  code: string;
}

export interface CopyAction extends BaseAction {
  type: 'copy';
  text: PropValue;
}

export interface DebounceAction extends BaseAction {
  type: 'debounce';
  wait: number;
  body: ActionChain;
}

export interface ThrottleAction extends BaseAction {
  type: 'throttle';
  wait: number;
  body: ActionChain;
}

export interface BatchAction extends BaseAction {
  type: 'batch';
  actions: ActionChain;
}

export interface EmitAction extends BaseAction {
  type: 'emit';
  event: string;
  payload?: PropValue;
}

export interface CallPropAction extends BaseAction {
  type: 'callProp';
  name: string;
  args?: PropValue[];
}

export interface SetQueryAction extends BaseAction {
  type: 'setQuery';
  query: Record<string, PropValue>;
}

export interface DownloadAction extends BaseAction {
  type: 'download';
  url: PropValue;
  filename?: PropValue;
}

export interface DownloadGatewayAction extends BaseAction {
  type: 'downloadGateway';
  /** HTTP method used when invoking the Gateway file */
  method?: GatewayHttpMethod;
  /** Gateway file ID to invoke */
  gatewayFileId: PropValue;
  /** Request query parameters */
  params?: Record<string, PropValue>;
  /** Request body, sent only for POST/PUT */
  data?: PropValue;
  /** Suggested download filename */
  filename?: PropValue;
  onSuccess?: ActionChain;
  onError?: ActionChain;
  onFinally?: ActionChain;
}

export interface CallGatewayAction extends BaseAction {
  type: 'callGateway';
  /** HTTP method used when invoking the Gateway file */
  method?: GatewayHttpMethod;
  /** Gateway file ID to invoke */
  gatewayFileId: PropValue;
  /** Request query parameters */
  params?: Record<string, PropValue>;
  /** Request body, sent only for POST/PUT */
  data?: PropValue;
  onSuccess?: ActionChain;
  onError?: ActionChain;
  onFinally?: ActionChain;
}

// ---------------------------------------------------------------------------
// P0 New Action Types
// ---------------------------------------------------------------------------

export interface DelayAction extends BaseAction {
  type: 'delay';
  /** Milliseconds to wait */
  wait: number;
}

export interface TryCatchAction extends BaseAction {
  type: 'tryCatch';
  /** Actions to attempt */
  body: ActionChain;
  /** Actions to run on error */
  catch?: ActionChain;
  /** Actions to always run after body/catch */
  finally?: ActionChain;
}

export interface ThrowAction extends BaseAction {
  type: 'throw';
  /** Error message to throw */
  message: PropValue;
}

export interface SetFormFieldAction extends BaseAction {
  type: 'setFormField';
  /** Form ref name */
  formRef: string;
  /** Field name to set */
  field: string;
  /** New value for the field */
  value: PropValue;
}

export interface OpenUrlAction extends BaseAction {
  type: 'openUrl';
  /** URL to open */
  url: PropValue;
  /** Whether to open in a new tab/window (default: true) */
  newTab?: boolean;
}

export type Action =
  | SetStateAction
  | CallMethodAction
  | CallModuleMethodAction
  | FetchAction
  | NavigateAction
  | RefreshTabsAction
  | MessageAction
  | NotificationAction
  | ConfirmAction
  | ModalAction
  | DrawerAction
  | ValidateAction
  | ResetFormAction
  | ConditionAction
  | LoopAction
  | ScriptAction
  | CopyAction
  | DebounceAction
  | ThrottleAction
  | BatchAction
  | EmitAction
  | CallPropAction
  | SetQueryAction
  | DownloadAction
  | DownloadGatewayAction
  | CallGatewayAction
  | DelayAction
  | TryCatchAction
  | ThrowAction
  | SetFormFieldAction
  | OpenUrlAction;

export type ActionChain = Action[];
