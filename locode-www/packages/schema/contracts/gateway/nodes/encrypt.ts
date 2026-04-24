import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {propEntry, textProp, enumProp, enumOption, variableProp, typedValueSetter} from '../props';

export const encryptProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名', {
    required: true,
    setter: typedValueSetter({
      valueKinds: ['variable', 'template'],
    }),
  })),
  propEntry(
    'encryptObject',
    enumProp(
      '加密对象：field ｜ file ｜ data ： 字段｜文件｜数据',
      [ enumOption('data', '数据'),
        enumOption('file', '文件'),
        enumOption('field', '字段')],
      { setter: 'enum' },
    ),
  ),
  propEntry('plainField', textProp('待加密的字段', {
    required: true,
    dependsOn: { field: 'encryptObject', value: 'field' },
  })),
  propEntry('cipherField', textProp('加密后的添加的密文字段', {
    required: true,
    dependsOn: { field: 'encryptObject', value: 'field' },
  })),
  propEntry(
    'algorithm',
    enumProp(
      '加密算法：AES | SM2 | SM4 | AES_CBC | SM4_CBC，默认AES',
      [
        enumOption('AES', 'AES'),
        enumOption('SM2', 'SM2'),
        enumOption('SM4', 'SM4'),
        enumOption('AES_CBC', 'AES_CBC'),
        enumOption('SM4_CBC', 'SM4_CBC'),
      ],
      { default: 'AES', setter: 'enum' },
    ),
  ),
  propEntry(
    'password',
    textProp('密码 algorithm = AES_CBC | SM4_CBC 密码长度为32bytes', {
      required: true,
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    })),
  propEntry(
    'encodeType',
    enumProp(
      '编码方式：raw | base64 | hex，默认raw',
      [ enumOption('raw', 'raw'),
        enumOption('base64', 'base64'),
        enumOption('hex', 'hex')],
      { default: 'raw', setter: 'enum' },
    ),
  ),
];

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
