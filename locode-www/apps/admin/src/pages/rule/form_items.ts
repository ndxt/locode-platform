import { checkRule } from '@/utils';
import type { RuleFormOptions } from './types';

export function reloadRuleItems(ruleTypeOptions: RuleFormOptions['ruleTypeOptions']) {
  return [
    {
      key: 'ruleName',
      label: '名称',
      type: 'Input',
      property: { allowClear: true, style: { width: 180 } },
    },
    {
      key: 'ruleType',
      label: '类别',
      type: 'Select',
      property: {
        allowClear: true,
        style: { width: 180 },
        options: ruleTypeOptions.map((item) => ({
          label: item.dataValue,
          value: item.dataCode,
        })),
      },
    },
    {
      key: 'button',
      type: 'Button',
      property: { className: 'blue', htmlType: 'submit', text: '查询' },
    },
  ];
}

function updateRuleItems({ ruleTypeOptions, readonly = false }: RuleFormOptions) {
  return [
    { key: 'ruleName', label: '名称', type: 'Input', readonly, validate: !readonly },
    {
      key: 'ruleType',
      label: '类别',
      type: 'Select',
      readonly,
      validate: !readonly,
      property: {
        options: ruleTypeOptions.map((item) => ({
          label: item.dataValue,
          value: item.dataCode,
        })),
      },
    },
    {
      key: 'paramsTempSlot',
      attrs: { className: 'full-width', labelCol: { span: 4 } },
    },
    {
      key: 'ruleFormula',
      label: '脚本',
      type: 'Textarea',
      readonly,
      validate: !readonly,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
      property: { rows: 4 },
    },
    {
      key: 'faultMessage',
      label: '不符合提示',
      type: 'Input',
      readonly,
      validate: !readonly,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
    },
    {
      key: 'ruleDesc',
      label: '说明',
      type: 'Textarea',
      readonly,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
      property: { rows: 3 },
    },
  ];
}

export function addRuleItems({
  ruleTypeOptions,
  readonly = false,
}: RuleFormOptions & { isSystem: boolean }) {
  return [
    {
      key: 'ruleId',
      label: '编码',
      type: 'Input',
      readonly,
      validate: (value: unknown) => checkRule('text', value, '编码'),
    },
    ...updateRuleItems({ ruleTypeOptions, readonly }),
  ];
}

export function setRuleItems(options: RuleFormOptions) {
  return [
    { key: 'ruleId', label: '编码', type: 'Input', readonly: true },
    ...updateRuleItems(options),
  ];
}
