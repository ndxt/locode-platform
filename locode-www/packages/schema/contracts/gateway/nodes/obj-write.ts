import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const objWriteProps: ContractProps = [
  propEntry(
    'data',
    variableProp('数据源，可以是任何对象', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template', 'variable-template'] }),
    }),
  ),
  propEntry(
    'fileType',
    enumProp(
      '文件类型，如 json、xml，默认为 json； String',
      [enumOption('json', 'JSON'), enumOption('xml', 'XML')],
      { default: 'json', setter: 'enum' },
    ),
  ),
  propEntry(
    'fileName',
    textProp('动态的文件名模版； String', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry(
    'rootName',
    textProp('XML 根节点名称，仅 fileType=xml 时有效, 默认值为object； String', {
      default: 'object',
      dependsOn: { field: 'fileType', value: 'xml' },
    }),
  ),
  propEntry(
    'addTypeAttr',
    booleanProp('XML 是否添加类型属性，默认 false； Boolean', {
      default: false,
      dependsOn: { field: 'fileType', value: 'xml' },
    }),
  ),
  propEntry(
    'fieldAsKeyAttr',
    booleanProp('XML 字段是否作为key属性，默认 false； Boolean', {
      default: false,
      dependsOn: { field: 'fileType', value: 'xml' },
    }),
  ),
  propEntry(
    'flattenArray',
    booleanProp('XML是否扁平化处理数组，默认 false； Boolean', {
      default: false,
      dependsOn: { field: 'fileType', value: 'xml' },
    }),
  ),
];

export const objWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.ObjWrite',
  nodeType: 'obj-write',
  displayNameKey: '对象写入',
  category: 'gateway-file',
  icon: 'Package',
  color: '#3b82f6',
  description: '写入序列化对象',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: objWriteProps,
  ports: {
    inputs: [{ id: 'object', label: '对象', dataType: 'object' }],
    outputs: [{ id: 'file', label: '文件', dataType: 'any' }],
  },
};
