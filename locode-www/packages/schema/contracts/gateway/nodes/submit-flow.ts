import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {propEntry, textProp, expressionStringProp, typedValueProp, expressionStringProp} from '../props';

export const submitFlowProps: ContractProps = [
  propEntry('nodeInstId', expressionStringProp('待提交的流程节点，必填', { default: '=', required: true })),
  propEntry('nodeOptTag', expressionStringProp('节点操作标签，非必填，仅用于待办查询', { default: '=' })),
  propEntry('nodeOptDesc', expressionStringProp('节点操作描述，非必填, 仅用于待办查询', { default: '=' })),
  propEntry('flowOptTag', expressionStringProp('业务标签，用于查询，非必填', { default: '=' })),
  propEntry('flowOptName', expressionStringProp('业务名称，用于显示在待办列表中，非必填', { default: '=' })),
  propEntry('unitCode', expressionStringProp('业务所属机构、单位，非必填', { default: '=' })),
  propEntry('userCode', expressionStringProp('创建人员，必填', { default: '=', required: true })),
  propEntry('grantorUser', expressionStringProp('授权用户 userCode，非必填', { default: '=' })),
  propEntry(
    'variables',
    typedValueProp(
      '[{"key":"流程变量名","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
      {
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
        defaultValue: { __type__: 'list-as-map', value: [] },
        columns: [
          { key: 'key', label: 'key', prop: textProp('流程变量名', { default: '' }) },
          {
            key: 'template',
            label: 'template',
            prop: expressionStringProp(
              '字符串模版，或者表达式（=开头），优先级高于下面的value',
              '',
            ),
          },
          { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
        ],
      },
    ),
  ),
  propEntry(
    'globalVariables',
    typedValueProp(
      '[{"key":"流程全局变量名","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
      {
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
        defaultValue: { __type__: 'list-as-map', value: [] },
        columns: [
          { key: 'key', label: 'key', prop: textProp('流程全局变量名', { default: '' }) },
          {
            key: 'template',
            label: 'template',
            prop: expressionStringProp(
              '字符串模版，或者表达式（=开头），优先级高于下面的value',
              '',
            ),
          },
          { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
        ],
      },
    ),
  ),
  propEntry(
    'workTeam',
    typedValueProp(
      '[{"key":"办件角色代码：roleCode","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"办件人员常量，可以是数组"}]',
      {
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
        defaultValue: { __type__: 'list-as-map', value: [] },
        columns: [
          { key: 'key', label: 'key', prop: textProp('办件角色代码：roleCode', { default: '' }) },
          {
            key: 'template',
            label: 'template',
            prop: expressionStringProp(
              '字符串模版，或者表达式（=开头），优先级高于下面的value',
              '',
            ),
          },
          {
            key: 'value',
            label: 'value',
            prop: textProp('办件人员常量，可以是数组', { default: '' }),
          },
        ],
      },
    ),
  ),
  propEntry(
    'flowOrganize',
    typedValueProp(
      '[{"key":"流程机构角色代码：roleCode","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"流程机构常量，可以是数组"}]',
      {
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
        defaultValue: { __type__: 'list-as-map', value: [] },
        columns: [
          {
            key: 'key',
            label: 'key',
            prop: textProp('流程机构角色代码：roleCode', { default: '' }),
          },
          {
            key: 'template',
            label: 'template',
            prop: expressionStringProp(
              '字符串模版，或者表达式（=开头），优先级高于下面的value',
              '',
            ),
          },
          {
            key: 'value',
            label: 'value',
            prop: textProp('流程机构常量，可以是数组', { default: '' }),
          },
        ],
      },
    ),
  ),
  propEntry(
    'optParams',
    typedValueProp(
      '[{"key":"其他操作参数名称","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
      {
        valueKinds: [
          'constant',
          'template',
          'variable',
          'json-string',
          'json-string-template',
          'list-as-map',
        ],
        defaultValue: { __type__: 'list-as-map', value: [] },
        columns: [
          { key: 'key', label: 'key', prop: textProp('其他操作参数名称', { default: '' }) },
          {
            key: 'template',
            label: 'template',
            prop: expressionStringProp(
              '字符串模版，或者表达式（=开头），优先级高于下面的value',
              '',
            ),
          },
          { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
        ],
      },
    ),
  ),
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
    inputs: [{ id: 'flowId', label: '流程 ID', dataType: 'string' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
