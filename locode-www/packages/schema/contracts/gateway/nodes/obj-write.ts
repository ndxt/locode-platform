import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const objWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.ObjWrite',
  nodeType: 'obj-write',
  displayNameKey: '对象写入',
  category: 'gateway-file',
  icon: 'Package',
  color: '#3b82f6',
  description: '写入序列化对象',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'object', label: '对象', dataType: 'object' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
