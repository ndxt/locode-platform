import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const encryptProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'encryptObject',
    description: '加密对象：field ｜ file ｜ dataSet ： 字段｜文件｜数据集',
  },
  {
    key: 'plainField',
    description: '待加密的字段 cipherType = filed',
  },
  {
    key: 'cipherField',
    description: '加密后的添加的密文字段 cipherType = filed',
  },
  {
    key: 'algorithm',
    description: '加密算法：AES | SM2 | SM4 | AES_CBC | SM4_CBC，默认AES',
    kind: 'enum',
    default: 'AES',
    values: ['AES', 'SM2', 'SM4', 'AES_CBC', 'SM4_CBC'],
  },
  {
    key: 'password',
    description: '密码 algorithm = AES_CBC | SM4_CBC 密码长度为32bytes',
    kind: 'enum',
    values: ['AES_CBC', 'SM4_CBC'],
  },
  {
    key: 'encodeType',
    description: '编码方式：raw | base64 | hex，默认raw',
    kind: 'enum',
    default: 'raw',
    values: ['raw', 'base64', 'hex'],
  },
]);

export const encryptContract: GatewayNodeContract = {
  componentType: 'Gateway.Encrypt',
  nodeType: 'encrypt',
  displayNameKey: '数据加密',
  category: 'gateway-data-proc',
  icon: 'Lock',
  color: '#a855f7',
  description: '对数据进行对称加密',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: encryptProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '加密结果', dataType: 'any' }],
  },
};
