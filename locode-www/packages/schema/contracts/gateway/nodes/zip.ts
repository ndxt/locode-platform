import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, fileProp, propEntry, textProp, typedValueSetter } from '../props';

export const zipProps: ContractProps = [
  propEntry(
    'optType',
    enumProp('zip | unzip', [enumOption('zip', '压缩'), enumOption('unzip', '解压')], {
      setter: 'enum',
    }),
  ),
  propEntry(
    'fileData',
    fileProp('待解压或者压缩的文件(S)， optType = zip 时，可能是多个文件', {
      required: true,
      setter: { type: 'file', valueKinds: ['filePath', 'fileId', 'variable'] },
    }),
  ),
  propEntry(
    'fileName',
    textProp('压缩后文件名 optType = zip', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
      dependsOn: { field: 'optType', value: 'zip' },
    }),
  ),
];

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
