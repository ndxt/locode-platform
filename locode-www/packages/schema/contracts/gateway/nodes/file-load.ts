import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {booleanProp, propEntry, stringListProp, typedValueSetter} from '../props';

export const fileLoadProps: ContractProps = [
  propEntry(
    'fileId',  stringListProp(
      '[fileId1, fileId2, ...], // 可以是单个文件:单个字符串，也可以是多个文件：字符串数组',
      {  setter: typedValueSetter({
          valueKinds: ['template', 'constant'],
        }), },
    ),
  ),
  propEntry(
    'isPreview',
    booleanProp('true | false, 是否是获取预览文件， 默认值为false', { default: false }),
  ),
];

export const fileLoadContract: GatewayNodeContract = {
  componentType: 'Gateway.FileLoad',
  nodeType: 'file-load',
  displayNameKey: '文件加载',
  category: 'gateway-file',
  icon: 'FileUp',
  color: '#64748b',
  description: '加载文件内容',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: fileLoadProps,
  ports: {
    inputs: [{ id: 'file', label: '文件', dataType: 'any' }],
    outputs: [{ id: 'content', label: '内容', dataType: 'any' }],
  },
};
