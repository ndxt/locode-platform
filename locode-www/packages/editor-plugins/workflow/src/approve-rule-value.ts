/**
 * 审批规则值契约（A3-2，workflow-approve-mode-plan §4.3/§4.4/§4.5）：
 * optParam JSON 的 approve 键 —— {mode, param, reject, maxChainLength}。
 * 纯逻辑零 UI 依赖（组件与测试共用），与后端 ApproveRule/PageBindingSupport 对齐。
 */

/** 审批模式（与后端 ApproveRule 对齐：S 会签 / O 或签 / W 票决 / L 逐层 / F 自由链） */
export type ApproveRuleMode = 'S' | 'O' | 'W' | 'L' | 'F';

/** 结构化审批规则（序列化目标：optParam.approve） */
export interface ApproveRuleValue {
  mode: ApproveRuleMode;
  param?: string | undefined;
  reject?: string | undefined;
  maxChainLength?: number | undefined;
}

/** 解析 optParam.approve 键（非法形态归 null = 非审批节点） */
export function parseApproveRuleValue(value: unknown): ApproveRuleValue | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const raw = value as Record<string, unknown>;
  const mode = raw.mode;
  if (mode !== 'S' && mode !== 'O' && mode !== 'W' && mode !== 'L' && mode !== 'F') {
    return null;
  }
  const param = typeof raw.param === 'string' && raw.param.trim() ? raw.param.trim() : undefined;
  const reject =
    typeof raw.reject === 'string' && raw.reject.trim() ? raw.reject.trim() : undefined;
  const maxChainLength =
    typeof raw.maxChainLength === 'number' && Number.isFinite(raw.maxChainLength)
      ? raw.maxChainLength
      : undefined;
  return { mode, param, reject, maxChainLength };
}

/** 序列化（mode 必带；空 param 不写；reject 缺省 end 不写——后端归一） */
export function serializeApproveRuleValue(rule: ApproveRuleValue): Record<string, unknown> {
  const result: Record<string, unknown> = { mode: rule.mode };
  if (rule.param?.trim()) {
    result.param = rule.param.trim();
  }
  if (rule.reject && rule.reject !== 'end') {
    result.reject = rule.reject;
  }
  if (typeof rule.maxChainLength === 'number' && rule.maxChainLength > 0) {
    result.maxChainLength = rule.maxChainLength;
  }
  return result;
}

/** 前端轻量校验（发布侧以后端 PageBindingSupport.validateApproveFormat 为准） */
export function validateApproveRuleValue(rule: ApproveRuleValue | null): string | undefined {
  if (!rule) {
    return undefined;
  }
  if (rule.mode === 'W') {
    if (!rule.param) {
      return '票决模式需填写参数（比率 0~1 或整数票数）';
    }
    const numeric = Number(rule.param);
    // 与后端 validateApproveFormat 对齐：>0；<1 为比率；≥1 必须整数票数
    if (!Number.isFinite(numeric) || numeric <= 0 || (numeric >= 1 && !Number.isInteger(numeric))) {
      return '票决参数应为 0~1 的比率或 ≥1 的整数票数';
    }
  }
  if (rule.mode === 'L' && !rule.param) {
    return '逐层模式需填写人员列表变量名';
  }
  if (rule.mode === 'F' && !rule.param) {
    return '自由链模式需填写首审人（userCode / 变量 / 人员公式）';
  }
  return undefined;
}
