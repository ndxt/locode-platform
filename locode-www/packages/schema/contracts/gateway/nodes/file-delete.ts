import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {propEntry, stringListProp, typedValueSetter} from '../props';

export const fileDeleteProps: ContractProps = [
  propEntry(
    'fileId',
    stringListProp(
      '[userCode1, userCode2, ...], // // 可以是单个用户:单个字符串，也可以是多个用户：字符串数组',
        { setter: typedValueSetter({
          valueKinds: ['template', 'constant'],
        }),
      }),
   ),
];

export const fileDeleteContract: GatewayNodeContract = {
  componentType: 'Gateway.FileDelete',
  nodeType: 'file-delete',
  displayNameKey: '文件删除',
  category: 'gateway-file',
  icon: 'FileX',
  color: '#ef4444',
  description: '删除文件',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: fileDeleteProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
