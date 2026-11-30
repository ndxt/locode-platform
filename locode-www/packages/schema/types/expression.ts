export type JSExpression = string;

export interface JSFunctionDef {
  type: 'JSFunction';
  params?: string[];
  body: string;
}

export interface SchemaRender {
  type: 'SchemaRender';
  schema: unknown;
}

export type Primitive = string | number | boolean | null | undefined;

export interface PropObject {
  [key: string]: PropValue;
}

export interface PropArray extends Array<PropValue> {}

export type PropValue =
  | Primitive
  | JSExpression
  | JSFunctionDef
  | SchemaRender
  | PropObject
  | PropArray;

export interface ExpressionContext {
  /** Owning application supplied by the page host. */
  app?: Readonly<{ applicationId: string }>;
  state: Record<string, any>;
  params: Record<string, any>;
  computed: Record<string, any>;
  ds: Record<string, any>;
  utils: Record<string, any>;
  refs: Record<string, any>;
  event?: any;
  loop?: Record<string, any>;
  watch?: {
    newValue: any;
    oldValue: any;
  };
  [key: string]: any;
}

const EXPRESSION_WRAPPER_RE = /^\s*\{\{([\s\S]*)\}\}\s*$/;
const EXPRESSION_PATH_DEP_RE =
  /\b(app|state|params|computed|ds|refs|utils|event|watch|response|item|loop)(?:(?:\.|\?\.)[A-Za-z_$][\w$]*)+/g;

export function isExpressionString(value: unknown): value is string {
  return typeof value === 'string' && EXPRESSION_WRAPPER_RE.test(value);
}

export function getExpressionSource(raw: string): string {
  const match = raw.match(EXPRESSION_WRAPPER_RE);
  if (match) {
    return match[1]?.trim() ?? '';
  }
  return raw.trim();
}

function normalizeExpressionPath(path: string): string {
  return path.replace(/\?\./g, '.');
}

function trimCalledSegment(path: string, source: string, sourceIndex: number): string {
  let output = path;
  while (output.includes('.')) {
    const nextChar = source[sourceIndex + output.length];
    if (nextChar !== '(') {
      break;
    }
    const lastDotIndex = output.lastIndexOf('.');
    if (lastDotIndex <= 0) {
      break;
    }
    output = output.slice(0, lastDotIndex);
  }
  return output;
}

export function extractExpressionDependencies(rawExpr: string): string[] {
  const expr = getExpressionSource(rawExpr);
  if (!expr) {
    return [];
  }

  const output = new Set<string>();
  const matches = expr.matchAll(EXPRESSION_PATH_DEP_RE);
  for (const match of matches) {
    const fullPath = match[0];
    const index = match.index;
    if (!fullPath || index == null) {
      continue;
    }
    const normalized = normalizeExpressionPath(fullPath);
    const trimmed = trimCalledSegment(normalized, expr, index);
    if (trimmed.includes('.')) {
      output.add(trimmed);
    }
  }

  return [...output];
}
