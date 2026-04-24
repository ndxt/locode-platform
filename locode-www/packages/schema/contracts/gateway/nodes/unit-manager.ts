import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, enumProp, enumOption, variableProp } from '../props';

export const unitManagerProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      '操作类型：create(创建机构) | update(更新机构) | delete(删除机构)',
      [
        enumOption('create', '创建机构'),
        enumOption('update', '更新机构'),
        enumOption('delete', '删除机构'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'unitInfo',
    variableProp(
      '-------------------------------------------------------------------------------------------------------------- 创建机构时必须包含： - unitInfo: 机构基本信息（unitName, parentUnit, unitType等） - topUnit 从上下文自动获取 更新机构时必须包含： - unitInfo.unitCode: 机构代码 - unitInfo中其他要更新的字段 删除机构时必须包含： - unitInfo.unitCode: 机构代码',
    ),
  ),
];

export const unitManagerContract: GatewayNodeContract = {
  componentType: 'Gateway.UnitManager',
  nodeType: 'unit-manager',
  displayNameKey: '单位管理',
  category: 'gateway-system',
  icon: 'Building',
  color: '#3b82f6',
  description: '管理单位',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: unitManagerProps,
  ports: {
    inputs: [{ id: 'unit', label: '单位', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
