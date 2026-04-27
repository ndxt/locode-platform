import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {propEntry, stringListProp, textProp, typedValueSetter} from '../props';

export const fileAuthProps: ContractProps = [
  propEntry(
    'userCode', stringListProp(
      '[userCode1, userCode2, ...], // // 可以是单个用户:单个字符串，也可以是多个用户：字符串数组',
      { setter: typedValueSetter({
          valueKinds: ['template', 'constant'],
        }),
      },),
  ),
  propEntry(
    'fileId',
    stringListProp(
      '[fileId1, fileId2, ...], // 可以是单个文件:单个字符串，也可以是多个文件：字符串数组',
      {  setter: typedValueSetter({
          valueKinds: ['template', 'constant'],
        }), },
    ),
  ),
  propEntry('autoDesc', textProp('授权描述', {
    setter: typedValueSetter({
      valueKinds: ['constant', 'template'],
    }),
  }))
];

export const fileAuthContract: GatewayNodeContract = {
  componentType: 'Gateway.FileAuth',
  nodeType: 'file-auth',
  displayNameKey: '文件鉴权',
  category: 'gateway-file',
  icon: 'FileLock',
  color: '#8b5cf6',
  description: '文件权限鉴权',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: fileAuthProps,
  ports: {
    inputs: [
      { id: 'file', label: '文件', dataType: 'any' },
      { id: 'user', label: '用户', dataType: 'object' },
    ],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
