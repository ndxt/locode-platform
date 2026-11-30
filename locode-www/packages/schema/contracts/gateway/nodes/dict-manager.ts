import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, textProp, typedValueSetter } from '../props';

export const dictManagerProps: ContractProps = [
  propEntry(
    'optObject',
    enumProp(
      '操作对象：item 字典条目，catalog 字典目录，默认 item',
      [enumOption('item', '字典条目'), enumOption('catalog', '字典目录')],
      { default: 'item', setter: 'enum' },
    ),
  ),
  propEntry(
    'optType',
    enumProp(
      '操作类型：create 新增，update 更新，delete 删除；删除目录时同时删除其全部条目',
      [enumOption('create', '新增'), enumOption('update', '更新'), enumOption('delete', '删除')],
      { required: true, setter: 'enum' },
    ),
  ),
  propEntry(
    'catalogCode',
    textProp('字典目录编码；条目操作及目录更新、删除必填，新增目录时可省略并返回生成的编码', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
    }),
  ),
  propEntry(
    'dataCode',
    textProp('字典条目编码；仅操作条目时必填', {
      required: true,
      dependsOn: { field: 'optObject', value: 'item' },
      setter: typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
    }),
  ),
  propEntry('data', {
    type: 'object',
    required: true,
    description:
      '新增或更新的属性对象，不含主键或嵌套条目集合；更新仅修改已提供字段，可空字段显式 null 表示清空',
    dependsOn: { field: 'optType', op: 'in', values: ['create', 'update'] },
    setter: typedValueSetter({ valueKinds: ['constant', 'variable', 'template'] }),
  }),
];

export const dictManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.DictManager',
  nodeType: 'dict-manager',
  displayNameKey: 'DictManager',
  category: 'gateway-system',
  icon: 'Book',
  color: '#3b82f6',
  description:
    '维护字典条目或目录。条目写入要求执行接口所属应用与同租户字典存在 W 关联。新增和更新返回实际对象，删除返回数量，删除目录会同时删除其条目。',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: dictManagerProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '维护结果', dataType: 'any' }],
  },
};
