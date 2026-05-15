import type { ExpressionDialogCalculatePayload, ExpressionDialogCalculateResult } from './types';

const DEFAULT_FORMULA_API_PATH = '/apis/res/check/testFormula';

type CalculateExecutor = (
  payload: ExpressionDialogCalculatePayload,
) => ExpressionDialogCalculateResult | Promise<ExpressionDialogCalculateResult>;

let executor: CalculateExecutor | undefined;

export function setExpressionCalculateService(fn: CalculateExecutor | undefined): void {
  executor = fn;
}

export function getExpressionCalculateService(): CalculateExecutor | undefined {
  return executor;
}

export async function defaultExpressionCalculate(
  payload: ExpressionDialogCalculatePayload,
): Promise<ExpressionDialogCalculateResult> {
  const { value, variables } = payload;
  const params = Array.isArray(variables)
    ? variables.reduce<Record<string, string>>((data, item) => {
        const key = String(item.key ?? item.name ?? '').trim();
        if (key) {
          data[key] = String(item.value ?? '');
        }
        return data;
      }, {})
    : {};

  const response = await fetch(DEFAULT_FORMULA_API_PATH, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ formula: value, params }),
  });

  const result = (await response.json()) as { code?: number; data?: unknown };
  return result?.code === 0
    ? `计算结果：${result.data ?? '暂无结果'}`
    : undefined;
}
