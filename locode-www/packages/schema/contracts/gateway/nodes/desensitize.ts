import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { leftValueProp, propEntry, textProp, typedValueSetter } from '../props';

export const desensitizeProps: ContractProps = [
  propEntry('targetData', {
    ...leftValueProp('变量表达式.通常指向一个数据集'),
    required: true,
  }),
  propEntry('desensitizeFields', {
    type: 'any',
    default: {
      __type__: 'list-as-map',
      value: [],
    },
    description: '脱敏字段规则；保留字段到规则映射，也可引用运行时 Map 或 field/rule 规则行数组',
    setter: typedValueSetter({
      valueKinds: ['list-as-map', 'variable', 'json-string'],
      columns: [
        { key: 'key', label: '字段名', prop: textProp('需要脱敏的字段名') },
        { key: 'value', label: '脱敏规则', prop: textProp('固定脱敏规则') },
      ],
    }),
  }),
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
