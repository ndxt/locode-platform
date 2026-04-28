import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {booleanProp, enumOption, enumProp, propEntry, textProp, typedValueSetter} from '../props';

export const serialNumberProps: ContractProps = [
  propEntry('codeCode', textProp('序列号代码（必填）', {
    required: true,
    setter: typedValueSetter({valueKinds: ['constant', 'template'],}),
  })),
  propEntry(
    'optTye',
    enumProp(
      '序列号类型：new(生成) | view(预览)，默认new',
      [enumOption('new', '生成'),
        enumOption('view', '预览')],
      { default: 'new', setter: 'enum' },
    ),
  ),
  propEntry(
    'baseDateType',
    enumProp(
      '基准日期类型：Y(年) | M(月) | W(周) | D(日) | N(无周期)，默认Y',
      [
        enumOption('Y', '年'),
        enumOption('M', '月'),
        enumOption('W', '周'),
        enumOption('D', '日'),
        enumOption('N', '无周期'),
      ],
      { default: 'Y', setter: 'enum' },
    ),
  ),
  propEntry('lshField', textProp('返回结果中序列号字段名，默认lsh', {
    default: 'lsh' })),
  propEntry('owner', textProp('序列号拥有者代码，默认空', {
    default: '',
    setter: typedValueSetter({valueKinds: ['constant', 'template'],}),
  })),
  propEntry('isBaseDate', booleanProp('是否使用自定义基准日期，默认false', { default: false })),
  propEntry(
    'codeBaseDate',
    textProp('自定义基准日期，默认当前时间', {
      default: '',
      setter: typedValueSetter({valueKinds: ['constant', 'template'],}),
      dependsOn: { field: 'isBaseDate', value: true },
    }),
  ),
  propEntry('template', textProp('序列号模板，支持变量替换', {
    default: 'lsh' })),
];

export const serialNumberContract: GatewayNodeContract = {
  componentType: 'Gateway.SerialNumber',
  nodeType: 'serial-number',
  displayNameKey: '流水号',
  category: 'gateway-system',
  icon: 'Hash',
  color: '#3b82f6',
  description: '生成流水号',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: serialNumberProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'serialNo', label: '流水号', dataType: 'string' }],
  },
};
