import type { ExpressionDialogCalculatePayload, ExpressionDialogCalculateResult } from './types';

export const EXPRESSION_DIALOG_HOST_COMMAND_IDS = {
  calculate: 'locode.expression.calculate',
} as const;

type CalculateExecutor = (
  payload: ExpressionDialogCalculatePayload,
) => ExpressionDialogCalculateResult | Promise<ExpressionDialogCalculateResult>;

type HostCommandExecutor = (commandId: string, payload?: unknown) => unknown | Promise<unknown>;

let executor: CalculateExecutor | undefined;
let hostCommandExecutor: HostCommandExecutor | undefined;

export function setExpressionCalculateService(fn: CalculateExecutor | undefined): void {
  executor = fn;
}

export function getExpressionCalculateService(): CalculateExecutor | undefined {
  return executor;
}

export function setExpressionCalculateHostCommandExecutor(
  fn: HostCommandExecutor | undefined,
): void {
  hostCommandExecutor = fn;
}

export async function defaultExpressionCalculate(
  payload: ExpressionDialogCalculatePayload,
): Promise<ExpressionDialogCalculateResult> {
  if (!hostCommandExecutor) {
    return undefined;
  }
  return (await hostCommandExecutor(
    EXPRESSION_DIALOG_HOST_COMMAND_IDS.calculate,
    payload,
  )) as ExpressionDialogCalculateResult;
}
