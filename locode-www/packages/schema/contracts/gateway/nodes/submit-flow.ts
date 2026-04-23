import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const submitFlowProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'nodeInstId',
    description: '待提交的流程节点，必填',
    required: true,
  },
  {
    key: 'grantorUser',
    description: '授权用户 userCode，非必填',
    required: true,
  },
  {
    key: 'flowOptName',
    description: '业务名称，用于显示在待办列表中，非必填',
    kind: 'number',
    default: 0,
    required: true,
  },
  {
    key: 'flowOptId',
    description: '业务主键，非必填',
    required: true,
  },
  {
    key: 'flowOptTag',
    description: '业务标签，用于查询，非必填',
    required: true,
  },
  {
    key: 'unitCode',
    description: '业务所属机构、单位，非必填',
    required: true,
  },
  {
    key: 'userCode',
    description: '创建人员，必填',
    required: true,
  },
  {
    key: 'variables',
    description:
      '[{"key":"流程变量名","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '流程变量名',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
  {
    key: 'globalVariables',
    description:
      '[{"key":"流程全局变量名","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '流程全局变量名',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
  {
    key: 'workTeam',
    description:
      '[{"key":"办件角色代码：roleCode","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"办件人员常量，可以是数组"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '办件角色代码：roleCode',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '办件人员常量，可以是数组',
      },
    ],
  },
  {
    key: 'flowOrganize',
    description:
      '[{"key":"流程机构角色代码：roleCode","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"流程机构常量，可以是数组"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '流程机构角色代码：roleCode',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '流程机构常量，可以是数组',
      },
    ],
  },
  {
    key: 'optParams',
    description:
      '[{"key":"其他操作参数名称","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '其他操作参数名称',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
]);

export const submitFlowContract: GatewayNodeContract = {
  componentType: 'Gateway.SubmitFlow',
  nodeType: 'submit-flow',
  displayNameKey: '提交流程',
  category: 'gateway-workflow',
  icon: 'Check',
  color: '#22c55e',
  description: '提交流程实例',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: submitFlowProps,
  ports: {
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
