import type { ActionChain, PageSchema, SchemaNode, StateFieldDef } from '@shenbi/schema';

export const ATTENDANCE_CALENDAR_STATE_KEY = 'attendanceByDate';
export const ATTENDANCE_CALENDAR_SELECTED_DATE_KEY = 'selectedDate';

const DATE_KEY_EXPRESSION = "calendarDate.format('YYYY-MM-DD')";
const RECORD_EXPRESSION = `state.${ATTENDANCE_CALENDAR_STATE_KEY}?.[${DATE_KEY_EXPRESSION}]`;
const IS_REST_EXPRESSION = `(${RECORD_EXPRESSION}?.dayType === 'rest' || (!${RECORD_EXPRESSION} && [0, 6].includes(calendarDate.day())))`;
const VIEW_DATE_EXPRESSION = `(state.${ATTENDANCE_CALENDAR_SELECTED_DATE_KEY} ? utils.dayjs(state.${ATTENDANCE_CALENDAR_SELECTED_DATE_KEY}) : calendarInfo.today)`;
const IS_SELECTED_EXPRESSION = `(state.${ATTENDANCE_CALENDAR_SELECTED_DATE_KEY} && calendarDate.isSame(utils.dayjs(state.${ATTENDANCE_CALENDAR_SELECTED_DATE_KEY}), 'day'))`;
const IS_OUTSIDE_MONTH_EXPRESSION = `(calendarDate.month() !== ${VIEW_DATE_EXPRESSION}.month() || calendarDate.year() !== ${VIEW_DATE_EXPRESSION}.year())`;

function expression(source: string): string {
  return `{{ ${source} }}`;
}

function nodeId(calendarNodeId: string, suffix: string): string {
  return `${calendarNodeId}-attendance-${suffix}`;
}

function createSelectedDateAction(): ActionChain[number] {
  return {
    type: 'setState',
    key: ATTENDANCE_CALENDAR_SELECTED_DATE_KEY,
    value: expression(
      "event?.[0]?.format ? event[0].format('YYYY-MM-DD') : String(event?.[0] ?? '')",
    ),
  };
}

function hasSelectedDateAction(actions: ActionChain | undefined): boolean {
  return Boolean(
    actions?.some(
      (action) =>
        action.type === 'setState' &&
        'key' in action &&
        action.key === ATTENDANCE_CALENDAR_SELECTED_DATE_KEY,
    ),
  );
}

function withSelectedDateAction(actions: ActionChain | undefined): ActionChain {
  const current = Array.isArray(actions) ? actions : [];
  return hasSelectedDateAction(current) ? current : [...current, createSelectedDateAction()];
}

export function createAttendanceCalendarTemplate(calendarNodeId: string): SchemaNode[] {
  return [
    {
      id: nodeId(calendarNodeId, 'cell'),
      component: 'Container',
      style: {
        position: 'relative',
        minHeight: 124,
        height: '100%',
        padding: '8px 10px',
        overflow: 'hidden',
        backgroundColor: expression(`${IS_SELECTED_EXPRESSION} ? '#e6f4ff' : '#ffffff'`),
        boxShadow: expression(`${IS_SELECTED_EXPRESSION} ? 'inset 0 0 0 1px #1677ff' : 'none'`),
        opacity: expression(`${IS_OUTSIDE_MONTH_EXPRESSION} ? 0.48 : 1`),
      },
      children: [
        {
          id: nodeId(calendarNodeId, 'month-watermark'),
          component: 'Typography.Text',
          style: {
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#0f172a',
            fontSize: 64,
            fontWeight: 700,
            lineHeight: 1,
            opacity: 0.035,
            pointerEvents: 'none',
            userSelect: 'none',
          },
          children: expression("calendarDate.format('M')"),
        },
        {
          id: nodeId(calendarNodeId, 'header'),
          component: 'Flex',
          props: {
            align: 'center',
            justify: 'space-between',
            gap: 6,
          },
          style: { position: 'relative', zIndex: 1 },
          children: [
            {
              id: nodeId(calendarNodeId, 'day-kind'),
              component: 'Flex',
              props: { align: 'center', gap: 5 },
              children: [
                {
                  id: nodeId(calendarNodeId, 'day-kind-dot'),
                  component: 'Badge',
                  props: {
                    status: expression(`${IS_REST_EXPRESSION} ? 'success' : 'warning'`),
                  },
                },
                {
                  id: nodeId(calendarNodeId, 'day-kind-text'),
                  component: 'Typography.Text',
                  props: { type: 'secondary' },
                  style: { fontSize: 12 },
                  children: expression(`${IS_REST_EXPRESSION} ? '休' : '班'`),
                },
              ],
            },
            {
              id: nodeId(calendarNodeId, 'date'),
              component: 'Typography.Text',
              props: {
                type: expression(`${IS_OUTSIDE_MONTH_EXPRESSION} ? 'secondary' : undefined`),
              },
              style: { fontSize: 15, fontWeight: 600 },
              children: expression("calendarDate.format('D')"),
            },
          ],
        },
        {
          id: nodeId(calendarNodeId, 'record'),
          component: 'Flex',
          props: { align: 'center', gap: 8 },
          show: expression(`Boolean(${RECORD_EXPRESSION})`),
          style: {
            position: 'relative',
            zIndex: 1,
            marginTop: 12,
          },
          children: [
            {
              id: nodeId(calendarNodeId, 'punch-badge'),
              component: 'Tag',
              props: { color: 'purple', variant: 'filled' },
              style: {
                marginInlineEnd: 0,
                borderRadius: 999,
                paddingInline: 7,
                lineHeight: '28px',
              },
              children: '刷卡',
            },
            {
              id: nodeId(calendarNodeId, 'record-detail'),
              component: 'Flex',
              props: { vertical: true, gap: 4 },
              style: { minWidth: 0 },
              children: [
                {
                  id: nodeId(calendarNodeId, 'check-in-row'),
                  component: 'Flex',
                  props: { align: 'center', gap: 6, wrap: 'wrap' },
                  children: [
                    {
                      id: nodeId(calendarNodeId, 'check-in'),
                      component: 'Typography.Text',
                      props: {
                        type: expression(
                          `${RECORD_EXPRESSION}?.missingPunch === 'in' ? 'danger' : 'secondary'`,
                        ),
                      },
                      style: { fontSize: 11 },
                      children: expression(`${RECORD_EXPRESSION}?.checkIn ?? '--:--'`),
                    },
                    {
                      id: nodeId(calendarNodeId, 'status-tag'),
                      component: 'Tag',
                      props: {
                        color: expression(
                          `${RECORD_EXPRESSION}?.status === 'missing' ? 'red' : (${RECORD_EXPRESSION}?.status === 'normal' ? 'green' : 'default')`,
                        ),
                      },
                      style: { marginInlineEnd: 0, fontSize: 11, lineHeight: '20px' },
                      children: expression(`${RECORD_EXPRESSION}?.statusText ?? '已记录'`),
                    },
                  ],
                },
                {
                  id: nodeId(calendarNodeId, 'check-out'),
                  component: 'Typography.Text',
                  props: {
                    type: expression(
                      `${RECORD_EXPRESSION}?.missingPunch === 'out' ? 'danger' : 'secondary'`,
                    ),
                  },
                  style: { fontSize: 11 },
                  children: expression(`${RECORD_EXPRESSION}?.checkOut ?? '--:--'`),
                },
              ],
            },
          ],
        },
        {
          id: nodeId(calendarNodeId, 'empty'),
          component: 'Typography.Text',
          props: { type: 'secondary' },
          show: expression(`!${RECORD_EXPRESSION} && !${IS_OUTSIDE_MONTH_EXPRESSION}`),
          style: {
            position: 'relative',
            zIndex: 1,
            display: 'block',
            marginTop: 22,
            fontSize: 11,
            opacity: 0.58,
          },
          children: expression(`${IS_REST_EXPRESSION} ? '休息日' : '暂无考勤记录'`),
        },
      ],
    },
  ];
}

function createCalendarProps(selectedNode: SchemaNode): NonNullable<SchemaNode['props']> {
  const props = { ...(selectedNode.props ?? {}) };
  for (const renderProp of [
    'cellRender',
    'fullCellRender',
    'dateCellRender',
    'dateFullCellRender',
    'monthCellRender',
    'monthFullCellRender',
  ]) {
    delete props[renderProp];
  }
  delete props.defaultValue;
  return {
    ...props,
    fullscreen: true,
    mode: 'month',
    showWeek: false,
    value: expression(
      `state.${ATTENDANCE_CALENDAR_SELECTED_DATE_KEY} ? utils.dayjs(state.${ATTENDANCE_CALENDAR_SELECTED_DATE_KEY}) : undefined`,
    ),
    styles: {
      root: { background: '#ffffff' },
      header: { padding: '12px 8px' },
      body: { padding: 0 },
      content: {
        borderTop: '1px solid #e5e7eb',
        borderLeft: '1px solid #e5e7eb',
      },
      item: {
        margin: 0,
        padding: 0,
        borderRight: '1px solid #e5e7eb',
        borderBottom: '1px solid #e5e7eb',
      },
      itemContent: { height: 126 },
    },
  };
}

export function createAttendanceCalendarNode(selectedNode: SchemaNode): SchemaNode {
  const id = selectedNode.id ?? 'attendance-calendar';
  return {
    ...selectedNode,
    id,
    props: createCalendarProps(selectedNode),
    children: createAttendanceCalendarTemplate(id),
    events: {
      ...(selectedNode.events ?? {}),
      onChange: withSelectedDateAction(selectedNode.events?.onChange),
      onSelect: withSelectedDateAction(selectedNode.events?.onSelect),
    },
  };
}

function replaceSchemaNode(
  value: SchemaNode,
  target: SchemaNode,
  replacement: SchemaNode,
): { node: SchemaNode; replaced: boolean } {
  const isTarget = target.id ? value.id === target.id : value === target;
  if (isTarget) {
    return { node: replacement, replaced: true };
  }

  let replaced = false;
  let next = value;
  if (Array.isArray(value.children)) {
    const children = value.children.map((child) => {
      if (!child || typeof child !== 'object' || Array.isArray(child) || !('component' in child)) {
        return child;
      }
      const result = replaceSchemaNode(child as SchemaNode, target, replacement);
      replaced ||= result.replaced;
      return result.node;
    }) as SchemaNode[];
    if (replaced) {
      next = { ...next, children };
    }
  }

  if (value.slots) {
    const slots = { ...value.slots };
    let slotsChanged = false;
    for (const [slotName, slotValue] of Object.entries(value.slots)) {
      const slotNodes = Array.isArray(slotValue) ? slotValue : [slotValue];
      const nextSlotNodes = slotNodes.map((slotNode) => {
        const result = replaceSchemaNode(slotNode, target, replacement);
        slotsChanged ||= result.replaced;
        replaced ||= result.replaced;
        return result.node;
      });
      slots[slotName] = Array.isArray(slotValue) ? nextSlotNodes : nextSlotNodes[0]!;
    }
    if (slotsChanged) {
      next = { ...next, slots };
    }
  }

  if (value.columns) {
    let columnsChanged = false;
    const columns = value.columns.map((column) => {
      let nextColumn = column;
      for (const key of ['render', 'editRender'] as const) {
        const columnNode = column[key];
        if (!columnNode) continue;
        const result = replaceSchemaNode(columnNode, target, replacement);
        if (result.replaced) {
          columnsChanged = true;
          replaced = true;
          nextColumn = { ...nextColumn, [key]: result.node };
        }
      }
      return nextColumn;
    });
    if (columnsChanged) {
      next = { ...next, columns };
    }
  }

  return { node: next, replaced };
}

function replaceSchemaNodeCollection(
  value: SchemaNode | SchemaNode[],
  target: SchemaNode,
  replacement: SchemaNode,
): { value: SchemaNode | SchemaNode[]; replaced: boolean } {
  if (!Array.isArray(value)) {
    const result = replaceSchemaNode(value, target, replacement);
    return { value: result.node, replaced: result.replaced };
  }
  let replaced = false;
  const nodes = value.map((node) => {
    const result = replaceSchemaNode(node, target, replacement);
    replaced ||= result.replaced;
    return result.node;
  });
  return { value: nodes, replaced };
}

export function applyAttendanceCalendarPreset(
  schema: PageSchema,
  selectedNode: SchemaNode,
): PageSchema | undefined {
  const replacement = createAttendanceCalendarNode(selectedNode);
  const bodyResult = replaceSchemaNodeCollection(schema.body, selectedNode, replacement);
  let dialogs = schema.dialogs;
  let replaced = bodyResult.replaced;
  if (!replaced && schema.dialogs) {
    const dialogResult = replaceSchemaNodeCollection(schema.dialogs, selectedNode, replacement);
    dialogs = dialogResult.value as SchemaNode[];
    replaced = dialogResult.replaced;
  }
  if (!replaced) {
    return undefined;
  }

  const state: Record<string, StateFieldDef> = {
    ...(schema.state ?? {}),
    [ATTENDANCE_CALENDAR_SELECTED_DATE_KEY]: schema.state?.[
      ATTENDANCE_CALENDAR_SELECTED_DATE_KEY
    ] ?? {
      type: 'string',
      default: '',
    },
    [ATTENDANCE_CALENDAR_STATE_KEY]: schema.state?.[ATTENDANCE_CALENDAR_STATE_KEY] ?? {
      type: 'object',
      default: {},
    },
  };

  return {
    ...schema,
    body: bodyResult.value,
    ...(dialogs ? { dialogs } : {}),
    state,
  };
}

export function isAttendanceCalendarTemplate(children: unknown): boolean {
  return (
    Array.isArray(children) &&
    children.length === 1 &&
    Boolean(
      children[0] &&
      typeof children[0] === 'object' &&
      !Array.isArray(children[0]) &&
      typeof (children[0] as SchemaNode).id === 'string' &&
      (children[0] as SchemaNode).id?.includes('-attendance-cell'),
    )
  );
}
