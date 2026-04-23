import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const objReadContract: GatewayNodeContract = {
  componentType: 'Gateway.ObjRead',
  nodeType: 'obj-read',
  displayNameKey: '对象读取',
  category: 'gateway-file',
  icon: 'Package',
  color: '#3b82f6',
  description: '读取序列化对象',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'object', label: '对象', dataType: 'object' }],
  },
};
