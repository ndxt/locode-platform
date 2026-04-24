import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, expressionStringProp, typedValueProp, variableProp } from '../props';

export const mapProps: ContractProps = [
  propEntry('data', variableProp('数据集名.变量名')),
  propEntry(
    'fieldMap',
    typedValueProp(
      '[{"key":"fieldName","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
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
          { key: 'key', label: 'key', prop: textProp('fieldName', { default: '' }) },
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

export const mapContract: GatewayNodeContract = {
  componentType: 'Gateway.Map',
  nodeType: 'map',
  displayNameKey: '字段映射',
  category: 'gateway-data-proc',
  icon: 'ArrowLeftRight',
  color: '#a855f7',
  description: '将数据集中的内容通过表达式映射生成新的数据集',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: mapProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
