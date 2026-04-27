import type {
  ActionChain,
  ComponentContract,
  MethodDef,
  PageSchema,
  PropValue,
  SchemaNode,
  StateFieldDef,
} from '@shenbi/schema';
import type { EventAssistNavigateTarget } from '@shenbi/editor-plugin-api';

export type EventAssistCategory =
  | 'method'
  | 'dialog'
  | 'drawer'
  | 'data'
  | 'form'
  | 'navigation'
  | 'feedback';

export type EventAssistOpenTarget = 'subview' | 'openMethod' | 'closeMethod' | 'none';
export type EventAssistContentMode = 'empty' | 'model';
export type EventAssistOverlayMode = 'new' | 'existing';

export interface EventAssistContext {
  schema: PageSchema;
  selectedNode: SchemaNode;
  contract?: ComponentContract | undefined;
  eventName: string;
}

export interface EventAssistDraft {
  kind: 'direct' | 'overlay';
  assistId: string;
  overlayComponent?: 'Modal' | 'Drawer' | undefined;
  overlayMode?: EventAssistOverlayMode | undefined;
  existingOverlayId?: string | undefined;
  title?: string | undefined;
  nodeId?: string | undefined;
  openMethodName?: string | undefined;
  closeMethodName?: string | undefined;
  size?: string | undefined;
  contentMode?: EventAssistContentMode | undefined;
  modelFileId?: string | undefined;
  modelParams?: string | undefined;
  openTarget?: EventAssistOpenTarget | undefined;
}

export interface EventAssistValidationIssue {
  field: keyof EventAssistDraft | 'general';
  messageKey: string;
  messageParams?: Record<string, string | number> | undefined;
}

export interface EventAssistApplyResult {
  schemaPatch?: Partial<PageSchema> | undefined;
  propsPatch?: Record<string, unknown> | undefined;
  eventsPatch?: Record<string, unknown> | undefined;
  navigateTarget?: EventAssistNavigateTarget | undefined;
}

export interface EventAssist {
  id: string;
  category: EventAssistCategory;
  titleKey: string;
  titleParams?: Record<string, string | number> | undefined;
  descriptionKey: string;
  descriptionParams?: Record<string, string | number> | undefined;
  keywords: string[];
  requiresConfirm: boolean;
  defaultOpenTarget?: EventAssistOpenTarget | undefined;
  fields?: Array<keyof EventAssistDraft>;
  createDraft: () => EventAssistDraft;
  validateDraft: (draft: EventAssistDraft) => EventAssistValidationIssue[];
  apply: (draft: EventAssistDraft) => EventAssistApplyResult;
}

export interface EventAssistProvider {
  id: string;
  priority: number;
  getAssists: (context: EventAssistContext) => EventAssist[];
}

export class EventAssistRegistry {
  private readonly providers: EventAssistProvider[] = [];

  register(provider: EventAssistProvider): void {
    this.providers.push(provider);
    this.providers.sort((a, b) => b.priority - a.priority);
  }

  getAssists(context: EventAssistContext): EventAssist[] {
    const seen = new Set<string>();
    const assists: EventAssist[] = [];
    this.providers.forEach((provider) => {
      provider.getAssists(context).forEach((assist) => {
        if (seen.has(assist.id)) {
          return;
        }
        seen.add(assist.id);
        assists.push(assist);
      });
    });
    return assists;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function lowerFirst(value: string): string {
  return value ? `${value.charAt(0).toLowerCase()}${value.slice(1)}` : value;
}

function toPascalName(raw: unknown, fallback: string): string {
  const text = String(raw ?? '').trim();
  const parts = text.match(/[A-Za-z0-9]+/g) ?? [];
  const joined = parts.map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`).join('');
  const normalized = joined || fallback;
  return /^[0-9]/.test(normalized) ? `${fallback}${normalized}` : normalized;
}

function ensureUniqueName(baseName: string, existingNames: ReadonlySet<string>): string {
  if (!existingNames.has(baseName)) {
    return baseName;
  }
  let index = 2;
  let candidate = `${baseName}${index}`;
  while (existingNames.has(candidate)) {
    index += 1;
    candidate = `${baseName}${index}`;
  }
  return candidate;
}

function getNodeText(node: SchemaNode): string {
  if (typeof node.children === 'string' && node.children.trim()) {
    return node.children.trim();
  }
  const props = node.props ?? {};
  const label = props.label ?? props.title ?? props.text ?? props.name;
  return typeof label === 'string' ? label.trim() : '';
}

function getNodeBaseName(node: SchemaNode): string {
  return toPascalName(getNodeText(node) || node.id || node.component, node.component || 'Node');
}

function getMethodNames(schema: PageSchema): Set<string> {
  return new Set(Object.keys(schema.methods ?? {}));
}

function getStateNames(schema: PageSchema): Set<string> {
  return new Set(Object.keys(schema.state ?? {}));
}

function getDialogIds(schema: PageSchema): Set<string> {
  return new Set((schema.dialogs ?? []).map((dialog) => dialog.id).filter(Boolean) as string[]);
}

function findOverlayIndex(schema: PageSchema, id: string | undefined): number {
  if (!id) {
    return -1;
  }
  return (schema.dialogs ?? []).findIndex((dialog) => dialog.id === id);
}

function callMethodEventPatch(eventName: string, name: string, params?: Record<string, string>) {
  return {
    [eventName]: [
      {
        type: 'callMethod',
        name,
        ...(params ? { params } : {}),
      },
    ],
  };
}

function createMethodPatch(
  schema: PageSchema,
  name: string,
  method: MethodDef,
): Partial<PageSchema> {
  return {
    methods: {
      ...(schema.methods ?? {}),
      [name]: method,
    },
  };
}

function getOverlayLabel(node: SchemaNode): string {
  const props = node.props ?? {};
  const title = props.title;
  if (typeof title === 'string' && title.trim()) {
    return title.trim();
  }
  return node.id ?? node.component;
}

function findOverlays(schema: PageSchema, component: 'Modal' | 'Drawer'): SchemaNode[] {
  return (schema.dialogs ?? []).filter((dialog) => dialog.component === component && dialog.id);
}

function parseSizeValue(raw: string | undefined): string | number | undefined {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return undefined;
  }
  const numberValue = Number(trimmed);
  return Number.isNaN(numberValue) ? trimmed : numberValue;
}

export function parseEventAssistModelParams(raw: string | undefined): PropValue {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return {};
  }
  if (trimmed.startsWith('{{') && trimmed.endsWith('}}')) {
    return trimmed;
  }
  return JSON.parse(trimmed) as PropValue;
}

function getDraftText(draft: EventAssistDraft, key: keyof EventAssistDraft): string {
  const value = draft[key];
  return typeof value === 'string' ? value.trim() : '';
}

function validateIdentifier(
  issues: EventAssistValidationIssue[],
  field: keyof EventAssistDraft,
  value: string | undefined,
  existing: ReadonlySet<string>,
  current?: string | undefined,
) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) {
    issues.push({ field, messageKey: 'eventAssists.validation.required' });
    return;
  }
  if (existing.has(trimmed) && trimmed !== current) {
    issues.push({
      field,
      messageKey: 'eventAssists.validation.duplicated',
      messageParams: { name: trimmed },
    });
  }
}

function validateOverlayDraft(context: EventAssistContext, draft: EventAssistDraft) {
  const issues: EventAssistValidationIssue[] = [];
  const overlayMode = draft.overlayMode ?? 'new';
  validateIdentifier(
    issues,
    'openMethodName',
    draft.openMethodName,
    getMethodNames(context.schema),
  );

  if (overlayMode === 'existing') {
    if (!draft.existingOverlayId || findOverlayIndex(context.schema, draft.existingOverlayId) < 0) {
      issues.push({
        field: 'existingOverlayId',
        messageKey: 'eventAssists.validation.overlayRequired',
      });
    }
    return issues;
  }

  validateIdentifier(issues, 'nodeId', draft.nodeId, getDialogIds(context.schema));
  validateIdentifier(
    issues,
    'closeMethodName',
    draft.closeMethodName,
    getMethodNames(context.schema),
  );
  if (!getDraftText(draft, 'title')) {
    issues.push({ field: 'title', messageKey: 'eventAssists.validation.required' });
  }
  if ((draft.contentMode ?? 'empty') === 'model') {
    if (!getDraftText(draft, 'modelFileId')) {
      issues.push({
        field: 'modelFileId',
        messageKey: 'eventAssists.validation.modelFileRequired',
      });
    }
    try {
      parseEventAssistModelParams(draft.modelParams);
    } catch {
      issues.push({ field: 'modelParams', messageKey: 'eventAssists.validation.paramsInvalid' });
    }
  }
  return issues;
}

function createOverlayChildren(draft: EventAssistDraft): SchemaNode['children'] {
  if ((draft.contentMode ?? 'empty') !== 'model') {
    return [];
  }
  const nodeId = getDraftText(draft, 'nodeId');
  return {
    id: `${nodeId}Model`,
    component: 'Model',
    props: {
      fileId: getDraftText(draft, 'modelFileId'),
      params: parseEventAssistModelParams(draft.modelParams),
    },
  };
}

function createOverlayNode(draft: EventAssistDraft): SchemaNode {
  const component = draft.overlayComponent ?? 'Modal';
  const nodeId = getDraftText(draft, 'nodeId');
  const size = parseSizeValue(draft.size);
  return {
    id: nodeId,
    component,
    props: {
      title: getDraftText(draft, 'title'),
      ...(component === 'Drawer' && size !== undefined ? { width: size } : {}),
      ...(component === 'Modal' && size !== undefined ? { width: size } : {}),
    },
    events: {
      [component === 'Drawer' ? 'onClose' : 'onCancel']: [
        { type: 'callMethod', name: getDraftText(draft, 'closeMethodName') },
      ],
    },
    children: createOverlayChildren(draft),
  };
}

function resolveOverlayNavigateTarget(
  schema: PageSchema,
  draft: EventAssistDraft,
  overlayId: string,
): EventAssistNavigateTarget | undefined {
  const openTarget = draft.openTarget ?? 'subview';
  if (openTarget === 'none') {
    return undefined;
  }
  if (openTarget === 'openMethod') {
    return { type: 'method', name: getDraftText(draft, 'openMethodName') };
  }
  if (openTarget === 'closeMethod') {
    return { type: 'method', name: getDraftText(draft, 'closeMethodName') };
  }
  const overlayIndex =
    draft.overlayMode === 'existing'
      ? findOverlayIndex(schema, overlayId)
      : (schema.dialogs ?? []).length;
  if (overlayIndex < 0) {
    return undefined;
  }
  return { type: 'subview', treeId: `dialogs.${overlayIndex}` };
}

function createOverlayAssist(
  context: EventAssistContext,
  component: 'Modal' | 'Drawer',
): EventAssist {
  const { schema, selectedNode, eventName } = context;
  const isModal = component === 'Modal';
  const overlayType = isModal ? 'modal' : 'drawer';
  const overlayLabel = isModal ? 'Dialog' : 'Drawer';
  const baseName = getNodeBaseName(selectedNode);
  return {
    id: `${overlayType}:configure:${eventName}`,
    category: isModal ? 'dialog' : 'drawer',
    titleKey: isModal ? 'eventAssists.createDialogTitle' : 'eventAssists.createDrawerTitle',
    descriptionKey: isModal
      ? 'eventAssists.createDialogDescription'
      : 'eventAssists.createDrawerDescription',
    keywords: [eventName, selectedNode.component, overlayType, 'create', 'open'],
    requiresConfirm: false,
    defaultOpenTarget: 'subview',
    fields: [],
    createDraft: () => {
      const dialogId = ensureUniqueName(
        lowerFirst(`${baseName}${overlayLabel}`),
        getDialogIds(schema),
      );
      const methodNames = getMethodNames(schema);
      const openMethodName = ensureUniqueName(`open${baseName}${overlayLabel}`, methodNames);
      methodNames.add(openMethodName);
      const closeMethodName = ensureUniqueName(`close${baseName}${overlayLabel}`, methodNames);
      return {
        kind: 'overlay',
        assistId: `${overlayType}:configure:${eventName}`,
        overlayComponent: component,
        overlayMode: 'new',
        title: isModal ? '对话框' : '抽屉',
        nodeId: dialogId,
        openMethodName,
        closeMethodName,
        size: isModal ? '520' : '480',
        contentMode: 'empty',
        modelFileId: '',
        modelParams: '{}',
        openTarget: 'subview',
      };
    },
    validateDraft: (draft) => validateOverlayDraft(context, draft),
    apply: (draft) => {
      const overlayMode = draft.overlayMode ?? 'new';
      const openMethodName = getDraftText(draft, 'openMethodName');
      const existingOverlay = (schema.dialogs ?? []).find(
        (dialog) => dialog.id === draft.existingOverlayId,
      );
      const overlayId =
        overlayMode === 'existing' ? (existingOverlay?.id ?? '') : getDraftText(draft, 'nodeId');
      const openMethod: MethodDef = {
        body: [{ type: overlayType, id: overlayId, open: true }] as ActionChain,
      };

      if (overlayMode === 'existing') {
        return {
          schemaPatch: createMethodPatch(schema, openMethodName, openMethod),
          eventsPatch: callMethodEventPatch(eventName, openMethodName),
          navigateTarget: resolveOverlayNavigateTarget(schema, draft, overlayId),
        };
      }

      const closeMethodName = getDraftText(draft, 'closeMethodName');
      const overlayNode = createOverlayNode(draft);
      return {
        schemaPatch: {
          dialogs: [...(schema.dialogs ?? []), overlayNode],
          methods: {
            ...(schema.methods ?? {}),
            [openMethodName]: openMethod,
            [closeMethodName]: {
              body: [{ type: overlayType, id: overlayId, open: false }] as ActionChain,
            },
          },
        },
        eventsPatch: callMethodEventPatch(eventName, openMethodName),
        navigateTarget: resolveOverlayNavigateTarget(schema, draft, overlayId),
      };
    },
  };
}

function createExistingOverlayAssists(
  context: EventAssistContext,
  component: 'Modal' | 'Drawer',
): EventAssist[] {
  const { schema, selectedNode, eventName } = context;
  const isModal = component === 'Modal';
  const overlayType = isModal ? 'modal' : 'drawer';
  const overlayLabel = isModal ? 'Dialog' : 'Drawer';
  const baseName = getNodeBaseName(selectedNode);
  return findOverlays(schema, component).map((overlay) => {
    const overlayId = overlay.id ?? '';
    const overlayName = getOverlayLabel(overlay);
    return {
      id: `${overlayType}:existing:${overlayId}:${eventName}`,
      category: isModal ? 'dialog' : 'drawer',
      titleKey: isModal
        ? 'eventAssists.openExistingDialogTitle'
        : 'eventAssists.openExistingDrawerTitle',
      titleParams: { name: overlayName },
      descriptionKey: isModal
        ? 'eventAssists.openExistingDialogDescription'
        : 'eventAssists.openExistingDrawerDescription',
      keywords: [eventName, selectedNode.component, overlayType, overlayId, overlayName, 'open'],
      requiresConfirm: false,
      defaultOpenTarget: 'subview',
      fields: [],
      createDraft: () => ({
        kind: 'overlay',
        assistId: `${overlayType}:existing:${overlayId}:${eventName}`,
        overlayComponent: component,
        overlayMode: 'existing',
        existingOverlayId: overlayId,
        openMethodName: ensureUniqueName(`open${baseName}${overlayLabel}`, getMethodNames(schema)),
        openTarget: 'subview',
      }),
      validateDraft: (draft) => validateOverlayDraft(context, draft),
      apply: (draft) => {
        const openMethodName = getDraftText(draft, 'openMethodName');
        return {
          schemaPatch: createMethodPatch(schema, openMethodName, {
            body: [{ type: overlayType, id: overlayId, open: true }] as ActionChain,
          }),
          eventsPatch: callMethodEventPatch(eventName, openMethodName),
          navigateTarget: resolveOverlayNavigateTarget(schema, draft, overlayId),
        };
      },
    };
  });
}

function createSimpleMethodAssist(
  context: EventAssistContext,
  options: {
    id: string;
    category: EventAssistCategory;
    titleKey: string;
    descriptionKey: string;
    methodBaseName: string;
    params?: string[];
    eventParams?: Record<string, string>;
    body: ActionChain;
    keywords: string[];
  },
): EventAssist {
  const { schema, eventName, selectedNode } = context;
  return {
    id: `${options.id}:${eventName}`,
    category: options.category,
    titleKey: options.titleKey,
    descriptionKey: options.descriptionKey,
    keywords: [eventName, selectedNode.component, ...options.keywords],
    requiresConfirm: false,
    defaultOpenTarget: 'openMethod',
    fields: [],
    createDraft: () => ({ kind: 'direct', assistId: `${options.id}:${eventName}` }),
    validateDraft: () => [],
    apply: () => {
      const methodName = ensureUniqueName(options.methodBaseName, getMethodNames(schema));
      return {
        schemaPatch: createMethodPatch(schema, methodName, {
          ...(options.params ? { params: options.params } : {}),
          body: options.body,
        }),
        eventsPatch: callMethodEventPatch(eventName, methodName, options.eventParams),
        navigateTarget: { type: 'method', name: methodName },
      };
    },
  };
}

function createBindMethodAssists(context: EventAssistContext): EventAssist[] {
  return Object.keys(context.schema.methods ?? {}).map((methodName) => ({
    id: `method:${methodName}:${context.eventName}`,
    category: 'method',
    titleKey: 'eventAssists.bindExistingMethodTitle',
    titleParams: { method: methodName },
    descriptionKey: 'eventAssists.bindExistingMethodDescription',
    keywords: [context.eventName, context.selectedNode.component, methodName, 'method'],
    requiresConfirm: false,
    defaultOpenTarget: 'openMethod',
    fields: [],
    createDraft: () => ({ kind: 'direct', assistId: `method:${methodName}:${context.eventName}` }),
    validateDraft: () => [],
    apply: () => ({
      eventsPatch: callMethodEventPatch(context.eventName, methodName),
      navigateTarget: { type: 'method', name: methodName },
    }),
  }));
}

function createGenericClickAssists(context: EventAssistContext): EventAssist[] {
  const normalizedEvent = context.eventName.toLowerCase();
  if (!normalizedEvent.includes('click')) {
    return [];
  }
  const baseName = getNodeBaseName(context.selectedNode);
  return [
    createOverlayAssist(context, 'Modal'),
    ...createExistingOverlayAssists(context, 'Modal'),
    createOverlayAssist(context, 'Drawer'),
    ...createExistingOverlayAssists(context, 'Drawer'),
    createSimpleMethodAssist(context, {
      id: 'message:success',
      category: 'feedback',
      titleKey: 'eventAssists.createMessageTitle',
      descriptionKey: 'eventAssists.createMessageDescription',
      methodBaseName: `handle${baseName}ClickMessage`,
      body: [{ type: 'message', level: 'success', content: '操作成功' }],
      keywords: ['message', 'success', 'feedback'],
    }),
    createSimpleMethodAssist(context, {
      id: 'navigate:page',
      category: 'navigation',
      titleKey: 'eventAssists.createNavigateTitle',
      descriptionKey: 'eventAssists.createNavigateDescription',
      methodBaseName: `handle${baseName}ClickNavigate`,
      body: [{ type: 'navigate', to: '' }],
      keywords: ['navigate', 'route', 'page'],
    }),
  ];
}

function createTableStateName(
  schema: PageSchema,
  selectedNode: SchemaNode,
  suffix: string,
): string {
  const baseName = lowerFirst(`${getNodeBaseName(selectedNode)}${suffix}`);
  return ensureUniqueName(baseName, getStateNames(schema));
}

function createTableOnChangeAssist(context: EventAssistContext): EventAssist[] {
  const { schema, selectedNode, eventName } = context;
  if (selectedNode.component !== 'Table' || eventName !== 'onChange') {
    return [];
  }
  return [
    {
      id: 'table:onChange:state',
      category: 'data',
      titleKey: 'eventAssists.tableChangeTitle',
      descriptionKey: 'eventAssists.tableChangeDescription',
      keywords: ['table', 'pagination', 'filters', 'sorter', 'change'],
      requiresConfirm: false,
      defaultOpenTarget: 'openMethod',
      fields: [],
      createDraft: () => ({ kind: 'direct', assistId: 'table:onChange:state' }),
      validateDraft: () => [],
      apply: () => {
        const stateName = createTableStateName(schema, selectedNode, 'Data');
        const methodName = ensureUniqueName(
          `handle${getNodeBaseName(selectedNode)}Change`,
          getMethodNames(schema),
        );
        const statePath = `state.${stateName}`;
        const tableState: StateFieldDef = {
          type: 'object',
          default: {
            pageDesc: { pageNo: 1, pageSize: 10, totalRows: 0 },
            filters: {},
            sorter: {},
          },
        };
        const method: MethodDef = {
          params: ['pagination', 'filters', 'sorter'],
          body: [
            {
              type: 'setState',
              key: stateName,
              value:
                `{{ Object.assign({}, ${statePath} || {}, { ` +
                `pageDesc: Object.assign({}, ${statePath}?.pageDesc || {}, { ` +
                `pageNo: params.pagination?.current || 1, ` +
                `pageSize: params.pagination?.pageSize || ${statePath}?.pageDesc?.pageSize || 10, ` +
                `totalRows: params.pagination?.total || ${statePath}?.pageDesc?.totalRows || 0 }), ` +
                `filters: params.filters || {}, sorter: params.sorter || {} }) }}`,
            },
          ],
        };
        return {
          schemaPatch: {
            state: {
              ...(schema.state ?? {}),
              [stateName]: tableState,
            },
            methods: {
              ...(schema.methods ?? {}),
              [methodName]: method,
            },
          },
          eventsPatch: callMethodEventPatch(eventName, methodName, {
            pagination: '{{ event[0] }}',
            filters: '{{ event[1] }}',
            sorter: '{{ event[2] }}',
          }),
          navigateTarget: { type: 'method', name: methodName },
        };
      },
    },
  ];
}

function createTableRowSelectionAssist(context: EventAssistContext): EventAssist[] {
  const { schema, selectedNode, eventName } = context;
  if (selectedNode.component !== 'Table' || eventName !== 'rowSelection.onChange') {
    return [];
  }
  return [
    {
      id: 'table:rowSelection:state',
      category: 'data',
      titleKey: 'eventAssists.tableSelectionTitle',
      descriptionKey: 'eventAssists.tableSelectionDescription',
      keywords: ['table', 'rowSelection', 'selectedRowKeys', 'selectedRows'],
      requiresConfirm: false,
      defaultOpenTarget: 'openMethod',
      fields: [],
      createDraft: () => ({ kind: 'direct', assistId: 'table:rowSelection:state' }),
      validateDraft: () => [],
      apply: () => {
        const stateName = createTableStateName(schema, selectedNode, 'Selection');
        const methodName = ensureUniqueName(
          `handle${getNodeBaseName(selectedNode)}SelectionChange`,
          getMethodNames(schema),
        );
        const currentRowSelection = isRecord(selectedNode.props?.rowSelection)
          ? selectedNode.props?.rowSelection
          : {};
        return {
          schemaPatch: {
            state: {
              ...(schema.state ?? {}),
              [stateName]: {
                type: 'object',
                default: {
                  selectedRowKeys: [],
                  selectedRows: [],
                },
              },
            },
            methods: {
              ...(schema.methods ?? {}),
              [methodName]: {
                params: ['selectedRowKeys', 'selectedRows', 'info'],
                body: [
                  {
                    type: 'setState',
                    key: stateName,
                    value:
                      '{{ { selectedRowKeys: params.selectedRowKeys || [], ' +
                      'selectedRows: params.selectedRows || [] } }}',
                  },
                ],
              },
            },
          },
          propsPatch: {
            rowSelection: {
              ...currentRowSelection,
              type: currentRowSelection.type ?? 'checkbox',
              selectedRowKeys: `{{ state.${stateName}.selectedRowKeys }}`,
            },
          },
          eventsPatch: callMethodEventPatch(eventName, methodName, {
            selectedRowKeys: '{{ event[0] }}',
            selectedRows: '{{ event[1] }}',
            info: '{{ event[2] }}',
          }),
          navigateTarget: { type: 'method', name: methodName },
        };
      },
    },
  ];
}

function createFormAssists(context: EventAssistContext): EventAssist[] {
  if (context.selectedNode.component !== 'Form') {
    return [];
  }
  const baseName = getNodeBaseName(context.selectedNode);
  if (context.eventName === 'onFinish') {
    return [
      createSimpleMethodAssist(context, {
        id: 'form:onFinish:message',
        category: 'form',
        titleKey: 'eventAssists.formFinishTitle',
        descriptionKey: 'eventAssists.formFinishDescription',
        methodBaseName: `handle${baseName}Finish`,
        params: ['values'],
        eventParams: { values: '{{ event }}' },
        body: [{ type: 'message', level: 'success', content: '提交成功' }],
        keywords: ['form', 'submit', 'success'],
      }),
      createOverlayAssist(context, 'Modal'),
      createOverlayAssist(context, 'Drawer'),
    ];
  }
  if (context.eventName === 'onFinishFailed') {
    return [
      createSimpleMethodAssist(context, {
        id: 'form:onFinishFailed:message',
        category: 'form',
        titleKey: 'eventAssists.formFinishFailedTitle',
        descriptionKey: 'eventAssists.formFinishFailedDescription',
        methodBaseName: `handle${baseName}FinishFailed`,
        params: ['errorInfo'],
        eventParams: { errorInfo: '{{ event }}' },
        body: [{ type: 'message', level: 'error', content: '请检查表单内容' }],
        keywords: ['form', 'submit', 'error'],
      }),
    ];
  }
  return [];
}

function createCurrentOverlayCloseAssist(context: EventAssistContext): EventAssist[] {
  const { selectedNode, eventName, schema } = context;
  if (!selectedNode.id) {
    return [];
  }
  const isModalClose =
    selectedNode.component === 'Modal' && ['onCancel', 'onOk'].includes(eventName);
  const isDrawerClose = selectedNode.component === 'Drawer' && eventName === 'onClose';
  if (!isModalClose && !isDrawerClose) {
    return [];
  }
  const overlayType = selectedNode.component === 'Drawer' ? 'drawer' : 'modal';
  const baseName = getNodeBaseName(selectedNode);
  return [
    createSimpleMethodAssist(context, {
      id: `${overlayType}:close-current`,
      category: overlayType === 'drawer' ? 'drawer' : 'dialog',
      titleKey:
        overlayType === 'drawer'
          ? 'eventAssists.closeCurrentDrawerTitle'
          : 'eventAssists.closeCurrentDialogTitle',
      descriptionKey:
        overlayType === 'drawer'
          ? 'eventAssists.closeCurrentDrawerDescription'
          : 'eventAssists.closeCurrentDialogDescription',
      methodBaseName: ensureUniqueName(
        `close${baseName}${overlayType === 'drawer' ? 'Drawer' : 'Dialog'}`,
        getMethodNames(schema),
      ),
      body: [{ type: overlayType, id: selectedNode.id, open: false }] as ActionChain,
      keywords: ['close', overlayType, selectedNode.id],
    }),
  ];
}

export function createDefaultEventAssistRegistry(): EventAssistRegistry {
  const registry = new EventAssistRegistry();
  registry.register({
    id: 'method',
    priority: 100,
    getAssists: createBindMethodAssists,
  });
  registry.register({
    id: 'overlay-close',
    priority: 90,
    getAssists: createCurrentOverlayCloseAssist,
  });
  registry.register({
    id: 'table',
    priority: 80,
    getAssists: (context) => [
      ...createTableOnChangeAssist(context),
      ...createTableRowSelectionAssist(context),
    ],
  });
  registry.register({
    id: 'form',
    priority: 70,
    getAssists: createFormAssists,
  });
  registry.register({
    id: 'click',
    priority: 60,
    getAssists: createGenericClickAssists,
  });
  return registry;
}

export const defaultEventAssistRegistry = createDefaultEventAssistRegistry();

export function getEventAssists(context: EventAssistContext): EventAssist[] {
  return defaultEventAssistRegistry.getAssists(context);
}
