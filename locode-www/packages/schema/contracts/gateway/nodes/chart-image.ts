import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {enumOption, enumProp, numberProp, propEntry, textProp, typedValueSetter, variableProp} from '../props';

export const chartImageProps: ContractProps = [
  propEntry('data', variableProp('变量， 数据集就用这个')),
  propEntry('title', textProp('图表标题 String', { default: '' })),
  propEntry(
    'chartType',
    enumProp(
      '图表类型：柱状图 bar, 饼状图 pie, 折线图 line',
      [ enumOption('bar', '柱状图'),
        enumOption('pie', '饼状图'),
        enumOption('line', '折线图')],
      {
        default: 'bar',
        setter: 'enum',
      },
    ),
  ),
  propEntry('width',
    numberProp('图片宽度 int 默认400', {
      default: 400,
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    })),
  propEntry('height',
    numberProp('图片高度 int 默认300', {
      default: 300,
      setter: typedValueSetter({
        valueKinds: ['constant', 'template'],
      }),
    })),
  propEntry('style', {
    type: 'object',
    default: {},
    description: '{ 图表样式 JSONObject , 这部分比较复杂， }',
    setter: 'json',
  }),
];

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
