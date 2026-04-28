import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {
  booleanProp,
  colorProp,
  enumOption,
  enumProp, expressionStringProp,
  fileProp, fontProp,
  numberProp, objectListProp,
  propEntry,
  textProp, typedValueSetter,
} from '../props';

export const markShadeProps: ContractProps = [
  propEntry(
    'optType',
    enumProp(
      'imageText | pdfText | pdfImage | textShade',
      [
        enumOption('imageText', '图片添加文字'),
        enumOption('pdfText', 'pdf添加文字底纹'),
        enumOption('pdfImage', 'pdf添加图片水印'),
        enumOption('textShade', 'pdf高亮文字'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('fileData', fileProp('需要添加水印的文件(S)，目前仅支持图片和pdf',{
      required: true,
      setter: typedValueSetter({  valueKinds: ['fileId', 'variable'], }),
  })),
  propEntry(
    'imageFile',
    fileProp('图片水印文件，仅optType=pdfImage时有效', {
      required: true,
      setter: typedValueSetter({  valueKinds: ['fileId', 'variable'], }),
      dependsOn: { field: 'optType', value: 'pdfImage' },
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
    fontProp('string 水印字体', {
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
    colorProp('水印颜色', {
      dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('textList',
    objectListProp(
      '文字与位置信息',
      [
        { key: 'x', label: 'X坐标', prop: numberProp('X坐标') },
        { key: 'y', label: 'Y做表', prop: numberProp('Y做表') },
        { key: 'text', label: '文字', prop: expressionStringProp('水印文字') },
      ],
      { x: 0, y: 0, text: '' },
      { dependsOn: { field: 'optType', op: 'in', value: 'imageText'},
        resetOnHidden: 'default',
      }
  )),
  propEntry(
    'text',
    textProp('水印文字内容', {
      default: '',
      dependsOn: { field: 'optType', op: 'in', values: ['pdfText', 'textShade'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'rotation',
    numberProp('string 水印旋转角度', {
      default: 45,
      dependsOn: { field: 'optType', op: 'in', values: ['imageText', 'pdfText'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'isRepeat',
    booleanProp(
      'true | false 水印是否重复',
      {
        default: false,
        dependsOn: { field: 'optType', value: 'pdfText' },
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
