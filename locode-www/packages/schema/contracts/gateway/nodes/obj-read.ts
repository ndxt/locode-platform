import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const objReadProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'file',
    description: '文件数据源，支持 JSON 和 XML 格式',
  },
  {
    key: 'fileType',
    description: '文件类型，json 或 xml，默认为 json',
  },
]);

export const objReadContract: GatewayNodeContract = {
  componentType: 'Gateway.ObjRead',
  nodeType: 'obj-read',
  displayNameKey: '对象读取',
  category: 'gateway-file',
  icon: 'Package',
  color: '#3b82f6',
  description: '读取序列化对象',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: objReadProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'object', label: '对象', dataType: 'object' }],
  },
};
