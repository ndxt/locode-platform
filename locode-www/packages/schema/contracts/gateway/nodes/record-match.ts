import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  numberProp,
  objectListProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

const recordMatchAlgorithmOptions = [
  enumOption('exact', '精确匹配'),
  enumOption('normalized', '标准化匹配'),
  enumOption('levenshtein', 'Levenshtein 相似度'),
  enumOption('jaroWinkler', 'Jaro-Winkler 相似度'),
  enumOption('contains', '包含匹配'),
];

const recordBlockingAlgorithmOptions = [
  enumOption('exact', '精确匹配'),
  enumOption('normalized', '标准化匹配'),
];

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
  propEntry(
    'matchFields',
    objectListProp(
      '匹配字段配置数组；每项指定左右字段、匹配算法和权重；algorithm 可选 exact/normalized/levenshtein/jaroWinkler/contains，默认 exact；weight 默认 1',
      [
        {
          key: 'leftField',
          label: '左字段',
          prop: textProp('左数据中的字段名', { default: '', required: true }),
        },
        {
          key: 'rightField',
          label: '右字段',
          prop: textProp('右数据中的字段名', { default: '', required: true }),
        },
        {
          key: 'algorithm',
          label: '匹配算法',
          placement: 'advanced',
          summary: { hideDefault: true },
          prop: enumProp('字段相似度算法', recordMatchAlgorithmOptions, {
            default: 'exact',
            setter: { type: 'enum', hideDefaultOption: true },
          }),
        },
        {
          key: 'weight',
          label: '权重',
          placement: 'advanced',
          summary: { prefix: '权重:', hideDefault: true },
          prop: numberProp('该字段在总分中的权重，默认 1', { default: 1 }),
        },
      ],
      { leftField: '', rightField: '', algorithm: 'exact', weight: 1 },
      {
        required: true,
        setter: {
          layout: 'compactList',
          rowTitleKey: 'leftField',
          sortable: true,
          confirmDelete: true,
          addLabel: '添加匹配字段',
          emptyLabel: '请至少添加一个匹配字段。',
        },
      },
    ),
  ),
  propEntry(
    'blockingFields',
    objectListProp(
      '可选阻断字段数组；先按阻断键过滤右侧候选再精比较，把 O(L×R) 降为 O(L×B)；algorithm 只支持 exact/normalized，默认 exact',
      [
        {
          key: 'leftField',
          label: '左字段',
          prop: textProp('左数据中的阻断字段名', { default: '', required: true }),
        },
        {
          key: 'rightField',
          label: '右字段',
          prop: textProp('右数据中的阻断字段名', { default: '', required: true }),
        },
        {
          key: 'algorithm',
          label: '阻断算法',
          placement: 'advanced',
          summary: { hideDefault: true },
          prop: enumProp('阻断算法仅支持精确匹配或标准化匹配', recordBlockingAlgorithmOptions, {
            default: 'exact',
            setter: { type: 'enum', hideDefaultOption: true },
          }),
        },
      ],
      { leftField: '', rightField: '', algorithm: 'exact' },
      {
        setter: {
          layout: 'compactList',
          rowTitleKey: 'leftField',
          sortable: true,
          confirmDelete: true,
          addLabel: '添加阻断字段',
          emptyLabel: '未配置阻断字段，将比较全部候选记录。',
        },
      },
    ),
  ),
  propEntry(
    'maxCandidatePairs',
    numberProp('最多精比较候选对数，默认 1000000，上限 5000000；超过直接失败', {
      default: 1000000,
    }),
  ),
  propEntry(
    'leftKeyField',
    textProp('左侧稳定业务键字段；省略时尝试 id/code/key', { default: '' }),
  ),
  propEntry(
    'rightKeyField',
    textProp('右侧稳定业务键字段；省略时尝试 id/code/key', { default: '' }),
  ),
  propEntry(
    'includeSourceRecords',
    booleanProp('是否在输出中回传左右原始记录，默认 false；敏感数据场景应关闭', {
      default: false,
    }),
  ),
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
