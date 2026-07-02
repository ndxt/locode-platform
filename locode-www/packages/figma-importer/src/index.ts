import type { PageSchema, PropValue, SchemaNode } from '@shenbi/schema';

export interface FigmaImportDiagnostic {
  level: 'warning' | 'info';
  nodeId?: string | undefined;
  nodeName?: string | undefined;
  message: string;
}

export interface FigmaImportResult {
  schema: PageSchema;
  diagnostics: FigmaImportDiagnostic[];
}

export type FigmaImportMode = 'editable' | 'pixel';

export interface FigmaImportOptions {
  mode?: FigmaImportMode | undefined;
  surface?: 'page' | 'mobile' | undefined;
}

export class FigmaImportValidationError extends Error {
  constructor(message = 'Input does not look like a Figma file or node.') {
    super(message);
    this.name = 'FigmaImportValidationError';
  }
}

interface FigmaRect {
  x?: number | undefined;
  y?: number | undefined;
  width?: number | undefined;
  height?: number | undefined;
}

interface FigmaSolidPaint {
  type?: string | undefined;
  visible?: boolean | undefined;
  opacity?: number | undefined;
  color?: {
    r?: number | undefined;
    g?: number | undefined;
    b?: number | undefined;
  };
}

interface FigmaTextStyle {
  fontSize?: number | undefined;
  fontWeight?: number | undefined;
  lineHeightPercent?: number | undefined;
  lineHeightPx?: number | undefined;
}

interface FigmaNode {
  id?: string | undefined;
  name?: string | undefined;
  type?: string | undefined;
  visible?: boolean | undefined;
  children?: FigmaNode[] | undefined;
  characters?: string | undefined;
  absoluteBoundingBox?: FigmaRect | undefined;
  layoutMode?: 'HORIZONTAL' | 'VERTICAL' | 'NONE' | string | undefined;
  itemSpacing?: number | undefined;
  paddingLeft?: number | undefined;
  paddingRight?: number | undefined;
  paddingTop?: number | undefined;
  paddingBottom?: number | undefined;
  fills?: FigmaSolidPaint[] | undefined;
  strokes?: FigmaSolidPaint[] | undefined;
  cornerRadius?: number | undefined;
  opacity?: number | undefined;
  style?: FigmaTextStyle | undefined;
}

interface FigmaFileLike {
  name?: string | undefined;
  document?: FigmaNode | undefined;
  nodes?: Record<string, { document?: FigmaNode | undefined } | null> | undefined;
}

interface ConversionContext {
  diagnostics: FigmaImportDiagnostic[];
}

const FIGMA_NODE_TYPES = new Set([
  'BOOLEAN_OPERATION',
  'CANVAS',
  'CODE_BLOCK',
  'COMPONENT',
  'COMPONENT_SET',
  'CONNECTOR',
  'DOCUMENT',
  'ELLIPSE',
  'EMBED',
  'FRAME',
  'GROUP',
  'INSTANCE',
  'LINE',
  'LINK_UNFURL',
  'POLYGON',
  'RECTANGLE',
  'SECTION',
  'SHAPE_WITH_TEXT',
  'SLICE',
  'STAMP',
  'STAR',
  'STICKY',
  'TABLE',
  'TEXT',
  'VECTOR',
  'WASHI_TAPE',
  'WIDGET',
]);

export function convertFigmaToPageSchema(
  input: unknown,
  options: FigmaImportOptions = {},
): FigmaImportResult {
  const context: ConversionContext = { diagnostics: [] };
  const hasFigmaEnvelope = isFigmaFileLike(input);
  const root = resolveImportRoot(input);
  const fileName = hasFigmaEnvelope ? input.name : undefined;
  const pageName = fileName ?? root?.name ?? 'Figma 导入页面';

  if (!root) {
    if (!hasFigmaEnvelope) {
      throw new FigmaImportValidationError();
    }

    return {
      schema: {
        id: 'figma-import-empty',
        name: pageName,
        surface: options.surface ?? 'page',
        body: [],
      },
      diagnostics: [
        {
          level: 'warning',
          message: 'No importable Figma document node was found.',
        },
      ],
    };
  }

  if (!isFigmaNode(root)) {
    throw new FigmaImportValidationError();
  }

  return {
    schema: {
      id: toSchemaId(root.id ?? pageName),
      name: pageName,
      surface: options.surface ?? 'page',
      body:
        options.mode === 'pixel'
          ? convertPixelRoot(root, context)
          : convertNode(root, context),
    },
    diagnostics: context.diagnostics,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isFigmaFileLike(input: unknown): input is FigmaFileLike {
  return isRecord(input) && ('document' in input || 'nodes' in input);
}

function isFigmaNode(input: unknown): input is FigmaNode {
  return isRecord(input) && typeof input.type === 'string' && FIGMA_NODE_TYPES.has(input.type);
}

function resolveImportRoot(input: unknown): FigmaNode | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  if (isRecord(input.nodes)) {
    const firstNode = Object.values(input.nodes).find(
      (entry): entry is { document: FigmaNode } =>
        isRecord(entry) && isRecord(entry.document),
    )?.document;
    if (firstNode) {
      return unwrapDocumentRoot(firstNode);
    }
  }

  if (isRecord(input.document)) {
    return unwrapDocumentRoot(input.document);
  }

  return unwrapDocumentRoot(input as FigmaNode);
}

function unwrapDocumentRoot(node: FigmaNode): FigmaNode {
  if (node.type === 'DOCUMENT') {
    const firstCanvas =
      node.children?.find((child) => child.type === 'CANVAS') ?? node.children?.[0];
    return firstCanvas?.children?.[0] ?? firstCanvas ?? node;
  }
  if (node.type === 'CANVAS') {
    return node.children?.[0] ?? node;
  }
  return node;
}

function convertNode(node: FigmaNode, context: ConversionContext): SchemaNode {
  const name = node.name ?? '';
  const lowerName = name.toLowerCase();

  if (node.visible === false) {
    return buildContainer(node, context, []);
  }

  if (node.type === 'TEXT') {
    return convertTextNode(node);
  }

  if (isButtonName(lowerName)) {
    return {
      id: toSchemaId(node.id ?? name),
      component: 'Button',
      props: lowerName.includes('primary') || name.includes('主') ? { type: 'primary' } : {},
      children: firstText(node) || name || '按钮',
    };
  }

  if (lowerName.includes('input') || name.includes('输入')) {
    return {
      id: toSchemaId(node.id ?? name),
      component: 'Input',
      props: { placeholder: firstText(node) || '请输入' },
    };
  }

  if (lowerName.includes('select') || name.includes('选择')) {
    return {
      id: toSchemaId(node.id ?? name),
      component: 'Select',
      props: { placeholder: firstText(node) || '请选择' },
    };
  }

  if (lowerName.includes('table') || name.includes('表格')) {
    return convertTableNode(node);
  }

  if (lowerName.includes('statistic') || name.includes('指标')) {
    return convertStatisticCard(node);
  }

  if (lowerName.includes('tag') || name.includes('标签')) {
    return {
      id: toSchemaId(node.id ?? name),
      component: 'Tag',
      children: firstText(node) || name,
    };
  }

  if (lowerName.includes('card') || name.includes('卡片')) {
    return convertCardNode(node, context);
  }

  if (node.layoutMode === 'HORIZONTAL' && (node.children?.length ?? 0) > 0) {
    return convertHorizontalRow(node, context);
  }

  if (isContainerLike(node)) {
    return buildContainer(
      node,
      context,
      (node.children ?? []).filter(isVisibleNode).map((child) => convertNode(child, context)),
    );
  }

  context.diagnostics.push({
    level: 'warning',
    nodeId: node.id,
    nodeName: node.name,
    message: `Unsupported Figma node type "${node.type ?? 'UNKNOWN'}"; imported as Container.`,
  });

  return buildContainer(node, context, []);
}

function convertPixelRoot(node: FigmaNode, context: ConversionContext): SchemaNode {
  const rootRect = node.absoluteBoundingBox;
  const rootStyle = buildPixelBaseStyle(node, undefined, {
    isRoot: true,
    nodeIndex: 0,
    context,
  });
  const children = (node.children ?? [])
    .filter(isVisibleNode)
    .map((child, index) => convertPixelNode(child, context, rootRect, index));

  return {
    id: toSchemaId(node.id ?? node.name ?? 'canvas'),
    component: 'Container',
    props: { direction: 'column' },
    style: rootStyle,
    ...(children.length > 0 ? { children } : {}),
  };
}

function convertPixelNode(
  node: FigmaNode,
  context: ConversionContext,
  parentRect: FigmaRect | undefined,
  nodeIndex: number,
): SchemaNode {
  const baseStyle = buildPixelBaseStyle(node, parentRect, { nodeIndex, context });

  if (node.type === 'TEXT') {
    return {
      id: toSchemaId(node.id ?? node.name ?? node.characters ?? 'text'),
      component: 'Typography.Text',
      style: {
        ...baseStyle,
        ...buildPixelTextStyle(node),
      },
      children: node.characters ?? '',
    };
  }

  if (isPixelContainerLike(node)) {
    const children = (node.children ?? [])
      .filter(isVisibleNode)
      .map((child, index) => convertPixelNode(child, context, node.absoluteBoundingBox, index));
    return {
      id: toSchemaId(node.id ?? node.name ?? 'container'),
      component: 'Container',
      props: { direction: 'column' },
      style: {
        ...baseStyle,
        ...(node.type === 'ELLIPSE' ? { borderRadius: '50%' } : {}),
      },
      ...(children.length > 0 ? { children } : {}),
    };
  }

  context.diagnostics.push({
    level: 'warning',
    nodeId: node.id,
    nodeName: node.name,
    message: `Cannot pixel-render Figma node type "${node.type ?? 'UNKNOWN'}"; imported as placeholder.`,
  });
  return buildPixelPlaceholderNode(node, baseStyle);
}

function isPixelContainerLike(node: FigmaNode): boolean {
  return (
    isContainerLike(node) ||
    node.type === 'RECTANGLE' ||
    node.type === 'ELLIPSE' ||
    node.type === 'TABLE'
  );
}

function buildPixelPlaceholderNode(
  node: FigmaNode,
  style: Record<string, PropValue>,
): SchemaNode {
  const label = node.name || node.type || 'Unsupported Figma node';
  return {
    id: toSchemaId(node.id ?? node.name ?? 'unsupported'),
    component: 'Container',
    props: { direction: 'column' },
    style: {
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(24, 144, 255, 0.06)',
      border: style.border ?? '1px dashed rgba(24, 144, 255, 0.45)',
      color: '#1677ff',
      ...style,
    },
    children: [
      {
        id: `${toSchemaId(node.id ?? node.name ?? 'unsupported')}-label`,
        component: 'Typography.Text',
        props: { type: 'secondary' },
        style: { fontSize: 12 },
        children: label,
      },
    ],
  };
}

function buildPixelBaseStyle(
  node: FigmaNode,
  parentRect: FigmaRect | undefined,
  options: {
    context: ConversionContext;
    isRoot?: boolean | undefined;
    nodeIndex: number;
  },
): Record<string, PropValue> {
  const rect = node.absoluteBoundingBox;
  const style: Record<string, PropValue> = {
    position: options.isRoot ? 'relative' : 'absolute',
  };

  if (!options.isRoot) {
    style.left = typeof rect?.x === 'number' ? rect.x - (parentRect?.x ?? 0) : 0;
    style.top = typeof rect?.y === 'number' ? rect.y - (parentRect?.y ?? 0) : 0;
    style.zIndex = options.nodeIndex + 1;
    if (!rect) {
      options.context.diagnostics.push({
        level: 'info',
        nodeId: node.id,
        nodeName: node.name,
        message: 'Figma node has no absoluteBoundingBox; positioned at 0,0.',
      });
    }
  }

  if (typeof rect?.width === 'number') {
    style.width = rect.width;
  }
  if (typeof rect?.height === 'number') {
    style.height = rect.height;
  }
  if (options.isRoot) {
    style.overflow = 'hidden';
  }
  if (typeof node.opacity === 'number') {
    style.opacity = node.opacity;
  }

  if (node.type === 'TEXT') {
    const color = firstSolidColor(node.fills);
    if (color) {
      style.color = color;
    }
  } else {
    const background = firstSolidColor(node.fills);
    const borderColor = firstSolidColor(node.strokes);
    if (background) {
      style.background = background;
    }
    if (borderColor) {
      style.border = `1px solid ${borderColor}`;
    }
    if (typeof node.cornerRadius === 'number') {
      style.borderRadius = node.cornerRadius;
    }
  }

  if (hasImagePaint(node.fills)) {
    options.context.diagnostics.push({
      level: 'warning',
      nodeId: node.id,
      nodeName: node.name,
      message: 'Figma image fills require exported assets; imported without the image fill.',
    });
  }

  return style;
}

function buildPixelTextStyle(node: FigmaNode): Record<string, PropValue> {
  const style: Record<string, PropValue> = {};
  if (typeof node.style?.fontSize === 'number') {
    style.fontSize = node.style.fontSize;
  }
  if (typeof node.style?.fontWeight === 'number') {
    style.fontWeight = node.style.fontWeight;
  }
  if (typeof node.style?.lineHeightPx === 'number') {
    style.lineHeight = `${node.style.lineHeightPx}px`;
  } else if (
    typeof node.style?.fontSize === 'number' &&
    typeof node.style?.lineHeightPercent === 'number'
  ) {
    style.lineHeight = `${Math.round((node.style.fontSize * node.style.lineHeightPercent) / 100)}px`;
  }
  return style;
}

function hasImagePaint(paints: FigmaSolidPaint[] | undefined): boolean {
  return paints?.some((paint) => paint.type === 'IMAGE' && paint.visible !== false) ?? false;
}

function isVisibleNode(node: FigmaNode): boolean {
  return node.visible !== false;
}

function isContainerLike(node: FigmaNode): boolean {
  return (
    node.type === 'FRAME' ||
    node.type === 'GROUP' ||
    node.type === 'SECTION' ||
    node.type === 'COMPONENT' ||
    node.type === 'INSTANCE'
  );
}

function buildContainer(
  node: FigmaNode,
  _context: ConversionContext,
  children: SchemaNode[],
): SchemaNode {
  const props: Record<string, PropValue> = {};
  if (node.layoutMode === 'HORIZONTAL') {
    props.direction = 'row';
  } else {
    props.direction = 'column';
  }
  if (typeof node.itemSpacing === 'number') {
    props.gap = node.itemSpacing;
  }

  const style = buildNodeStyle(node);
  if (Object.keys(style).length > 0) {
    props.style = style;
  }

  return {
    id: toSchemaId(node.id ?? node.name ?? 'container'),
    component: 'Container',
    props,
    ...(children.length > 0 ? { children } : {}),
  };
}

function convertHorizontalRow(node: FigmaNode, context: ConversionContext): SchemaNode {
  const parentWidth = node.absoluteBoundingBox?.width;
  const children: SchemaNode[] = (node.children ?? []).filter(isVisibleNode).map((child) => {
    const span = estimateColSpan(child.absoluteBoundingBox?.width, parentWidth);
    return {
      id: `${toSchemaId(child.id ?? child.name ?? 'col')}-col`,
      component: 'Col',
      props: { span },
      children: [convertNode(child, context)],
    };
  });

  return {
    id: toSchemaId(node.id ?? node.name ?? 'row'),
    component: 'Row',
    props: {
      gutter: [node.itemSpacing ?? 0, node.itemSpacing ?? 0],
      align: 'middle',
    },
    children,
  };
}

function convertTextNode(node: FigmaNode): SchemaNode {
  const text = node.characters ?? '';
  const fontSize = node.style?.fontSize ?? 14;
  const isTitle =
    fontSize >= 20 ||
    (node.name ?? '').toLowerCase().includes('title') ||
    node.name?.includes('标题');

  if (isTitle) {
    return {
      id: toSchemaId(node.id ?? node.name ?? text),
      component: 'Typography.Title',
      props: { level: fontSize >= 28 ? 2 : 3 },
      children: text,
    };
  }

  const props: Record<string, PropValue> = {};
  if ((node.style?.fontWeight ?? 400) >= 600) {
    props.strong = true;
  }

  const schemaNode: SchemaNode = {
    id: toSchemaId(node.id ?? node.name ?? text),
    component: 'Typography.Text',
    children: text,
  };
  if (Object.keys(props).length > 0) {
    schemaNode.props = props;
  }
  return schemaNode;
}

function convertCardNode(node: FigmaNode, context: ConversionContext): SchemaNode {
  const title = titledText(node) ?? firstText(node);
  const children = (node.children ?? [])
    .filter(isVisibleNode)
    .filter((child) => !(child.type === 'TEXT' && child.characters === title))
    .map((child) => convertNode(child, context));

  return {
    id: toSchemaId(node.id ?? node.name ?? 'card'),
    component: 'Card',
    props: {
      ...(title ? { title } : {}),
      variant: 'outlined',
    },
    ...(children.length > 0 ? { children } : {}),
  };
}

function convertStatisticCard(node: FigmaNode): SchemaNode {
  const texts = collectText(node);
  const title = texts[0] ?? node.name ?? '指标';
  const valueText = texts.find((text) => /^-?\d+(\.\d+)?$/.test(text)) ?? texts[1] ?? '0';
  const value = Number.isFinite(Number(valueText)) ? Number(valueText) : valueText;

  return {
    id: toSchemaId(node.id ?? node.name ?? 'statistic-card'),
    component: 'Card',
    props: {
      title,
      variant: 'outlined',
    },
    children: [
      {
        id: `${toSchemaId(node.id ?? node.name ?? 'statistic')}-stat`,
        component: 'Statistic',
        props: {
          title,
          value,
        },
      },
    ],
  };
}

function convertTableNode(node: FigmaNode): SchemaNode {
  const texts = collectText(node);
  const title = titledText(node);
  const columnTexts = texts.filter((text) => text && text !== title);
  const columns = (columnTexts.length > 0 ? columnTexts : ['名称', '状态', '更新时间']).map(
    (text, index) => ({
      title: text,
      dataIndex: toFieldName(text, index),
      key: toFieldName(text, index),
    }),
  );

  const table: SchemaNode = {
    id: `${toSchemaId(node.id ?? node.name ?? 'table')}-table`,
    component: 'Table',
    props: {
      rowKey: 'id',
      dataSource: [],
      pagination: false,
    },
    columns,
  };

  if ((node.name ?? '').toLowerCase().includes('card') || node.name?.includes('卡片')) {
    return {
      id: toSchemaId(node.id ?? node.name ?? 'table-card'),
      component: 'Card',
      props: {
        ...(title ? { title } : {}),
        variant: 'outlined',
      },
      children: [table],
    };
  }

  return table;
}

function buildNodeStyle(node: FigmaNode): Record<string, PropValue> {
  const style: Record<string, PropValue> = {};
  const background = firstSolidColor(node.fills);
  const borderColor = firstSolidColor(node.strokes);
  const padding = buildPadding(node);

  if (background) {
    style.background = background;
  }
  if (borderColor) {
    style.border = `1px solid ${borderColor}`;
  }
  if (typeof node.cornerRadius === 'number') {
    style.borderRadius = node.cornerRadius;
  }
  if (padding) {
    style.padding = padding;
  }
  if (!node.children?.length) {
    if (typeof node.absoluteBoundingBox?.width === 'number') {
      style.width = node.absoluteBoundingBox.width;
    }
    if (typeof node.absoluteBoundingBox?.height === 'number') {
      style.height = node.absoluteBoundingBox.height;
    }
  }

  return style;
}

function buildPadding(node: FigmaNode): string | undefined {
  const top = node.paddingTop ?? 0;
  const right = node.paddingRight ?? 0;
  const bottom = node.paddingBottom ?? 0;
  const left = node.paddingLeft ?? 0;
  if (!top && !right && !bottom && !left) {
    return undefined;
  }
  if (top === bottom && left === right) {
    return `${top}px ${left}px`;
  }
  return `${top}px ${right}px ${bottom}px ${left}px`;
}

function firstSolidColor(paints: FigmaSolidPaint[] | undefined): string | undefined {
  const paint = paints?.find(
    (item) => item.type === 'SOLID' && item.visible !== false && item.color,
  );
  if (!paint?.color) {
    return undefined;
  }
  return rgbToHex(paint.color.r ?? 0, paint.color.g ?? 0, paint.color.b ?? 0);
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((value) =>
      Math.round(clamp(value, 0, 1) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function estimateColSpan(width: number | undefined, parentWidth: number | undefined): number {
  if (!width || !parentWidth || parentWidth <= 0) {
    return 24;
  }
  return Math.max(1, Math.min(24, Math.round((width / parentWidth) * 24)));
}

function isButtonName(lowerName: string): boolean {
  return lowerName.includes('button') || lowerName.includes('btn') || lowerName.includes('按钮');
}

function collectText(node: FigmaNode): string[] {
  const own = node.type === 'TEXT' && node.characters ? [node.characters] : [];
  const childText = (node.children ?? []).flatMap((child) => collectText(child));
  return [...own, ...childText].map((text) => text.trim()).filter(Boolean);
}

function firstText(node: FigmaNode): string | undefined {
  return collectText(node)[0];
}

function titledText(node: FigmaNode): string | undefined {
  const titleNode = (node.children ?? []).find((child) => {
    const name = child.name ?? '';
    return child.type === 'TEXT' && (name.toLowerCase().includes('title') || name.includes('标题'));
  });
  return titleNode?.characters ?? undefined;
}

function toSchemaId(value: string): string {
  const normalized = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `figma-${normalized || 'node'}`;
}

function toFieldName(text: string, index: number): string {
  const normalized = text
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return normalized || `field_${index + 1}`;
}
