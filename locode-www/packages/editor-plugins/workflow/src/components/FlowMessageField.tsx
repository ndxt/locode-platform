import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { Field, SelectField } from './FlowFields';
import type { FlowMessageFieldProps, FlowMessageNoticeOption } from '../types';

export const FLOW_NOTICE_TYPE_OPTIONS: FlowMessageNoticeOption[] = [
  {
    value: 'N',
    get label() {
      return workflowText('flowMessageField.FLOW_NOTICE_TYPE_OPTIONS.label.none');
    },
  },
  {
    value: 'D',
    get label() {
      return workflowText(
        'flowMessageField.FLOW_NOTICE_TYPE_OPTIONS.label.defaultNotificationMethod',
      );
    },
  },
];

export function FlowMessageField({ values, disabled, onChange }: FlowMessageFieldProps) {
  const locale = useCurrentLocale();
  return (
    <>
      <SelectField
        label={workflowText('flowMessageField.FlowMessageField.label.notifications')}
        value={values.noticeType}
        disabled={disabled}
        options={FLOW_NOTICE_TYPE_OPTIONS}
        onChange={(value) => onChange({ noticeType: value })}
      />
      <Field
        label={workflowText('flowMessageField.FlowMessageField.label.recipients')}
        value={values.noticeUserExp}
        disabled={disabled}
        onChange={(value) => onChange({ noticeUserExp: value })}
      />
      <Field
        label={workflowText('flowMessageField.FlowMessageField.label.messageTemplate')}
        value={values.noticeMessage}
        disabled={disabled}
        textarea
        onChange={(value) => onChange({ noticeMessage: value })}
      />
    </>
  );
}
