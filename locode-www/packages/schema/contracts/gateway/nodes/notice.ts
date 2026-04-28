import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, expressionStringProp, propEntry, textProp, typedValueSetter} from '../props';

export const noticeProps: ContractProps = [
  propEntry(
    'sendType',
    enumProp(
      '发送类型：email(邮件) | inner(内部消息)，默认inner',
      [ enumOption('email', '邮件'),
        enumOption('im', '即时通讯'),
        enumOption('inner', '内部消息')],
      { default: 'inner', setter: 'enum' },
    ),
  ),
  propEntry(
    'userType',
    enumProp(
      '接收用户类别：system(系统内用户) | extra(系统外用户)',
      [
        enumOption('system', '系统内用户'),
        enumOption('extra', '系统外用户'),
      ],
      { default: 'system', setter: 'enum' },
    ),
  ),
  propEntry('receivers', {
    ...expressionStringProp('接收用户代码列表，多个用逗号分隔'),
    dependsOn: { field: 'userType', value: 'system' },
    resetOnHidden: 'default',
  }),
  propEntry('subject', expressionStringProp('消息主题')),
  propEntry('content', expressionStringProp('消息内容')),
  propEntry(
    'msgType',
    enumProp(
      '消息类别: message 消息、 notify 通知、 warning 警告',
      [ enumOption('message', '消息'),
        enumOption('notify', '通知'),
        enumOption('warning', '警告')],
      { default: 'message', setter: 'enum' },
    ),
  ),
  propEntry('optTag', expressionStringProp('关联业务主键')),
  propEntry('extraParams', textProp('其他参数，userType=extra是必填转换为字符串长度不超过500',
    { default: '',
      setter: typedValueSetter({valueKinds: ['constant', 'template']}),
    })),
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
