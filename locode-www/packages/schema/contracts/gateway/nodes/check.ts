import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  objectListProp,
  propEntry,
  leftValueProp,
  stringListProp,
  textProp,
  typedValueSetter,
} from '../props';

export const checkProps: ContractProps = [
  propEntry('targetData', {
    ...leftValueProp('待校验的数据'),
    required: true,
  }),
  propEntry('appendResult', booleanProp('是否在源数据中追加校验结果', { default: false })),
  propEntry(
    'resultFieldName',
    textProp('校验结果属性标签 boolean 值', {
      default: '__check_rule_result',
      dependsOn: { field: 'appendResult', op: 'truthy' },
    }),
  ),
  propEntry(
    'appendMsg',
    booleanProp('是否在源数据中追加校验结果描述', {
      default: false,
    }),
  ),
  propEntry(
    'msgFieldName',
    textProp('校验结果描述属性标签', {
      default: '__check_rule_result_msg',
      dependsOn: { field: 'appendMsg', op: 'truthy' },
    }),
  ),
  propEntry(
    'ruleRefTableMate',
    stringListProp('表 ID，可以是多个', {
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listMetadataTableOptions',
        multiSelect: true,
        separator: ',',
      },
    }),
  ),
  propEntry(
    'checkRules',
    objectListProp(
      '校验规则列表；每项可使用 checkField、ruleId、params，或使用 ruleKey、ruleName、ruleFormula、faultMessage 完整定义运行时规则（两种形式互斥）',
      [
        { key: 'checkField', label: '字段名', prop: textProp('待校验字段名称', { default: '' }) },
        { key: 'ruleId', label: '规则ID', prop: textProp('规则ID', { default: '' }) },
        {
          key: 'ruleKey',
          label: '运行时规则键',
          prop: textProp('完整规则的唯一键', { default: '' }),
        },
        { key: 'ruleName', label: '规则名称', prop: textProp('完整规则名称', { default: '' }) },
        {
          key: 'ruleFormula',
          label: '规则公式',
          prop: textProp('受限 VariableFormula 公式', { default: '' }),
        },
        {
          key: 'faultMessage',
          label: '失败消息',
          prop: textProp('不通过时的安全提示', { default: '' }),
        },
        {
          key: 'params',
          label: '规则参数',
          prop: {
            type: 'object',
            default: {},
            description: '应用于规则的参数；{param1:value1, param2:value2}',
            setter: { type: 'json' },
          },
        },
      ],
      {
        checkField: '',
        ruleId: '',
        ruleKey: '',
        ruleName: '',
        ruleFormula: '',
        faultMessage: '',
        params: {},
      },
      {
        setter: typedValueSetter({
          valueKinds: ['constant', 'template', 'variable'],
        }),
      },
    ),
  ),
];

export const checkContract: GatewayNodeContract = {
  componentType: 'Gateway.Check',
  nodeType: 'check',
  displayNameKey: '数据校验',
  category: 'gateway-data-proc',
  icon: 'ShieldCheck',
  color: '#a855f7',
  description: '对数据集中的数据按照规则进行校验，返回校验不通过的数据和错误信息',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: checkProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
