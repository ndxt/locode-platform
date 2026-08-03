import * as ts from 'typescript';

export interface ReactPageJsxAttributeInfo {
  name: string;
  start: number;
  end: number;
  value: unknown;
  raw: string;
  expressionText?: string | undefined;
}

export interface ReactPageJsxNode {
  id: string;
  tagName: string;
  label: string;
  start: number;
  end: number;
  openingStart: number;
  openingEnd: number;
  insertAttributePosition: number;
  childrenStart?: number | undefined;
  childrenEnd?: number | undefined;
  selfClosing: boolean;
  line: number;
  column: number;
  props: Record<string, unknown>;
  events: Record<string, string>;
  style?: Record<string, unknown> | undefined;
  textChildren?: string | undefined;
  attributes: Record<string, ReactPageJsxAttributeInfo>;
  eventAttributes: Record<string, ReactPageJsxAttributeInfo>;
  children: ReactPageJsxNode[];
}

export interface ReactPageJsxParseResult {
  outline: ReactPageJsxNode[];
  diagnostics: string[];
}

export interface ReactPageJsxSourceChangeResult {
  source: string;
  changed: boolean;
  reason?: string | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readTagName(tagName: ts.JsxTagNameExpression, sourceFile: ts.SourceFile): string {
  return tagName.getText(sourceFile);
}

function readPropertyName(name: ts.PropertyName, sourceFile: ts.SourceFile): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return name.getText(sourceFile);
}

function readExpressionValue(expression: ts.Expression, sourceFile: ts.SourceFile): unknown {
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
    return expression.text;
  }
  if (ts.isNumericLiteral(expression)) {
    return Number(expression.text);
  }
  if (expression.kind === ts.SyntaxKind.TrueKeyword) {
    return true;
  }
  if (expression.kind === ts.SyntaxKind.FalseKeyword) {
    return false;
  }
  if (expression.kind === ts.SyntaxKind.NullKeyword) {
    return null;
  }
  if (
    ts.isPrefixUnaryExpression(expression) &&
    expression.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(expression.operand)
  ) {
    return -Number(expression.operand.text);
  }
  if (ts.isArrayLiteralExpression(expression)) {
    return expression.elements.map((item) => readExpressionValue(item, sourceFile));
  }
  if (ts.isObjectLiteralExpression(expression)) {
    const output: Record<string, unknown> = {};
    for (const property of expression.properties) {
      if (!ts.isPropertyAssignment(property)) {
        return expression.getText(sourceFile);
      }
      const key = readPropertyName(property.name, sourceFile);
      if (!key) {
        return expression.getText(sourceFile);
      }
      output[key] = readExpressionValue(property.initializer, sourceFile);
    }
    return output;
  }
  return expression.getText(sourceFile);
}

function readJsxAttributeValue(attribute: ts.JsxAttribute, sourceFile: ts.SourceFile): unknown {
  const initializer = attribute.initializer;
  if (!initializer) {
    return true;
  }
  if (ts.isStringLiteral(initializer)) {
    return initializer.text;
  }
  if (ts.isJsxExpression(initializer)) {
    return initializer.expression ? readExpressionValue(initializer.expression, sourceFile) : true;
  }
  return initializer.getText(sourceFile);
}

function readJsxAttributeExpressionText(
  attribute: ts.JsxAttribute,
  sourceFile: ts.SourceFile,
): string | undefined {
  const initializer = attribute.initializer;
  if (!initializer || !ts.isJsxExpression(initializer)) {
    return undefined;
  }
  return initializer.expression?.getText(sourceFile) ?? '';
}

function isJsxEventAttributeName(name: string): boolean {
  return /^on[A-Z]/.test(name);
}

function readTextChildren(children: readonly ts.JsxChild[]): string | undefined {
  const text = children
    .filter(ts.isJsxText)
    .map((child) => child.getText())
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return text || undefined;
}

function findAttributeInsertPosition(
  source: string,
  openingStart: number,
  openingEnd: number,
): number {
  const openingText = source.slice(openingStart, openingEnd);
  const selfClosingOffset = openingText.lastIndexOf('/>');
  if (selfClosingOffset >= 0) {
    return openingStart + selfClosingOffset;
  }
  const closeOffset = openingText.lastIndexOf('>');
  return closeOffset >= 0 ? openingStart + closeOffset : openingEnd;
}

function createJsxNode(
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  sourceFile: ts.SourceFile,
  source: string,
  id: string,
  children: ReactPageJsxNode[],
): ReactPageJsxNode {
  const opening = ts.isJsxElement(node) ? node.openingElement : node;
  const start = node.getStart(sourceFile);
  const linePosition = sourceFile.getLineAndCharacterOfPosition(start);
  const attributes: Record<string, ReactPageJsxAttributeInfo> = {};
  const eventAttributes: Record<string, ReactPageJsxAttributeInfo> = {};
  const props: Record<string, unknown> = {};
  const events: Record<string, string> = {};

  for (const attribute of opening.attributes.properties) {
    if (!ts.isJsxAttribute(attribute)) {
      continue;
    }
    const name = ts.isIdentifier(attribute.name)
      ? attribute.name.text
      : attribute.name.getText(sourceFile);
    const value = readJsxAttributeValue(attribute, sourceFile);
    const expressionText = readJsxAttributeExpressionText(attribute, sourceFile);
    props[name] = value;
    const attributeInfo: ReactPageJsxAttributeInfo = {
      name,
      start: attribute.getStart(sourceFile),
      end: attribute.end,
      value,
      raw: attribute.getText(sourceFile),
    };
    if (expressionText !== undefined) {
      attributeInfo.expressionText = expressionText;
    }
    attributes[name] = attributeInfo;
    if (isJsxEventAttributeName(name)) {
      eventAttributes[name] = attributeInfo;
      events[name] = expressionText ?? attributeInfo.raw;
    }
  }

  const style = isRecord(props.style) ? props.style : undefined;
  const tagName = readTagName(opening.tagName, sourceFile);
  const textChildren = ts.isJsxElement(node) ? readTextChildren(node.children) : undefined;
  const openingStart = opening.getStart(sourceFile);
  const openingEnd = opening.end;
  const jsxNode: ReactPageJsxNode = {
    id,
    tagName,
    label: textChildren ? `${tagName} - ${textChildren}` : tagName,
    start,
    end: node.end,
    openingStart,
    openingEnd,
    insertAttributePosition: findAttributeInsertPosition(source, openingStart, openingEnd),
    selfClosing: ts.isJsxSelfClosingElement(node),
    line: linePosition.line + 1,
    column: linePosition.character + 1,
    props,
    events,
    ...(style ? { style } : {}),
    ...(textChildren ? { textChildren } : {}),
    attributes,
    eventAttributes,
    children,
  };

  if (ts.isJsxElement(node)) {
    jsxNode.childrenStart = node.openingElement.end;
    jsxNode.childrenEnd = node.closingElement.getStart(sourceFile);
  }

  return jsxNode;
}

function collectJsxNodes(
  node: ts.Node,
  sourceFile: ts.SourceFile,
  source: string,
  path: string,
): ReactPageJsxNode[] {
  const output: ReactPageJsxNode[] = [];
  let jsxIndex = 0;

  node.forEachChild((child) => {
    if (ts.isJsxElement(child)) {
      const id = path ? `${path}.${jsxIndex}` : `${jsxIndex}`;
      jsxIndex += 1;
      const childNodes = collectJsxNodes(child, sourceFile, source, id);
      output.push(createJsxNode(child, sourceFile, source, id, childNodes));
      return;
    }
    if (ts.isJsxSelfClosingElement(child)) {
      const id = path ? `${path}.${jsxIndex}` : `${jsxIndex}`;
      jsxIndex += 1;
      output.push(createJsxNode(child, sourceFile, source, id, []));
      return;
    }
    output.push(...collectJsxNodes(child, sourceFile, source, path));
  });

  return output;
}

export function parseReactPageJsx(source: string): ReactPageJsxParseResult {
  const sourceFile = ts.createSourceFile(
    'react-page.page.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const outline = collectJsxNodes(sourceFile, sourceFile, source, '');
  return { outline, diagnostics: [] };
}

export function flattenReactPageJsxOutline(nodes: readonly ReactPageJsxNode[]): ReactPageJsxNode[] {
  const output: ReactPageJsxNode[] = [];
  const visit = (node: ReactPageJsxNode) => {
    output.push(node);
    for (const child of node.children) {
      visit(child);
    }
  };
  for (const node of nodes) {
    visit(node);
  }
  return output;
}

export function findReactPageJsxNode(
  nodes: readonly ReactPageJsxNode[],
  nodeId: string | undefined,
): ReactPageJsxNode | undefined {
  if (!nodeId) {
    return undefined;
  }
  return flattenReactPageJsxOutline(nodes).find((node) => node.id === nodeId);
}

function escapeJsxString(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function formatExpressionValue(value: unknown): string {
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value === null ||
    Array.isArray(value) ||
    isRecord(value)
  ) {
    return JSON.stringify(value);
  }
  return JSON.stringify(String(value));
}

function formatJsxAttribute(name: string, value: unknown): string {
  if (value === true) {
    return name;
  }
  if (typeof value === 'string') {
    return `${name}="${escapeJsxString(value)}"`;
  }
  return `${name}={${formatExpressionValue(value)}}`;
}

function applyTextEdits(
  source: string,
  edits: Array<{ start: number; end: number; text: string }>,
): string {
  return [...edits]
    .sort((left, right) => right.start - left.start)
    .reduce(
      (current, edit) => `${current.slice(0, edit.start)}${edit.text}${current.slice(edit.end)}`,
      source,
    );
}

function escapeJsxAttributeLiteral(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

export function instrumentReactPageSourceForPreview(
  source: string,
  outline: readonly ReactPageJsxNode[] = parseReactPageJsx(source).outline,
): ReactPageJsxSourceChangeResult {
  const edits: Array<{ start: number; end: number; text: string }> = [];
  for (const node of flattenReactPageJsxOutline(outline)) {
    const additions: string[] = [];
    if (!node.attributes['data-shenbi-node-id']) {
      additions.push(`data-shenbi-node-id="${escapeJsxAttributeLiteral(node.id)}"`);
    }
    if (!node.attributes['data-shenbi-component-type']) {
      additions.push(`data-shenbi-component-type="${escapeJsxAttributeLiteral(node.tagName)}"`);
    }
    if (additions.length === 0) {
      continue;
    }
    edits.push({
      start: node.insertAttributePosition,
      end: node.insertAttributePosition,
      text: ` ${additions.join(' ')}`,
    });
  }

  if (edits.length === 0) {
    return { source, changed: false };
  }
  return { source: applyTextEdits(source, edits), changed: true };
}

export function applyReactPageJsxPropsPatch(
  source: string,
  outline: readonly ReactPageJsxNode[],
  nodeId: string | undefined,
  patch: Record<string, unknown>,
): ReactPageJsxSourceChangeResult {
  const node = findReactPageJsxNode(outline, nodeId);
  if (!node) {
    return { source, changed: false, reason: 'No JSX element selected.' };
  }

  const edits: Array<{ start: number; end: number; text: string }> = [];
  const additions: string[] = [];
  for (const [name, value] of Object.entries(patch)) {
    const attribute = node.attributes[name];
    if (value === undefined) {
      if (attribute) {
        edits.push({ start: attribute.start, end: attribute.end, text: '' });
      }
      continue;
    }
    const text = formatJsxAttribute(name, value);
    if (attribute) {
      edits.push({ start: attribute.start, end: attribute.end, text });
    } else {
      additions.push(text);
    }
  }

  if (additions.length > 0) {
    edits.push({
      start: node.insertAttributePosition,
      end: node.insertAttributePosition,
      text: ` ${additions.join(' ')}`,
    });
  }

  if (edits.length === 0) {
    return { source, changed: false };
  }

  return { source: applyTextEdits(source, edits), changed: true };
}

function normalizeJsxExpressionSource(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const raw = String(value).trim();
  if (!raw) {
    return undefined;
  }
  if (raw.startsWith('{') && raw.endsWith('}')) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function formatJsxEventAttribute(name: string, expression: string): string {
  return `${name}={${expression}}`;
}

export function applyReactPageJsxEventsPatch(
  source: string,
  outline: readonly ReactPageJsxNode[],
  nodeId: string | undefined,
  patch: Record<string, unknown>,
): ReactPageJsxSourceChangeResult {
  const node = findReactPageJsxNode(outline, nodeId);
  if (!node) {
    return { source, changed: false, reason: 'No JSX element selected.' };
  }

  const edits: Array<{ start: number; end: number; text: string }> = [];
  const additions: string[] = [];
  for (const [name, value] of Object.entries(patch)) {
    const attribute = node.attributes[name];
    const expression = normalizeJsxExpressionSource(value);
    if (!expression) {
      if (attribute) {
        edits.push({ start: attribute.start, end: attribute.end, text: '' });
      }
      continue;
    }
    const text = formatJsxEventAttribute(name, expression);
    if (attribute) {
      edits.push({ start: attribute.start, end: attribute.end, text });
    } else {
      additions.push(text);
    }
  }

  if (additions.length > 0) {
    edits.push({
      start: node.insertAttributePosition,
      end: node.insertAttributePosition,
      text: ` ${additions.join(' ')}`,
    });
  }

  if (edits.length === 0) {
    return { source, changed: false };
  }
  return { source: applyTextEdits(source, edits), changed: true };
}

function escapeJsxText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatJsxChildren(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') {
    return escapeJsxText(String(value));
  }
  return `{${formatExpressionValue(value)}}`;
}

export function applyReactPageJsxChildrenPatch(
  source: string,
  outline: readonly ReactPageJsxNode[],
  nodeId: string | undefined,
  children: unknown,
): ReactPageJsxSourceChangeResult {
  const node = findReactPageJsxNode(outline, nodeId);
  if (!node || node.childrenStart === undefined || node.childrenEnd === undefined) {
    return { source, changed: false, reason: 'Selected JSX element cannot contain children.' };
  }
  if (node.children.length > 0) {
    return {
      source,
      changed: false,
      reason: 'Selected JSX element contains nested JSX children.',
    };
  }
  return {
    source: applyTextEdits(source, [
      {
        start: node.childrenStart,
        end: node.childrenEnd,
        text: formatJsxChildren(children),
      },
    ]),
    changed: true,
  };
}

function getLineIndent(source: string, position: number): string {
  const lineStart = source.lastIndexOf('\n', Math.max(0, position - 1)) + 1;
  const line = source.slice(lineStart, position);
  return line.match(/^\s*/)?.[0] ?? '';
}

export function insertReactPageJsxSnippet(
  source: string,
  outline: readonly ReactPageJsxNode[],
  nodeId: string | undefined,
  snippet: string,
): ReactPageJsxSourceChangeResult {
  const node = findReactPageJsxNode(outline, nodeId);
  if (!node) {
    return { source, changed: false, reason: 'Select a JSX element before inserting.' };
  }
  const baseIndent = getLineIndent(source, node.start);
  const childIndent = `${baseIndent}  `;
  const normalizedSnippet = snippet
    .split('\n')
    .map((line) => (line.trim() ? `${childIndent}${line}` : line))
    .join('\n');
  const insertText =
    node.childrenEnd !== undefined
      ? `\n${normalizedSnippet}\n${baseIndent}`
      : `\n${normalizedSnippet}`;
  const insertPosition = node.childrenEnd ?? node.end;
  return {
    source: applyTextEdits(source, [
      { start: insertPosition, end: insertPosition, text: insertText },
    ]),
    changed: true,
  };
}

export function createReactPageComponentSnippet(componentType: string): string {
  switch (componentType) {
    case 'Card':
      return '<Card title="新卡片">\n  <Typography.Text>内容</Typography.Text>\n</Card>';
    case 'Button':
      return '<Button type="primary">按钮</Button>';
    case 'Typography.Text':
      return '<Typography.Text>文本</Typography.Text>';
    case 'Space':
      return '<Space>\n  <Button>操作</Button>\n</Space>';
    case 'Divider':
      return '<Divider />';
    default:
      return `<${componentType} />`;
  }
}
