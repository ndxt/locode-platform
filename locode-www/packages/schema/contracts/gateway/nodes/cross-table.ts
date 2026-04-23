import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const crossTableProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'rowFields',
    description: 'fieldName，fieldName2，fieldName3',
    kind: 'stringList',
  },
  {
    key: 'columnFields',
    description: 'fieldName，fieldName2，fieldName3',
    kind: 'stringList',
  },
  {
    key: 'filedConcatChar',
    description: ': 字段名之间的连接字符，默认值为 ：',
  },
  {
    key: 'fieldContainColumn',
    description:
      'true : false 属性名是否保留旧的字段名 默认为false， 用五月份的销售额为例来说明差别 false 5:sales , true month:5:sales',
  },
  {
    key: 'appendStatField',
    description: '添加 统计字段： 0 none 没有 1 only total 只有总计 2 明细 3 cube 明细和和总',
  },
]);

export const crossTableContract: GatewayNodeContract = {
  componentType: 'Gateway.CrossTable',
  nodeType: 'cross-table',
  displayNameKey: '交叉制表',
  category: 'gateway-data-proc',
  icon: 'Table',
  color: '#a855f7',
  description: '交叉制表，主要功能是行转列',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: crossTableProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
