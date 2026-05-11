import React from 'react';
import { Field, SelectField } from './FlowFields';

type FlowMessageNoticeOption = {
  value: string;
  label: string;
};

export const FLOW_NOTICE_TYPE_OPTIONS: FlowMessageNoticeOption[] = [
  { value: 'N', label: '无' },
  { value: 'D', label: '默认通知方式' },
];

export interface FlowMessageFieldProps {
  values: Record<string, unknown>;
  disabled?: boolean | undefined;
  onChange: (patch: Record<string, unknown>) => void;
}

export function FlowMessageField({
  values,
  disabled,
  onChange,
}: FlowMessageFieldProps) {
  return (
    <>
      <SelectField
        label="消息通知"
        value={values.noticeType}
        disabled={disabled}
        options={FLOW_NOTICE_TYPE_OPTIONS}
        onChange={(value) => onChange({ noticeType: value })}
      />
      <Field
        label="接收人"
        value={values.noticeUserExp}
        disabled={disabled}
        onChange={(value) => onChange({ noticeUserExp: value })}
      />
      <Field
        label="消息模板"
        value={values.noticeMessage}
        disabled={disabled}
        textarea
        onChange={(value) => onChange({ noticeMessage: value })}
      />
    </>
  );
}
