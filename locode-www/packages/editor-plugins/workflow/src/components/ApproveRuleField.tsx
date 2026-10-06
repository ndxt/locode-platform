import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import { Button, Checkbox, Input, Radio, Select } from 'antd';
import { Trash2 } from 'lucide-react';
import { Field, SelectField } from './FlowFields';
import {
  parseApproveRuleValue,
  serializeApproveRuleValue,
  validateApproveRuleValue,
  type ApproveRuleMode,
  type ApproveRuleValue,
} from '../approve-rule-value';

/**
 * 审批规则结构化编辑（A3-2，workflow-approve-mode-plan §4.3/§4.4/§4.5）：
 * optParam JSON 的 approve 键 —— {mode, param, reject, maxChainLength, urge}，
 * 与 viewPageId/params 同居（PageBinding JSON）。后端 PageBindingSupport
 * 发布时校验（W 票决参数形态 / L 列表变量名 / F 首审人必填）。
 * urge.dailyLimit 为催办限次：催办与系统超时预警同概念（同一定时提醒通道），
 * 该值是节点每日提醒合计上限，留空不限。
 */
export type { ApproveRuleMode, ApproveRuleValue } from '../approve-rule-value';

const APPROVE_MODE_OPTIONS: Array<{ value: ApproveRuleMode; label: string }> = [
  {
    value: 'S',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_MODE_OPTIONS.label.countersignAllApproversMustAgree',
      );
    },
  },
  {
    value: 'O',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_MODE_OPTIONS.label.anyApprovalOneAgreementIsSufficient',
      );
    },
  },
  {
    value: 'W',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_MODE_OPTIONS.label.votingAgreementsMustReachTheThreshold',
      );
    },
  },
  {
    value: 'L',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_MODE_OPTIONS.label.sequentialApproveInPersonnelListOrder',
      );
    },
  },
  {
    value: 'F',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_MODE_OPTIONS.label.freeChainTheFirstApproverMayForwardAfter',
      );
    },
  },
];

const APPROVE_REJECT_OPTIONS = [
  {
    value: 'end',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_REJECT_OPTIONS.label.endReviewTerminateTheWorkflow',
      );
    },
  },
  {
    value: 'toStart',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_REJECT_OPTIONS.label.returnToInitiatorFirstNode',
      );
    },
  },
  {
    value: 'toPrev',
    get label() {
      return workflowText('approveRuleField.APPROVE_REJECT_OPTIONS.label.returnToPreviousNode');
    },
  },
  {
    value: 'route',
    get label() {
      return workflowText(
        'approveRuleField.APPROVE_REJECT_OPTIONS.label.followRejectionEdgeSplitApprovalAndRejectionPaths',
      );
    },
  },
];

/**
 * 审批规则编辑面板（C 节点属性面板"审批规则"区）：
 * value 为 optParam JSON 中解析出的 approve 键对象；onChange(null) 表示移除审批规则。
 */
export function ApproveRuleField({
  value,
  disabled,
  onChange,
}: {
  value: unknown;
  disabled?: boolean | undefined;
  onChange: (value: ApproveRuleValue | null) => void;
}) {
  const locale = useCurrentLocale();
  const rule = parseApproveRuleValue(value);
  const [draft, setDraft] = React.useState<ApproveRuleValue | null>(rule);
  // E-6：L 逐层人员来源（变量/表达式 vs 指定有序人员列表）——初始按 param 是否
  // 含逗号推断（字面列表兜底由后端 resolveUserList 支持）
  const [lSource, setLSource] = React.useState<'variable' | 'users'>(() =>
    rule?.param?.includes(',') ? 'users' : 'variable',
  );

  // 外部值变化时同步草稿（宏落点/撤销重做）
  React.useEffect(() => {
    setDraft(parseApproveRuleValue(value));
  }, [value]);
  // 模式切换时重推断人员来源（参数编辑不打断用户的来源选择）
  React.useEffect(() => {
    setLSource(draft?.param?.includes(',') ? 'users' : 'variable');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.mode]);

  if (!draft) {
    return (
      <Button
        size="small"
        type="dashed"
        disabled={Boolean(disabled)}
        onClick={() => onChange({ mode: 'S', reject: 'end' })}
      >
        {workflowText('approveRuleField.ApproveRuleField.useAsAnApprovalNode')}
      </Button>
    );
  }

  const commit = (patch: Partial<ApproveRuleValue>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onChange(next);
  };

  const error = validateApproveRuleValue(draft);

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <SelectField
        label={workflowText('approveRuleField.ApproveRuleField.label.approvalMode')}
        value={draft.mode}
        options={APPROVE_MODE_OPTIONS}
        required
        disabled={Boolean(disabled)}
        onChange={(mode) => {
          const nextMode = mode as ApproveRuleMode;
          // 切换模式时清理不匹配的参数（W/L/F 需重新填写）
          const patch: Partial<ApproveRuleValue> = { mode: nextMode, param: undefined };
          if (nextMode === 'W') {
            patch.param = '2';
          }
          if (nextMode === 'L') {
            patch.param = 'approverList';
          }
          commit(patch);
        }}
      />
      {draft.mode === 'W' ? (
        <Field
          label={workflowText('approveRuleField.ApproveRuleField.label.votingThreshold')}
          value={draft.param ?? ''}
          placeholder={workflowText(
            'approveRuleField.ApproveRuleField.placeholder.ratioEGEnter067For2',
          )}
          disabled={Boolean(disabled)}
          onChange={(param) => commit({ param })}
        />
      ) : null}
      {draft.mode === 'L' ? (
        <div className="flow-config__field" data-field="approve-layer-source">
          <span className="flow-config__field-label">
            {workflowText('approveRuleField.ApproveRuleField.sequentialApproverSource')}
          </span>
          <Radio.Group
            size="small"
            disabled={Boolean(disabled)}
            value={lSource}
            optionType="button"
            options={[
              {
                value: 'variable',
                get label() {
                  return workflowText(
                    'approveRuleField.ApproveRuleField.options.label.variableExpression',
                  );
                },
              },
              {
                value: 'users',
                get label() {
                  return workflowText(
                    'approveRuleField.ApproveRuleField.options.label.specifiedPersonnelOrdered',
                  );
                },
              },
            ]}
            onChange={(e) => {
              const next = e.target.value as 'variable' | 'users';
              setLSource(next);
              if (next === 'users') {
                // 切到指定人员：逗号形态保留，变量名清空重填
                commit({ param: draft.param?.includes(',') ? draft.param : undefined });
              }
            }}
          />
          {lSource === 'variable' ? (
            <Field
              label={workflowText(
                'approveRuleField.ApproveRuleField.label.approverListVariableName',
              )}
              value={draft.param ?? ''}
              placeholder={workflowText(
                'approveRuleField.ApproveRuleField.placeholder.workflowVariableContainingTheApproverListEG',
              )}
              disabled={Boolean(disabled)}
              onChange={(param) => commit({ param })}
            />
          ) : (
            <Select
              mode="tags"
              size="small"
              style={{ width: '100%', marginTop: 4 }}
              disabled={Boolean(disabled)}
              open={false}
              value={
                draft.param
                  ? draft.param
                      .split(',')
                      .map((item) => item.trim())
                      .filter(Boolean)
                  : []
              }
              placeholder={workflowText(
                'approveRuleField.ApproveRuleField.placeholder.enterUserCodesInApprovalOrderEnterTo',
              )}
              onChange={(values) => commit({ param: values.join(',') || undefined })}
            />
          )}
        </div>
      ) : null}
      {draft.mode === 'F' ? (
        <Field
          label={workflowText('approveRuleField.ApproveRuleField.label.firstApprover')}
          value={draft.param ?? ''}
          placeholder={workflowText(
            'approveRuleField.ApproveRuleField.placeholder.usercodeWorkflowVariablePersonnelFormulaEGInitiator',
          )}
          disabled={Boolean(disabled)}
          onChange={(param) => commit({ param })}
        />
      ) : null}
      <SelectField
        label={workflowText('approveRuleField.ApproveRuleField.label.rejectionPolicy')}
        value={draft.reject ?? 'end'}
        options={APPROVE_REJECT_OPTIONS}
        disabled={Boolean(disabled)}
        onChange={(reject) => commit({ reject })}
      />
      <div className="flow-config__field" data-field="approve-urge-daily-limit">
        <span className="flow-config__field-label">
          {workflowText('approveRuleField.ApproveRuleField.dailyReminderLimit')}
        </span>
        <Input
          size="small"
          style={{ width: '100%' }}
          disabled={Boolean(disabled)}
          value={draft.urge?.dailyLimit ?? ''}
          placeholder={workflowText(
            'approveRuleField.ApproveRuleField.placeholder.leaveEmptyForUnlimitedDailyTotalSharedWith',
          )}
          onChange={(e) => {
            const raw = e.target.value.trim();
            const numeric = Number(raw);
            commit({
              urge: raw && Number.isFinite(numeric) ? { dailyLimit: numeric } : undefined,
            });
          }}
        />
      </div>
      <div className="flow-config__field" data-field="approve-flags">
        <Checkbox
          disabled={Boolean(disabled)}
          checked={draft.dedup !== false}
          onChange={(e) => commit({ dedup: e.target.checked ? undefined : false })}
        >
          {workflowText(
            'approveRuleField.ApproveRuleField.reuseTheSamePersonSApprovalAlreadyAgreed',
          )}
        </Checkbox>
        <Checkbox
          disabled={Boolean(disabled)}
          checked={draft.allowBlankSubmit === true}
          onChange={(e) => commit({ allowBlankSubmit: e.target.checked ? true : undefined })}
        >
          {workflowText(
            'approveRuleField.ApproveRuleField.allowSubmissionWithoutADecisionDirectCallFrom',
          )}
        </Checkbox>
        <Checkbox
          disabled={Boolean(disabled)}
          checked={draft.opinionRequired === true}
          onChange={(e) => commit({ opinionRequired: e.target.checked ? true : undefined })}
        >
          {workflowText('approveRuleField.ApproveRuleField.requireAnOpinionWhenRejecting')}
        </Checkbox>
      </div>
      {draft.mode === 'L' || draft.mode === 'F' ? (
        <div className="flow-config__field" data-field="approve-max-chain">
          <span className="flow-config__field-label">
            {workflowText(
              'approveRuleField.ApproveRuleField.maximumChainLengthOptionalPreventsCircularAdditionalApprovals',
            )}
          </span>
          <Input
            size="small"
            style={{ width: '100%' }}
            disabled={Boolean(disabled)}
            value={draft.maxChainLength ?? ''}
            placeholder={workflowText(
              'approveRuleField.ApproveRuleField.placeholder.leaveEmptyForUnlimited',
            )}
            onChange={(e) => {
              const raw = e.target.value.trim();
              const numeric = Number(raw);
              commit({ maxChainLength: raw && Number.isFinite(numeric) ? numeric : undefined });
            }}
          />
        </div>
      ) : null}
      {error ? <div style={{ color: '#d46b08', fontSize: 12 }}>{error}</div> : null}
      <div style={{ color: 'var(--flow-field-hint, #98a2b3)', fontSize: 12 }}>
        {workflowText(
          'approveRuleField.ApproveRuleField.edgeConventionTheFirstEdgeDefaultsToApproval',
        )}
      </div>
      <Button
        size="small"
        icon={<Trash2 size={12} />}
        disabled={Boolean(disabled)}
        onClick={() => onChange(null)}
      >
        {workflowText('approveRuleField.ApproveRuleField.removeApprovalRule')}
      </Button>
    </div>
  );
}
