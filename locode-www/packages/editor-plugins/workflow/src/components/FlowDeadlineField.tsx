import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { Field, SelectField, SwitchField } from './FlowFields';
import { FlowBusinessField } from './FlowBusinessField';
import type { FlowDeadlineFieldProps, FlowTimeConstraintOption } from '../types';

export const FLOW_EXPIRE_OPTIONS: FlowTimeConstraintOption[] = [
  {
    value: 'O',
    get label() {
      return workflowText('flowDeadlineField.FLOW_EXPIRE_OPTIONS.label.noAction');
    },
  },
  {
    value: 'N',
    get label() {
      return workflowText('flowDeadlineField.FLOW_EXPIRE_OPTIONS.label.notifyOnly');
    },
  },
  {
    value: 'C',
    get label() {
      return workflowText('flowDeadlineField.FLOW_EXPIRE_OPTIONS.label.forceSubmission');
    },
  },
  {
    value: 'E',
    get label() {
      return workflowText('flowDeadlineField.FLOW_EXPIRE_OPTIONS.label.terminateWorkflow');
    },
  },
  {
    value: 'A',
    get label() {
      return workflowText('flowDeadlineField.FLOW_EXPIRE_OPTIONS.label.callApi');
    },
  },
];

export const FLOW_LIMIT_TYPE_OPTIONS: FlowTimeConstraintOption[] = [
  {
    value: 'N',
    get label() {
      return workflowText('flowDeadlineField.FLOW_LIMIT_TYPE_OPTIONS.label.noTimeLimit');
    },
  },
  {
    value: 'F',
    get label() {
      return workflowText('flowDeadlineField.FLOW_LIMIT_TYPE_OPTIONS.label.fixedInstanceTimeLimit');
    },
  },
  {
    value: 'C',
    get label() {
      return workflowText('flowDeadlineField.FLOW_LIMIT_TYPE_OPTIONS.label.fixedNodeTimeLimit');
    },
  },
  {
    value: 'H',
    get label() {
      return workflowText(
        'flowDeadlineField.FLOW_LIMIT_TYPE_OPTIONS.label.inheritAnotherNodeSTimeLimit',
      );
    },
  },
];

export const FLOW_IGNORE_LIMIT_TYPE_OPTION: FlowTimeConstraintOption[] = [
  {
    value: 'I',
    get label() {
      return workflowText('flowDeadlineField.FLOW_IGNORE_LIMIT_TYPE_OPTION.label.ignore');
    },
  },
];

export const FLOW_INHERIT_TYPE_OPTIONS: FlowTimeConstraintOption[] = [
  {
    value: '0',
    get label() {
      return workflowText('flowDeadlineField.FLOW_INHERIT_TYPE_OPTIONS.label.doNotInherit');
    },
  },
  {
    value: '1',
    get label() {
      return workflowText('flowDeadlineField.FLOW_INHERIT_TYPE_OPTIONS.label.inheritPreviousNode');
    },
  },
  {
    value: '2',
    get label() {
      return workflowText('flowDeadlineField.FLOW_INHERIT_TYPE_OPTIONS.label.inheritSpecifiedNode');
    },
  },
];

export const FLOW_CAN_IGNORE_OPTIONS: FlowTimeConstraintOption[] = [
  {
    value: 'T',
    get label() {
      return workflowText('flowDeadlineField.FLOW_CAN_IGNORE_OPTIONS.label.allowed');
    },
  },
  {
    value: 'F',
    get label() {
      return workflowText('flowDeadlineField.FLOW_CAN_IGNORE_OPTIONS.label.notAllowed');
    },
  },
];

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim().length === 0;
}

export function FlowDeadlineField({
  values,
  showLimitType = false,
  showInherit = false,
  showExpire = true,
  showCanIgnore = false,
  showIgnoreLimitOption = false,
  warningVisibility = 'when-expire-active',
  fieldError,
  required = true,
  onChange,
}: FlowDeadlineFieldProps) {
  const locale = useCurrentLocale();
  const inheritType = typeof values.inheritType === 'string' ? values.inheritType : '';
  const expireOpt = typeof values.expireOpt === 'string' ? values.expireOpt : '';
  const shouldShowTimeLimit =
    !showLimitType || (values.limitType !== 'N' && values.limitType !== 'I');
  const shouldShowWarning =
    expireOpt !== 'O' && (warningVisibility === 'always' || Boolean(expireOpt));
  const timeLimitError =
    fieldError?.('timeLimit') ??
    (required && shouldShowTimeLimit && isBlank(values.timeLimit)
      ? workflowText('flowDeadlineField.timeLimitError.enterATimeLimit')
      : undefined);
  const warningError =
    fieldError?.('warningParam') ??
    (shouldShowWarning && isBlank(values.warningParam)
      ? workflowText('flowDeadlineField.warningError.enterTheAdvanceWarningTime')
      : undefined);
  const expireCallApiError =
    fieldError?.('expireCallApi') ??
    (expireOpt === 'A' && isBlank(values.expireCallApi)
      ? workflowText('flowDeadlineField.expireCallApiError.selectAnApi')
      : undefined);
  const inheritNodeCodeError =
    fieldError?.('inheritNodeCode') ??
    (required && inheritType === '2' && isBlank(values.inheritNodeCode)
      ? workflowText('flowDeadlineField.inheritNodeCodeError.selectANodeToInheritFrom')
      : undefined);

  return (
    <>
      {showLimitType ? (
        <SelectField
          label={workflowText('flowDeadlineField.FlowDeadlineField.label.timeLimitType')}
          value={values.limitType}
          options={
            showIgnoreLimitOption
              ? [...FLOW_IGNORE_LIMIT_TYPE_OPTION, ...FLOW_LIMIT_TYPE_OPTIONS]
              : FLOW_LIMIT_TYPE_OPTIONS
          }
          onChange={(value) => onChange({ limitType: value })}
        />
      ) : null}
      {shouldShowTimeLimit ? (
        <Field
          label={workflowText('flowDeadlineField.FlowDeadlineField.label.timeLimit')}
          value={values.timeLimit}
          placeholder={workflowText('flowDeadlineField.FlowDeadlineField.placeholder.eG3d4h30m')}
          required={required}
          error={timeLimitError}
          onChange={(value) => onChange({ timeLimit: value })}
        />
      ) : null}
      {showInherit ? (
        <>
          <SelectField
            label={workflowText('flowDeadlineField.FlowDeadlineField.label.timeInheritance')}
            value={values.inheritType}
            options={FLOW_INHERIT_TYPE_OPTIONS}
            onChange={(value) => onChange({ inheritType: value })}
          />
          {inheritType === '2' ? (
            <Field
              label={workflowText('flowDeadlineField.FlowDeadlineField.label.inheritedNode')}
              value={values.inheritNodeCode}
              required={required}
              error={inheritNodeCodeError}
              onChange={(value) => onChange({ inheritNodeCode: value })}
            />
          ) : null}
        </>
      ) : null}
      {showExpire ? (
        <>
          <SelectField
            label={workflowText('flowDeadlineField.FlowDeadlineField.label.overdueAction')}
            value={values.expireOpt}
            options={FLOW_EXPIRE_OPTIONS}
            onChange={(value) => onChange({ expireOpt: value })}
          />
          {shouldShowWarning ? (
            <Field
              label={workflowText('flowDeadlineField.FlowDeadlineField.label.advanceWarningTime')}
              value={values.warningParam}
              placeholder={workflowText(
                'flowDeadlineField.FlowDeadlineField.placeholder.eG3d4h30m',
              )}
              required
              error={warningError}
              onChange={(value) => onChange({ warningParam: value })}
            />
          ) : null}
          {expireOpt === 'A' ? (
            <FlowBusinessField
              label={workflowText('flowDeadlineField.FlowDeadlineField.label.api')}
              source="api"
              value={values.expireCallApi}
              required
              error={expireCallApiError}
              onChange={(value) => onChange({ expireCallApi: value })}
            />
          ) : null}
        </>
      ) : null}
      {showCanIgnore ? (
        <SwitchField
          label={workflowText(
            'flowDeadlineField.FlowDeadlineField.label.allowExecutionToBeSkipped',
          )}
          value={values.canIgnore === true}
          onChange={(value) => onChange({ canIgnore: value })}
        />
      ) : null}
    </>
  );
}
