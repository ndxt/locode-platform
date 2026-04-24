import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, enumProp, enumOption, typedValueProp } from '../props';

export const noticeProps: ContractProps = [
  propEntry(
    'sendType',
    enumProp(
      '发送类型：email(邮件) | inner(内部消息)，默认I',
      [enumOption('email', '邮件'), enumOption('inner', '内部消息')],
      { default: 'inner', setter: 'enum' },
    ),
  ),
  propEntry(
    'userType',
    enumProp(
      '接收用户类别：system(系统内用户) | extra 系统外用户，系统外用户只能单个发送',
      [
        enumOption('system', '系统内用户'),
        enumOption('extra', '系统外用户，系统外用户只能单个发送'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('receivers', {
    ...typedValueProp('接收用户代码列表，多个用逗号分隔或数组形式 ； userType = system', {
      defaultValue: '',
    }),
    dependsOn: { field: 'userType', value: 'system' },
    resetOnHidden: 'default',
  }),
  propEntry('subject', textProp('消息主题', { default: '' })),
  propEntry('content', textProp('消息内容', { default: '' })),
  propEntry(
    'msgType',
    enumProp(
      '消息类别: message 消息、 notify 通知、 warning 警告，默认msg',
      [enumOption('message', '消息'), enumOption('notify', '通知'), enumOption('warning', '警告')],
      { setter: 'enum' },
    ),
  ),
  propEntry('optTag', textProp('关联业务主键，String', { default: '' })),
  propEntry(
    'extraParams',
    typedValueProp('其他参数，任意类型，转换为字符串长度不超过500', {
      defaultValue: '',
    }),
  ),
];

export const noticeContract: GatewayNodeContract = {
  componentType: 'Gateway.Notice',
  nodeType: 'notice',
  displayNameKey: '通知',
  category: 'gateway-system',
  icon: 'Bell',
  color: '#f59e0b',
  description: '发送通知',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: noticeProps,
  ports: {
    inputs: [{ id: 'notice', label: '通知', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
