import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const zipProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'optType',
    description: 'zip | unzip',
    kind: 'enum',
    values: ['zip', 'unzip'],
  },
  {
    key: 'fileData',
    description: '待解压或者压缩的文件(S)， optType = zip 时，可能是多个文件',
    kind: 'variable',
  },
  {
    key: 'fileName',
    description: '压缩后文件名 optType = zip',
  },
]);

export const zipContract: GatewayNodeContract = {
  componentType: 'Gateway.Zip',
  nodeType: 'zip',
  displayNameKey: '压缩/解压',
  category: 'gateway-file',
  icon: 'FileArchive',
  color: '#64748b',
  description: '压缩或解压文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: zipProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
