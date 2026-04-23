import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const mapProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '数据集名.变量名',
    kind: 'variable',
  },
  {
    key: 'fieldMap',
    description:
      '[{"key":"fieldName","template":"字符串模版，或者表达式（=开头），优先级高于下面的value","value":"数值常量"}]',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'fieldName',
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
