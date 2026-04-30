import { checkRule } from '@/utils';
import type { FormItemConfig } from '@/components/types';
import type { RuleFormOptions } from './types';

export function reloadRuleItems(reload?: (nextData?: Record<string, unknown>) => void): FormItemConfig[] {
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
      type: 'DictSelect',
      property: {
        catalogCode: 'RULE_TYPE',
        onChange: reload,
        style: { width: 180 },
      },
    },
    {
      key: 'button',
      type: 'Button',
      property: { className: 'blue', htmlType: 'submit', text: '查询' },
    },
  ];
}

function updateRuleItems({ readonly = false }: RuleFormOptions = {}): FormItemConfig[] {
  return [
    { key: 'ruleName', label: '名称', type: 'Input', readonly, validate: !readonly },
    {
      key: 'ruleType',
      label: '类别',
      type: 'DictSelect',
      readonly,
      validate: !readonly,
      property: { catalogCode: 'RULE_TYPE' },
    },
    {
      key: 'paramsTempSlot',
      type: 'Input',
      readonly: true,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
    },
    {
      key: 'ruleFormula',
      label: '脚本',
      type: 'Textarea',
      readonly,
      validate: !readonly,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
      property: { rows: 3 },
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
      validate: !readonly,
      attrs: { className: 'full-width', labelCol: { span: 4 } },
      property: { rows: 3 },
    },
  ];
}

export function addRuleItems({
  isSystem,
  readonly = false,
}: RuleFormOptions & { isSystem: boolean }): FormItemConfig[] {
  return [
    ...(isSystem
      ? [
          {
            key: 'ruleId',
            label: '编码',
            type: 'Input',
            readonly,
            validate: (value: unknown) => checkRule('text', value, '编码'),
          },
        ]
      : []),
    ...updateRuleItems({ readonly }),
  ];
}

export function setRuleItems(options: RuleFormOptions): FormItemConfig[] {
  return [
    { key: 'ruleId', label: '编码', type: 'Input', readonly: true },
    ...updateRuleItems(options),
  ];
}
