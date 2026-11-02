import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  expressionStringProp,
  mapTableProp,
  propEntry,
  textProp,
  typedValueSetter,
} from '../props';

export const createFlowProps: ContractProps = [
  propEntry(
    'flowCode',
    textProp('要创建的流程，必填，可选择当前接口所属模块及通用模块的流程，或使用模板、变量', {
      required: true,
      setter: {
        ...typedValueSetter({ valueKinds: ['constant', 'template', 'variable'] }),
        commandId: 'locode.flow.listGatewayFlowOptions',
      },
    }),
  ),
  propEntry(
    'flowOptName',
    expressionStringProp('业务名称，用于显示在待办列表中，非必填', { default: '=' }),
  ),
  propEntry('flowOptId', expressionStringProp('业务主键，必填', { default: '=', required: true })),
  propEntry('flowOptTag', expressionStringProp('业务标签，用于查询，非必填', { default: '=' })),
  propEntry(
    'unitCode',
    textProp('业务所属机构、单位，非必填', {
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    }),
  ),
  propEntry(
    'userCode',
    textProp('创建人员，必填', {
      required: true,
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    }),
  ),
  propEntry('variables', mapTableProp('流程变量', '变量名', '变量值')),
  propEntry('globalVariables', mapTableProp('流程全局变量', '变量名', '变量值')),
  propEntry('workTeam', mapTableProp('办件角色人员', '角色代码', '人员代码')),
  propEntry('flowOrganize', mapTableProp('流程机构角色', '角色代码', '机构代码')),
  propEntry(
    'optParams',
    mapTableProp(
      '其他操作参数；flowVersion 可选，省略或 null 使用最新正式版本，正数指定正式版本；支持 moduleId、timeLimitStr、skipFirstNode 等',
      '参数名',
      '参数值',
    ),
  ),
];

export const createFlowContract: GatewayNodeContract = {
  componentType: 'Gateway.CreateFlow',
  nodeType: 'create-flow',
  displayNameKey: '创建流程',
  category: 'gateway-workflow',
  icon: 'Plus',
  color: '#3b82f6',
  description: '创建新流程实例，默认使用最新正式版本，可通过 optParams.flowVersion 指定正式版本',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: createFlowProps,
  ports: {
    inputs: [
      {
        id: 'input',
        label: '执行输入',
        dataType: 'any',
        description: '确定执行先后；flowCode 等业务参数从 config 读取',
      },
    ],
    outputs: [
      {
        id: 'instance',
        label: '流程实例对象（FlowInstance）',
        dataType: 'object',
        description:
          "instance 是连线端口名，不增加数据集包装字段；节点数据集直接为 Java FlowInstance。内部 JS 用 var flow = bizModel.getDataSet('node_create_flow') 后调用 flow.getFlowInstId() 和 flow.getInstState()。typed 模板/公式通过反射使用 node_create_flow.flowInstId；HTTP 序列化后的 JSON 使用 flowInstId 字段",
      },
    ],
  },
};
