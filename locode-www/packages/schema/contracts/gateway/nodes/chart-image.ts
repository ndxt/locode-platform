import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {gatewayCallParamsProps, propEntry, typedValueSetter} from '../props';

export const chartImageProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'title',
    description: '图表标题 String',
  },
  {
    key: 'data',
    description: '变量， 数据集就用这个',
    kind: 'variable',
  },
  {
    key: 'chartType',
    description: '图表类型：柱状图 bar, 饼状图 pie, 折线图 line',
  },
  {
    key: 'width',
    description: '图片宽度 int 默认400',
    kind: 'number',
    default: 400,
  },
  {
    key: 'height',
    description: '图片高度 int 默认300',
    kind: 'number',
    default: 300,
  },
  {
    key: 'style',
    description: '{ 图表样式 JSONObject , 这部分比较复杂， }',
    kind: 'json',
  },
]);

export const chartImageContract: GatewayNodeContract = {
  componentType: 'Gateway.ChartImage',
  nodeType: 'chart-image',
  displayNameKey: '图表图片',
  category: 'gateway-file',
  icon: 'Image',
  color: '#3b82f6',
  description: '生成图表图片',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: chartImageProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'array' }],
    outputs: [{ id: 'image', label: '图片', dataType: 'any' }],
  },
};
