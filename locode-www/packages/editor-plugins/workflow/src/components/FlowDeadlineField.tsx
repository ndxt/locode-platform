import React from 'react';
import { Field, SelectField, SwitchField } from './FlowFields';
import { FlowBusinessField } from './FlowBusinessField';

type FlowTimeConstraintOption = {
  value: string;
  label: string;
};

export const FLOW_EXPIRE_OPTIONS: FlowTimeConstraintOption[] = [
  { value: 'O', label: '不处理' },
  { value: 'N', label: '仅通知' },
  { value: 'C', label: '强制提交' },
  { value: 'E', label: '终止流程' },
  { value: 'A', label: '调用API' },
];

export const FLOW_LIMIT_TYPE_OPTIONS: FlowTimeConstraintOption[] = [
  { value: 'N', label: '无期限' },
  { value: 'F', label: '实例固定期限' },
  { value: 'C', label: '节点固定期限' },
  { value: 'H', label: '继承其他节点期限' },
];

export const FLOW_IGNORE_LIMIT_TYPE_OPTION: FlowTimeConstraintOption[] = [
  { value: 'I', label: '忽略' }
];

export const FLOW_INHERIT_TYPE_OPTIONS: FlowTimeConstraintOption[] = [
  { value: '0', label: '不继承' },
  { value: '1', label: '继承前一节点' },
  { value: '2', label: '继承指定节点' },
];

export const FLOW_CAN_IGNORE_OPTIONS: FlowTimeConstraintOption[] = [
  { value: 'T', label: '可以' },
  { value: 'F', label: '不可以' },
];

export interface FlowDeadlineFieldProps {
  values: Record<string, unknown>;
  disabled?: boolean | undefined;
  showLimitType?: boolean | undefined;
  showInherit?: boolean | undefined;
  showExpire?: boolean | undefined;
  showCanIgnore?: boolean | undefined;
  showIgnoreLimitOption?: boolean | undefined;
  warningVisibility?: 'always' | 'when-expire-active' | undefined;
  fieldError?: ((fieldName: string) => string | undefined) | undefined;
  required?: boolean | undefined;
  onChange: (patch: Record<string, unknown>) => void;
}

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim().length === 0;
}

export function FlowDeadlineField({
  values,
  disabled,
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
  const inheritType = typeof values.inheritType === 'string' ? values.inheritType : '';
  const expireOpt = typeof values.expireOpt === 'string' ? values.expireOpt : '';
  const shouldShowTimeLimit =
    !showLimitType || (values.limitType !== 'N' && values.limitType !== 'I');
  const shouldShowWarning =
    expireOpt !== 'O' && (warningVisibility === 'always' || Boolean(expireOpt));
  const timeLimitError =
    fieldError?.('timeLimit') ??
    (required && shouldShowTimeLimit && isBlank(values.timeLimit) ? '请输入期限设置' : undefined);
  const warningError =
    fieldError?.('warningParam') ??
    (required && shouldShowWarning && isBlank(values.warningParam) ? '请输入提前预警时间' : undefined);
  const expireCallApiError =
    fieldError?.('expireCallApi') ??
    (required && expireOpt === 'A' && isBlank(values.expireCallApi) ? '请选择接口 API' : undefined);
  const inheritNodeCodeError =
    fieldError?.('inheritNodeCode') ??
    (required && inheritType === '2' && isBlank(values.inheritNodeCode) ? '请选择继承节点' : undefined);

  return (
    <>
      {showLimitType ? (
        <SelectField
          label="期限类别"
          value={values.limitType}
          disabled={disabled}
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
          label="期限设置"
          value={values.timeLimit}
          disabled={disabled}
          placeholder="如 3D4H30M"
          required={required}
          error={timeLimitError}
          onChange={(value) => onChange({ timeLimit: value })}
        />
      ) : null}
      {showInherit ? (
        <>
          <SelectField
            label="时间继承"
            value={values.inheritType}
            disabled={disabled}
            options={FLOW_INHERIT_TYPE_OPTIONS}
            onChange={(value) => onChange({ inheritType: value })}
          />
          {inheritType === '2' ? (
            <Field
              label="继承节点"
              value={values.inheritNodeCode}
              disabled={disabled}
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
            label="逾期处理"
            value={values.expireOpt}
            disabled={disabled}
            options={FLOW_EXPIRE_OPTIONS}
            onChange={(value) => onChange({ expireOpt: value })}
          />
          {shouldShowWarning ? (
            <Field
              label="提前预警时间"
              value={values.warningParam}
              disabled={disabled}
              placeholder="如 3D4H30M"
              required={required}
              error={warningError}
              onChange={(value) => onChange({ warningParam: value })}
            />
          ) : null}
          {expireOpt === 'A' ? (
            <FlowBusinessField
              label="接口 API"
              source="api"
              value={values.expireCallApi}
              disabled={disabled}
              required={required}
              error={expireCallApiError}
              onChange={(value) => onChange({ expireCallApi: value })}
            />
          ) : null}
        </>
      ) : null}
      {showCanIgnore ? (
        <SwitchField
          label="可以忽略运行"
          value={values.canIgnore === true}
          disabled={disabled}
          onChange={(value) => onChange({ canIgnore: value })}
        />
      ) : null}
    </>
  );
}
