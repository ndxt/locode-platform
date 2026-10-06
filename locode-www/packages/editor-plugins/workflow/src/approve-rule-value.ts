import { workflowText } from './i18n';
/**
 * 审批规则值契约（A3-2，workflow-approve-mode-plan §4.3/§4.4/§4.5）：
 * optParam JSON 的 approve 键 —— {mode, param, reject, maxChainLength, urge,
 * dedup, allowBlankSubmit, opinionRequired}。
 * urge.dailyLimit 为催办限次（与系统超时预警同概念：该节点每日提醒合计上限，缺省不限）。
 * dedup 同人自动沿用（缺省 true）；allowBlankSubmit 允许无结论提交（缺省 false）；
 * opinionRequired 拒绝必填意见（缺省 false）。
 * 纯逻辑零 UI 依赖（组件与测试共用），与后端 ApproveRule/PageBindingSupport 对齐。
 */

/** 审批模式（与后端 ApproveRule 对齐：S 会签 / O 或签 / W 票决 / L 逐层 / F 自由链） */
export type ApproveRuleMode = 'S' | 'O' | 'W' | 'L' | 'F';

/**
 * 催办限次（A5-2，与系统超时预警同概念同通道）：催办与预警同为节点时限的
 * 定时提醒能力，dailyLimit 为该节点每日提醒合计上限（缺省不限次）。
 */
export interface ApproveUrgeValue {
  dailyLimit?: number | undefined;
}

/** 结构化审批规则（序列化目标：optParam.approve） */
export interface ApproveRuleValue {
  mode: ApproveRuleMode;
  param?: string | undefined;
  reject?: string | undefined;
  maxChainLength?: number | undefined;
  urge?: ApproveUrgeValue | undefined;
  /** 同人自动沿用（去重），缺省 true；显式 false 关闭 */
  dedup?: boolean | undefined;
  /** 允许无审批结论提交，缺省 false（必须给结论） */
  allowBlankSubmit?: boolean | undefined;
  /** 拒绝时必须填写审批意见，缺省 false */
  opinionRequired?: boolean | undefined;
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
  // A5-2 催办限次：urge 为对象时保留 dailyLimit（正整数归一，非法忽略；非对象忽略）
  const urge = parseApproveUrgeValue(raw.urge);
  // R4/R5 布尔键原样保留（缺省语义在后端：dedup=true、其余 false；undefined 即未配置）
  const dedup = typeof raw.dedup === 'boolean' ? raw.dedup : undefined;
  const allowBlankSubmit =
    typeof raw.allowBlankSubmit === 'boolean' ? raw.allowBlankSubmit : undefined;
  const opinionRequired =
    typeof raw.opinionRequired === 'boolean' ? raw.opinionRequired : undefined;
  return { mode, param, reject, maxChainLength, urge, dedup, allowBlankSubmit, opinionRequired };
}

/** 解析 urge 键：仅接受对象形态，dailyLimit 正整数归一（与后端 getInteger + <=0 归 null 对齐） */
function parseApproveUrgeValue(value: unknown): ApproveUrgeValue | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const rawDailyLimit = (value as Record<string, unknown>).dailyLimit;
  // 后端 getInteger 兼容数字字符串，此处同口径转换
  const dailyLimit =
    typeof rawDailyLimit === 'number'
      ? rawDailyLimit
      : typeof rawDailyLimit === 'string' && rawDailyLimit.trim()
        ? Number(rawDailyLimit)
        : Number.NaN;
  return Number.isInteger(dailyLimit) && dailyLimit > 0
    ? { dailyLimit }
    : { dailyLimit: undefined };
}

/** 序列化（mode 必带；空 param 不写；reject 缺省 end 不写——后端归一；urge 仅在有合法 dailyLimit 时写回） */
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
  if (rule.urge && Number.isInteger(rule.urge.dailyLimit) && (rule.urge.dailyLimit ?? 0) > 0) {
    result.urge = { dailyLimit: rule.urge.dailyLimit };
  }
  // 布尔键只写非缺省值（dedup 缺省 true 只写 false；其余缺省 false 只写 true）——
  // 显式写缺省值语义等价，省略保持 JSON 干净；非缺省值必须写回防面板编辑丢键
  if (rule.dedup === false) {
    result.dedup = false;
  }
  if (rule.allowBlankSubmit === true) {
    result.allowBlankSubmit = true;
  }
  if (rule.opinionRequired === true) {
    result.opinionRequired = true;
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
      return workflowText(
        'approverulevalue.validateApproveRuleValue.votingModeRequiresARatioFrom0To',
      );
    }
    const numeric = Number(rule.param);
    // 与后端 validateApproveFormat 对齐：>0；<1 为比率；≥1 必须整数票数
    if (!Number.isFinite(numeric) || numeric <= 0 || (numeric >= 1 && !Number.isInteger(numeric))) {
      return workflowText(
        'approverulevalue.validateApproveRuleValue.theVotingThresholdMustBeARatioFrom',
      );
    }
  }
  if (rule.mode === 'L' && !rule.param) {
    return workflowText(
      'approverulevalue.validateApproveRuleValue.sequentialModeRequiresTheVariableNameOfThe',
    );
  }
  if (rule.mode === 'F' && !rule.param) {
    return workflowText(
      'approverulevalue.validateApproveRuleValue.freeChainModeRequiresTheFirstApproverUsercode',
    );
  }
  if (
    rule.urge?.dailyLimit !== undefined &&
    !(Number.isInteger(rule.urge.dailyLimit) && rule.urge.dailyLimit > 0)
  ) {
    return workflowText(
      'approverulevalue.validateApproveRuleValue.theDailyReminderLimitMustBeAPositive',
    );
  }
  return undefined;
}
