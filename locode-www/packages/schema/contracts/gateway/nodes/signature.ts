import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const signatureProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'dataType',
    description: 'file | data，默认data',
    kind: 'enum',
    default: 'data',
    values: ['file', 'data'],
  },
  {
    key: 'data',
    description: '数据集名.变量名：待签名或者验证的数据，dataType=data时有效',
    kind: 'variable',
  },
  {
    key: 'file',
    description: '文件数据，dataType=file时有效',
  },
  {
    key: 'optType',
    description: 'sign | verify，默认sign',
    kind: 'enum',
    default: 'sign',
    values: ['sign', 'verify'],
  },
  {
    key: 'password',
    description: '签名时是私钥，验证时是公钥',
  },
  {
    key: 'encodeType',
    description: '签名值编码方式 raw | base64 | hex，默认HEX',
    kind: 'enum',
    values: ['raw', 'base64', 'hex'],
  },
  {
    key: 'signatureValue',
    description: '签名值，只有验证时有这个值 optType = verify',
  },
]);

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
