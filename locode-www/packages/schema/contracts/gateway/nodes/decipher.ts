import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const decipherProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'decipherObject',
    description: '解密对象：field ｜ file ｜ dataSet ： 字段｜文件｜数据集',
  },
  {
    key: 'cipherField',
    description: '待解密的字段 decipherObject = field',
  },
  {
    key: 'plainField',
    description: '解密后的添加的明文字段 decipherObject = field',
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

export const decipherContract: GatewayNodeContract = {
  componentType: 'Gateway.Decipher',
  nodeType: 'decipher',
  displayNameKey: '数据解密',
  category: 'gateway-data-proc',
  icon: 'Unlock',
  color: '#a855f7',
  description: '对数据进行解密',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: decipherProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '解密结果', dataType: 'any' }],
  },
};
