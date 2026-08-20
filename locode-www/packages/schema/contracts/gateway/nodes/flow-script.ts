import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { mapTableProp, propEntry, textProp, typedValueSetter } from '../props';

export const flowScriptProps: ContractProps = [
  propEntry(
    'script',
    textProp(
      '流程脚本内容（工作流专用 DSL，非 JavaScript，语法高亮按 JavaScript 近似处理），支持 setValue/saveValue/saveGlobalValue/saveSuperValue/saveParentValue/setNextOptUser/closeNodes/closeAllIsolatedNodes/closeAllOtherNodes/deleteFlowWorkTeam/assignFlowWorkTeam/deleteFlowOrganize/assignFlowOrganize/runIf/event/parentEvent/sendMessage',
      { setter: { type: 'code', language: 'javascript' } },
    ),
  ),
  propEntry(
    'flowInstId',
    textProp('流程实例ID（必填）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry(
    'nodeInstId',
    textProp('节点实例ID（必填）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry(
    'userCode',
    textProp('操作用户代码（必填）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry(
    'unitCode',
    textProp('操作用户机构（可选）', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry('variables', mapTableProp('流程变量', '流程变量名', '流程变量值')),
  propEntry('globalVariables', mapTableProp('流程全局变量', '流程全局变量名', '流程全局变量值')),
  propEntry('workTeam', mapTableProp('办件角色', '办件角色代码 roleCode', '办件人员，可以是数组')),
  propEntry(
    'flowOrganize',
    mapTableProp('流程机构角色', '流程机构角色代码 roleCode', '流程机构，可以是数组'),
  ),
  propEntry('optParams', mapTableProp('其他运行参数', '参数名称', '参数值')),
];

export const flowScriptContract: GatewayNodeContract = {
  componentType: 'Gateway.FlowScript',
  nodeType: 'flow-script',
  displayNameKey: '流程脚本',
  category: 'gateway-workflow',
  icon: 'Code',
  color: '#f59e0b',
  description: '流程脚本运行，支持在流程中执行自定义脚本',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: flowScriptProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'object' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'object' }],
  },
};
