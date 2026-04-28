import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, propEntry, textProp, typedValueSetter} from '../props';

export const logWriteProps: ContractProps = [
  propEntry(
    'logType',
    enumProp(
      '日志类型：compare(差异比较) | normal(普通日志)，默认normal',
      [ enumOption('compare', '差异比较'),
        enumOption('normal', '普通日志')],
      { default: 'normal', setter: 'enum' },
    ),
  ),
  propEntry(
    'logLevel',
    enumProp(
      '日志级别：0(信息) | 1(错误) | 2(警告) | 3(调试) | 4(同机构可见) | 5(仅自己可见)，默认0',
      [
        enumOption(0, '信息'),
        enumOption(1, '错误'),
        enumOption(2, '警告'),
        enumOption(3, '调试'),
      ],
      { default: 0, setter: 'enum' },
    ),
  ),
  propEntry('optTag', textProp('业务标签，业务对象的关键字，不能为空', {
    setter: typedValueSetter({valueKinds: ['template','constant', ]}), })),
  propEntry('optMethod', textProp('操作方法，默认使用当前apiId', {
    setter: typedValueSetter({valueKinds: ['constant', 'template']}),})),
  propEntry('optContent', textProp('日志内容描述 不能为空', {
    setter: typedValueSetter({valueKinds: ['template','constant']}),})),
  propEntry('unitCode', textProp('日志归宿部门', {
    setter: typedValueSetter({valueKinds: ['template','constant']}),})),
  propEntry('newValue', textProp('新值（更新后的值）', {
    setter: typedValueSetter({valueKinds: ['template','constant']}), })),
  propEntry('oldValue', textProp('旧值（更新前的值）', {
    setter: typedValueSetter({valueKinds: ['template','constant']}), })),
];

export const logWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.LogWrite',
  nodeType: 'log-write',
  displayNameKey: '日志写入',
  category: 'gateway-system',
  icon: 'FilePlus',
  color: '#64748b',
  description: '写入日志',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: logWriteProps,
  ports: {
    inputs: [{ id: 'log', label: '日志', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
