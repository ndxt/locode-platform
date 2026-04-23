import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const noticeProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'sendType',
    description: '发送类型：email(邮件) | inner(内部消息)，默认I',
  },
  {
    key: 'userType',
    description: '接收用户类别：system(系统内用户) | extra 系统外用户，系统外用户只能单个发送',
  },
  {
    key: 'receivers',
    description: '接收用户代码列表，多个用逗号分隔或数组形式 ； userType = system',
    kind: 'number',
    default: 0,
  },
  {
    key: 'subject',
    description: '消息主题',
  },
  {
    key: 'content',
    description: '消息内容',
  },
  {
    key: 'msgType',
    description: '消息类别: message 消息、 notify 通知、 warning 警告，默认msg',
  },
  {
    key: 'optTag',
    description: '关联业务主键，String',
  },
  {
    key: 'extraParams',
    description: '其他参数，任意类型，转换为字符串长度不超过500',
  },
]);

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
