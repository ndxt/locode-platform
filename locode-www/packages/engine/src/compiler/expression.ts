import {
  extractExpressionDependencies,
  getExpressionSource,
  isExpressionString,
  type ExpressionContext,
  type JSFunctionDef,
  type PropValue,
} from '@shenbi/schema';
import type { CompiledExpression } from '../types/contracts';

type LegacyJSExpressionDef = { __type: 'JSExpression'; value: string };
type LegacyJSFunctionDef = { __type: 'JSFunction'; params?: string[]; body: string };

type MaybeJSExpressionDef = LegacyJSExpressionDef | { type: 'JSExpression'; value: string };
type MaybeJSFunctionDef = LegacyJSFunctionDef | JSFunctionDef;

const VALID_IDENTIFIER_RE = /^[A-Za-z_$][\w$]*$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function shouldAutoReturn(body: string): boolean {
  const trimmed = body.trim();
  if (!trimmed) {
    return false;
  }
  if (/\breturn\b/.test(trimmed)) {
    return false;
  }

  const normalized = trimmed.replace(/;+\s*$/, '');
  if (normalized.includes(';')) {
    return false;
  }
  if (/\b(const|let|var|if|for|while|switch|try|catch|function|class)\b/.test(normalized)) {
    return false;
  }
  return true;
}

function normalizeFunctionBody(body: string): string {
  const trimmed = body.trim();
  if (!trimmed) {
    return body;
  }
  if (!shouldAutoReturn(trimmed)) {
    return body;
  }
  const normalized = trimmed.replace(/;+\s*$/, '');
  return `return (${normalized});`;
}

export function isExpression(value: unknown): value is string {
  return isExpressionString(value);
}

function isJSExpressionDef(value: unknown): value is MaybeJSExpressionDef {
  if (!isObject(value)) {
    return false;
  }
  return (
    (value.type === 'JSExpression' || value.__type === 'JSExpression') &&
    typeof value.value === 'string'
  );
}

function isJSFunctionDef(value: unknown): value is MaybeJSFunctionDef {
  if (!isObject(value)) {
    return false;
  }
  const type = value.type ?? value.__type;
  return type === 'JSFunction' && typeof value.body === 'string';
}

export function extractDeps(rawExpr: string): string[] {
  return extractExpressionDependencies(rawExpr);
}

function createExpressionExecutor(expr: string): (ctx: ExpressionContext) => any {
  if (!expr) {
    return () => undefined;
  }

  let evaluator: ((ctx: ExpressionContext) => any) | null = null;
  try {
    evaluator = new Function(
      'ctx',
      `
        try {
          const scope = ctx ?? {};
          return (function(__scope) {
            with (__scope) {
              return (${expr});
            }
          })(scope);
        } catch (_error) {
          return undefined;
        }
      `,
    ) as (ctx: ExpressionContext) => any;
  } catch (_error) {
    evaluator = null;
  }

  if (!evaluator) {
    return () => undefined;
  }
  return (ctx: ExpressionContext) => evaluator?.(ctx) ?? undefined;
}

export function compileExpression(raw: string): CompiledExpression {
  const expr = getExpressionSource(raw);
  return {
    raw,
    deps: extractDeps(raw),
    fn: createExpressionExecutor(expr),
  };
}

export function compileJSFunction(
  params: string[],
  body: string,
): (ctx: ExpressionContext, ...args: any[]) => any {
  const safeParams = params.map((param, index) =>
    VALID_IDENTIFIER_RE.test(param) ? param : `arg${index}`,
  );

  let compiled: ((ctx: ExpressionContext, ...args: any[]) => any) | null = null;
  try {
    compiled = new Function(
      'ctx',
      ...safeParams,
      `
        try {
          const scope = ctx ?? {};
          return (function(__scope) {
            with (__scope) {
              ${normalizeFunctionBody(body)}
            }
          })(scope);
        } catch (_error) {
          return undefined;
        }
      `,
    ) as (ctx: ExpressionContext, ...args: any[]) => any;
  } catch (_error) {
    compiled = null;
  }

  if (!compiled) {
    return () => undefined;
  }

  return (ctx: ExpressionContext, ...args: any[]) => compiled?.(ctx, ...args) ?? undefined;
}

export function compilePropValue(
  value: PropValue | LegacyJSExpressionDef | LegacyJSFunctionDef | unknown,
): CompiledExpression | ((ctx: ExpressionContext, ...args: any[]) => any) | null {
  if (isExpression(value)) {
    return compileExpression(value);
  }

  if (isJSExpressionDef(value)) {
    return compileExpression(value.value);
  }

  if (isJSFunctionDef(value)) {
    return compileJSFunction(value.params ?? [], value.body);
  }

  return null;
}
