import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const serialNumberProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'codeCode',
    description: '序列号代码（必填）',
    kind: 'number',
    default: 0,
    required: true,
  },
  {
    key: 'optTye',
    description: '序列号类型：new(生成) | view(预览)，默认new',
    kind: 'number',
    default: 0,
  },
  {
    key: 'baseDateType',
    description: '基准日期类型：Y(年) | M(月) | W(周) | D(日) | N(无周期)，默认Y',
  },
  {
    key: 'lshField',
    description: '返回结果中序列号字段名，默认lsh',
    kind: 'number',
    default: 0,
  },
  {
    key: 'owner',
    description: '序列号拥有者代码，默认空',
    kind: 'number',
    default: 0,
  },
  {
    key: 'isBaseDate',
    description: '是否使用自定义基准日期，默认false',
  },
  {
    key: 'codeBaseDate',
    description: '自定义基准日期，默认当前时间',
  },
  {
    key: 'template',
    description: '序列号模板，支持变量替换',
    kind: 'number',
    default: 0,
  },
]);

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
