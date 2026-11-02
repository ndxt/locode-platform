import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, expressionStringProp, mapTableProp, propEntry } from '../props';

export const submitFlowProps: ContractProps = [
  propEntry(
    'nodeInstId',
    expressionStringProp('待提交的流程节点，必填', { default: '=', required: true }),
  ),
  propEntry(
    'nodeOptTag',
    expressionStringProp('节点操作标签，非必填，仅用于待办查询', { default: '=' }),
  ),
  propEntry(
    'nodeOptDesc',
    expressionStringProp('节点操作描述，非必填, 仅用于待办查询', { default: '=' }),
  ),
  propEntry(
    'approvalResult',
    enumProp('审批结果，非必填；非空时校验并映射到节点操作标签', [
      enumOption('agree', '同意'),
      enumOption('agree2', '有条件同意'),
      enumOption('reject', '拒绝'),
    ]),
  ),
  propEntry(
    'approvalOpinion',
    expressionStringProp('审批意见，非必填；非空时映射到节点操作描述', { default: '=' }),
  ),
  propEntry(
    'nextApprover',
    expressionStringProp('自由链（approve.mode=F）后加签的下一审批人，非必填', { default: '=' }),
  ),
  propEntry(
    'rejectAction',
    enumProp('驳回动作，非必填；审批拒绝时覆盖节点拒绝策略直接驳回到发起人', [
      enumOption('toStart', '驳回到发起人（重回首节点）'),
    ]),
  ),
  propEntry('flowOptTag', expressionStringProp('业务标签，用于查询，非必填', { default: '=' })),
  propEntry(
    'flowOptName',
    expressionStringProp('业务名称，用于显示在待办列表中，非必填', { default: '=' }),
  ),
  propEntry('unitCode', expressionStringProp('业务所属机构、单位，非必填', { default: '=' })),
  propEntry(
    'userCode',
    expressionStringProp('本次提交的实际办理人员，必填；取自合法办理上下文，不是固定的流程创建人', {
      default: '=',
      required: true,
    }),
  ),
  propEntry('grantorUser', expressionStringProp('授权用户 userCode，非必填', { default: '=' })),
  propEntry('variables', mapTableProp('流程变量', '变量名', '变量值')),
  propEntry('globalVariables', mapTableProp('流程全局变量', '变量名', '变量值')),
  propEntry('workTeam', mapTableProp('办件角色人员', '角色代码', '人员代码')),
  propEntry('flowOrganize', mapTableProp('流程机构角色', '角色代码', '机构代码')),
  propEntry('optParams', mapTableProp('其他操作参数', '参数名', '参数值')),
];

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
    inputs: [
      {
        id: 'input',
        label: '执行输入',
        dataType: 'any',
        description: '确定执行先后；nodeInstId 等业务参数从 config 读取',
      },
    ],
    outputs: [
      {
        id: 'nextNodeInstIds',
        label: '下一节点实例 ID 列表',
        dataType: 'array',
        description: '正常提交的数据集直接为下一节点实例 ID 的 List<String>；端口不增加包装字段',
      },
    ],
  },
};
