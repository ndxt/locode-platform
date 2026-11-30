/* eslint-disable @typescript-eslint/no-explicit-any */

import type { AssistantPageInstance } from '../runtime/assistant-page';
import type { ComponentType } from 'react';
import type {
  ActionChain,
  EventMetaDef,
  ExpressionContext,
  FormRule,
  PageSchema,
  RuntimeWorkspaceAdapter,
  SchemaNode,
} from '@shenbi/schema';
import type { GatewayRequest } from '../gateway/types';
import type { RuntimeFetcher, RuntimeRequestContext } from '../runtime/access-error';

export interface CompiledExpression {
  fn: (ctx: ExpressionContext) => any;
  deps: string[];
  raw: string;
}

export interface CompiledColumn {
  config: Record<string, any>;
  dynamicConfig?: Record<string, CompiledExpression>;
  compiledRender?: CompiledNode;
  renderParams?: string[];
  compiledEditRender?: CompiledNode;
  editRenderParams?: string[];
  ifFn?: CompiledExpression;
  editRules?: FormRule[];
}

export interface CompiledLoop {
  dataFn: CompiledExpression;
  itemKey: string;
  indexKey: string;
  keyFn: CompiledExpression;
  body: CompiledNode;
}

export interface CompiledNode {
  id?: string;
  Component: ComponentType<any> | string | null;
  componentType: string;
  staticProps: Record<string, any>;
  dynamicProps: Record<string, CompiledExpression>;
  compiledPropNodes?: Record<string, CompiledNode | CompiledNode[]>;
  ifFn?: CompiledExpression;
  showFn?: CompiledExpression;
  childrenFn?: CompiledExpression;
  compiledChildren?: CompiledNode[];
  compiledSlots?: Record<string, CompiledNode | CompiledNode[]>;
  compiledColumns?: CompiledColumn[];
  loop?: CompiledLoop;
  events?: Record<string, ActionChain>;
  eventMeta?: EventMetaDef;
  style?: Record<string, any> | CompiledExpression;
  className?: string | CompiledExpression;
  permission?: string;
  errorBoundary?: { fallback: CompiledNode };
  allDeps: string[];
  __raw?: SchemaNode;
}

export type StateAction =
  | { type: 'SET'; key: string; value: any }
  | { type: 'MERGE'; data: Record<string, any> }
  | { type: 'RESET'; initial: Record<string, any> };

/** 嵌套 Model 子页面向宿主页登记，供 callModuleMethod 转发调用 */
export interface NestedModuleInvoker {
  invokeMethod: (name: string, params?: Record<string, unknown>) => Promise<void>;
}

export interface PageRuntime {
  assistantPage?: AssistantPageInstance | undefined;
  onAssistantFormEdit?: ((id: string) => void) | undefined;
  readonly applicationId?: string | undefined;
  workspaceActive?: boolean | undefined;
  workspace?: RuntimeWorkspaceAdapter | undefined;
  /** Host HTTP adapter inherited by nested Model runtimes. */
  fetcher?: RuntimeFetcher | undefined;
  state: Record<string, any>;
  dispatch: (action: StateAction) => void;
  executeActions: (
    actions: ActionChain,
    eventData?: any,
    extraContext?: Record<string, any>,
  ) => Promise<void>;
  getContext: (extra?: Partial<ExpressionContext>) => ExpressionContext;
  computed: Record<string, any>;
  dataSources: Record<string, any>;
  dialogPayloads: Record<string, any>;
  registerRef: (id: string, ref: any) => void;
}

export interface ComponentResolver {
  resolve(componentType: string): ComponentType<any> | string | null;
  register(componentType: string, component: ComponentType<any>): void;
  registerAll(map: Record<string, ComponentType<any>>): void;
  has(componentType: string): boolean;
}

export type ShenbiRenderMode = 'design' | 'runtime';

export type GatewayExecuteRequest = GatewayRequest;

export interface GatewayExecuteResult {
  status: number;
  data: unknown;
  logs: unknown[];
  duration?: number;
  error?: unknown;
}

export type GatewayExecutor = (
  fileId: string,
  request: GatewayExecuteRequest,
) => Promise<GatewayExecuteResult>;

export interface GatewayDownloadResult {
  url: string;
  filename?: string | undefined;
  status?: number | undefined;
}

export type GatewayDownloader = (
  fileId: string,
  request: GatewayExecuteRequest & { filename?: string | undefined },
) => Promise<GatewayDownloadResult>;

export interface RuntimeMessageAdapter {
  info?: (content: any) => void;
  success?: (content: any) => void;
  warning?: (content: any) => void;
  error?: (content: any) => void;
  loading?: (content: any) => void;
}

export interface RuntimeNotificationAdapter {
  info?: (config: any) => void;
  success?: (config: any) => void;
  warning?: (config: any) => void;
  error?: (config: any) => void;
}

export type RuntimeConfirmAdapter = (config: any) => void;

export interface RuntimeRouterAdapter {
  getLocation?: () => { pathname: string; search: string; hash: string };
  replaceQuery?: (search: string) => void;
  push?: (to: any) => void | Promise<void>;
  replace?: (to: any) => void | Promise<void>;
  back?: (result?: any) => void | Promise<void>;
  setQuery?: (query: Record<string, any>) => void | Promise<void>;
}

export interface ShenbiContextValue {
  /** Ancestor file IDs for bounded nested Model rendering. */
  modelFileChain?: readonly string[];
  runtime: PageRuntime;
  resolver: ComponentResolver;
  /**
   * 渲染模式：
   * - `'runtime'`（默认）: 完整运行时，执行生命周期/watchers/datasources/events
   * - `'design'`: 编辑画布，跳过副作用，组件只渲染结构骨架
   */
  mode: ShenbiRenderMode;
  /** 返回页面根容器 DOM 节点，用于将浮层（Modal/Drawer/confirm）挂载到页面容器而非 body */
  getPopupContainer?: () => HTMLElement;
  /** Runtime message adapter supplied by host applications; nested Model pages inherit it. */
  message?: RuntimeMessageAdapter;
  /** Runtime notification adapter supplied by host applications; nested Model pages inherit it. */
  notification?: RuntimeNotificationAdapter;
  /** Runtime confirm adapter supplied by host applications; nested Model pages inherit it. */
  confirm?: RuntimeConfirmAdapter | undefined;
  /** Runtime router adapter supplied by host applications; nested Model pages inherit it. */
  router?: RuntimeRouterAdapter | undefined;
  /** 加载子页面 Schema 的加载器，由宿主环境（如编辑器或预览桌面）提供 */
  fileLoader?:
    | ((fileId: string, context?: RuntimeRequestContext) => Promise<PageSchema>)
    | undefined;
  /** 加载 Gateway 文档的加载器，嵌套页面（Model）需继承此配置以支持 callGateway 动作 */
  gatewayLoader?: ((fileId: string) => Promise<Record<string, unknown>>) | undefined;
  /** 执行 Gateway 文件的执行器，宿主可接到后端 /dde/runDraft|run 接口 */
  gatewayExecutor?: GatewayExecutor | undefined;
  /** 下载 Gateway 文件返回的文件流，宿主需处理鉴权并返回 object URL */
  gatewayDownloader?: GatewayDownloader | undefined;
  /**
   * 当前页面内嵌套 Model 实例登记（key = 节点 id），供动作 callModuleMethod 解析。
   * 由 ShenbiPage 注入，Model 子页面挂载时写入。
   */
  nestedModuleRegistry?: Map<string, NestedModuleInvoker> | undefined;
}
