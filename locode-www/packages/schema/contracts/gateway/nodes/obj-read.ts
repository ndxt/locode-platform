import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {enumOption, enumProp, fileProp, propEntry, typedValueSetter} from '../props';

export const objReadProps: ContractProps = [
  propEntry('file', fileProp('文件数据源，支持 JSON 和 XML 格式', {
    required: true,
    setter: typedValueSetter({ valueKinds: ['fileId', 'filePath', 'variable'] }),
  })),
  propEntry(
    'fileType',
    enumProp(
      '文件类型，json 或 xml，默认为 json',
      [ enumOption('json', 'JSON'),
        enumOption('xml', 'XML')],
      { default: 'json', setter: 'enum' },
    ),
  ),
];

export const objReadContract: GatewayNodeContract = {
  componentType: 'Gateway.ObjRead',
  nodeType: 'obj-read',
  displayNameKey: '对象读取',
  category: 'gateway-file',
  icon: 'Package',
  color: '#3b82f6',
  description: '读取序列化对象',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: objReadProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'object', label: '对象', dataType: 'object' }],
  },
};
