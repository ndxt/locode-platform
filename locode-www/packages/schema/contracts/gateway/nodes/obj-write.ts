import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const objWriteProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据源，可以是任何对象',
  },
  {
    key: 'fileType',
    description: '文件类型，如 json、xml，默认为 json； String',
  },
  {
    key: 'fileName',
    description: '动态的文件名模版； String',
  },
  {
    key: 'rootName',
    description: 'XML 根节点名称，仅 fileType=xml 时有效, 默认值为object； String',
  },
  {
    key: 'addTypeAttr',
    description: 'XML 是否添加类型属性，默认 false； Boolean',
  },
  {
    key: 'fieldAsKeyAttr',
    description: 'XML 字段是否作为key属性，默认 false； Boolean',
  },
]);

export const objWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.ObjWrite',
  nodeType: 'obj-write',
  displayNameKey: '对象写入',
  category: 'gateway-file',
  icon: 'Package',
  color: '#3b82f6',
  description: '写入序列化对象',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: objWriteProps,
  ports: {
    inputs: [{ id: 'object', label: '对象', dataType: 'object' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
