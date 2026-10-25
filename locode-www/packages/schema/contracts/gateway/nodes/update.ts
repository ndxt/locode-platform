import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  numberProp,
  propEntry,
  stringListProp,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

const gatewayUpdateTypeOptions = [
  enumOption('new', '新建'),
  enumOption('update', '更新'),
  enumOption('delete', '删除'),
  enumOption('merge', '合并'),
  enumOption('softDelete', '软删除'),
  enumOption('updateWithVersion', '版本更新'),
];

export const updateProps: ContractProps = [
  propEntry(
    'tableId',
    textProp('元数据表ID', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listMetadataTableOptions',
      },
    }),
  ),
  propEntry(
    'updateType',
    enumProp('修改类别', gatewayUpdateTypeOptions, {
      default: 'update',
      setter: 'enum',
    }),
  ),
  propEntry('data', {
    ...variableProp(
      '待更新的数据集。new/update/merge/updateWithVersion 使用对象字段，delete/softDelete 使用主键 Map；都必须使用原始元数据 propertyName，例如 userCode、userName；只有元数据字段名就是 id 时才用 id。不要使用过滤后缀 id_eq / userCode_eq，也不要使用物理列名。删除主键字段应和请求参数同名，例如 userCode -> __request_params.userCode，不要改成 id。',
    ),
    setter: typedValueSetter({ valueKinds: ['variable', 'template', 'variable-template'] }),
    required: true,
  }),
  propEntry(
    'withChildrenDeep',
    numberProp('级联更新深度，0 不按深度级联', {
      default: 1,
    }),
  ),
  propEntry(
    'relations',
    stringListProp(
      '按精确关系路径级联更新，例如 items、items.details；仅与显式非零的 withChildrenDeep 互斥，withChildrenDeep=0 可并存；空数组仅更新根对象',
      {
        default: [],
      },
    ),
  ),
];

export const updateContract: GatewayNodeContract = {
  componentType: 'Gateway.Update',
  nodeType: 'update',
  displayNameKey: '元数据更新',
  category: 'gateway-database',
  icon: 'PenLine',
  color: '#f59e0b',
  description:
    '根据元数据表结构更新数据库，支持级联；输出数据集为输入数据（可回填生成值），不是影响行数或状态对象',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: updateProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'object' }],
    outputs: [{ id: 'result', label: '更新结果', dataType: 'object' }],
  },
};
