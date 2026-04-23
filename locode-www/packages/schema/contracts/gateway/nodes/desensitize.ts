import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, typedValueProp, rightValueProp } from '../props';

export const desensitizeProps: ContractProps = [
  propEntry('targetData', rightValueProp('变量表达式.通常指向一个数据集')),
  propEntry(
    'desensitizeFields',
    typedValueProp('脱敏操作', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('fieldName', { default: '' }) },
        { key: 'value', label: 'value', prop: textProp('rule; 脱密规则', { default: '' }) },
      ],
    }),
  ),
];

export const desensitizeContract: GatewayNodeContract = {
  componentType: 'Gateway.Desensitize',
  nodeType: 'desensitize',
  displayNameKey: '数据脱敏',
  category: 'gateway-data-proc',
  icon: 'EyeOff',
  color: '#a855f7',
  description: '对数据中的敏感数据进行脱敏操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: desensitizeProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
