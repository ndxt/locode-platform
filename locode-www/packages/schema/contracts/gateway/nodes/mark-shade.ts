import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  numberProp,
  booleanProp,
  enumProp,
  enumOption,
  typedValueProp,
  variableProp,
} from '../props';

export const markShadeProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'imageText | pdfText | pdfImage | textShade',
      [
        enumOption('imageText', 'imageText'),
        enumOption('pdfText', 'pdfText'),
        enumOption('pdfImage', 'pdfImage'),
        enumOption('textShade', 'textShade'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('fileData', variableProp('需要添加水印的文件(S)，目前仅支持图片和pdf')),
  propEntry(
    'imageFile',
    textProp('图片水印文件，仅optType=pdfImage时有效', {
      default: '',
      dependsOn: { field: 'optType', value: 'pdfImage' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'x',
    numberProp('float 水印图片的X坐标，比例值-1 ～ 1 之间，0.5为pdf页面中心', {
      default: -1,
      dependsOn: { field: 'optType', value: 'pdfImage' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'y',
    numberProp('y坐标', {
      default: 0,
      dependsOn: { field: 'optType', value: 'pdfImage' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'width',
    numberProp('float 水印图片的宽度，<0 为原始图片宽度 , 0~1之间为缩放比例， &bg;1 为实际值', {
      default: 0,
      dependsOn: { field: 'optType', value: 'pdfImage' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'height',
    numberProp('float 水印图片的高度，<0 为原始图片高度 , 0~1之间为缩放比例， &bg;1 为实际值', {
      default: 0,
      dependsOn: { field: 'optType', value: 'pdfImage' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'opacity',
    numberProp('string 水印透明度', {
      default: 0,
      dependsOn: { field: 'optType', value: 'pdfImage' },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'page',
    numberProp(
      'int 水印图片的所在页码，-1为所有页面都添加水印，0~N为指定页码添加水印, //-- 以下是 optType = imageText 给图片文件(s)添加文字(S)水印',
      {
        default: -1,
        dependsOn: { field: 'optType', value: 'pdfImage' },
        resetOnHidden: 'default',
      },
    ),
  ),
  propEntry(
    'fontType',
    textProp('string 水印字体 这个暂时无效', {
      default: '',
      dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'fontSize',
    numberProp('string 水印字体大小', {
      default: 0,
      dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'color',
    textProp('string 水印颜色', {
      default: '',
      dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('textList', {
    type: 'array',
    default: [],
    description: '[ { x: x坐标',
    setter: 'json',
    dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
    resetOnHidden: 'default',
  }),
  propEntry('text', {
    ...typedValueProp('文字列表，可以是单个文字，也可以是一个文字列表', {
      valueKinds: ['constant', 'template', 'variable', 'json-string', 'json-string-template'],
      defaultValue: '',
    }),
    dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
    resetOnHidden: 'default',
  }),
  propEntry(
    'rotation',
    textProp('string 水印旋转角度', {
      default: '',
      dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'isRepeat',
    booleanProp(
      'true | false 水印是否重复, //-- 以下是 optType = textShade 给pdf中的文字添加底色',
      {
        default: false,
        dependsOn: { field: 'optType', value: 'textShade' },
        resetOnHidden: 'default',
      },
    ),
  ),
];

export const markShadeContract: GatewayNodeContract = {
  componentType: 'Gateway.MarkShade',
  nodeType: 'mark-shade',
  displayNameKey: '标记 shading',
  category: 'gateway-file',
  icon: 'Highlighter',
  color: '#f59e0b',
  description: '标记数据区域',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: markShadeProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'array' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'array' }],
  },
};
