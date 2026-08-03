import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { booleanProp, numberProp, propEntry, typedValueSetter, variableProp } from '../props';

export const recordMatchProps: ContractProps = [
  propEntry(
    'leftData',
    variableProp('左数据集名.变量', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
    }),
  ),
  propEntry(
    'rightData',
    variableProp('右数据集名.变量', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
    }),
  ),
  propEntry('matchFields', {
    type: 'array',
    default: [],
    required: true,
    description:
      '匹配字段配置数组，每项 {leftField, rightField, algorithm, weight}；algorithm 可选 exact/normalized/levenshtein/jaroWinkler/contains，默认 exact；weight 默认 1',
    setter: { type: 'code', language: 'json' },
  }),
  propEntry('blockingFields', {
    type: 'array',
    default: [],
    description:
      '可选阻断字段数组；配置后按阻断键先过滤右集再精比较，把 O(L×R) 降为 O(L×B)；每项 {leftField, rightField, algorithm}，algorithm 只支持 exact/normalized，默认 exact',
    setter: { type: 'code', language: 'json' },
  }),
  propEntry(
    'threshold',
    numberProp('命中阈值 0~1，默认 0.5；加权总分 >= threshold 视为命中', { default: 0.5 }),
  ),
  propEntry(
    'maxCandidatesPerLeft',
    numberProp('每个左记录最多输出的命中候选数，默认 10，上限 1000', { default: 10 }),
  ),
  propEntry(
    'dedupeMode',
    booleanProp(
      '同集去重模式；为 true 时跳过右序号 <= 左序号的对（leftData 应与 rightData 相同）',
      {
        default: false,
      },
    ),
  ),
];

export const recordMatchContract: GatewayNodeContract = {
  componentType: 'Gateway.RecordMatch',
  nodeType: 'record-match',
  displayNameKey: '记录匹配',
  category: 'gateway-analysis',
  icon: 'GitCompare',
  color: '#10b981',
  description: '可解释的相似记录候选匹配，输出加权总分与字段分；不写表、不生成黄金记录',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: recordMatchProps,
  ports: {
    inputs: [
      { id: 'left', label: '左数据集', dataType: 'array' },
      { id: 'right', label: '右数据集', dataType: 'array' },
    ],
    outputs: [{ id: 'matched', label: '匹配结果', dataType: 'object' }],
  },
};
