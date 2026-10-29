import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  fileProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const signatureProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'sign | verify，默认sign',
      [enumOption('sign', '前面'), enumOption('verify', '验证')],
      { default: 'sign', setter: 'enum' },
    ),
  ),
  propEntry(
    'dataType',
    enumProp('file | data，默认data', [enumOption('file', '文件'), enumOption('data', '数据')], {
      default: 'data',
      setter: 'enum',
    }),
  ),
  propEntry('data', {
    ...variableProp('待签名或者验证的数据，dataType=data时有效'),
    setter: typedValueSetter({ valueKinds: ['variable', 'template'] }),
    dependsOn: { field: 'dataType', value: 'data' },
  }),
  propEntry('file', {
    ...fileProp('文件数据，dataType=file时有效', {
      setter: { type: 'file', valueKinds: ['filePath', 'fileId', 'variable'] },
    }),
    dependsOn: { field: 'dataType', value: 'file' },
  }),
  propEntry(
    'password',
    textProp('签名时是私钥，验证时是公钥', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
    }),
  ),
  propEntry(
    'signatureValue',
    textProp('签名值，只有验证时有这个值', {
      dependsOn: { field: 'optType', value: 'verify' },
    }),
  ),
  propEntry(
    'encodeType',
    enumProp(
      '签名值编码方式 raw | base64 | hex，默认HEX',
      [enumOption('raw', 'raw'), enumOption('base64', 'base64'), enumOption('hex', 'hex')],
      { default: 'hex', setter: 'enum' },
    ),
  ),
];

export const signatureContract: GatewayNodeContract = {
  componentType: 'Gateway.Signature',
  nodeType: 'signature',
  displayNameKey: '数字签名',
  category: 'gateway-data-proc',
  icon: 'PenTool',
  color: '#a855f7',
  description: '对文件或数据进行数字签名与验签，支持 SM2_WITH_SM3 算法',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: signatureProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '签名结果', dataType: 'any' }],
  },
};
