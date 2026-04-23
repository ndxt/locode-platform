import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const markShadeProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'optType',
    description: 'imageText | pdfText | pdfImage | textShade',
    kind: 'enum',
    values: ['imageText', 'pdfText', 'pdfImage', 'textShade'],
  },
  {
    key: 'fileData',
    description: '需要添加水印的文件(S)，目前仅支持图片和pdf',
    kind: 'variable',
  },
  {
    key: 'imageFile',
    description: '图片水印文件，仅optType=pdfImage时有效',
  },
  {
    key: 'x',
    description: 'float 水印图片的X坐标，比例值-1 ～ 1 之间，0.5为pdf页面中心',
    kind: 'number',
    default: -1,
  },
  {
    key: 'y',
    description: 'y坐标',
    kind: 'number',
    default: 0,
  },
  {
    key: 'width',
    description: 'float 水印图片的宽度，<0 为原始图片宽度 , 0~1之间为缩放比例， &bg;1 为实际值',
    kind: 'number',
    default: 0,
  },
  {
    key: 'height',
    description: 'float 水印图片的高度，<0 为原始图片高度 , 0~1之间为缩放比例， &bg;1 为实际值',
    kind: 'number',
    default: 0,
  },
  {
    key: 'opacity',
    description: 'string 水印透明度',
    kind: 'number',
    default: 0,
  },
  {
    key: 'page',
    description:
      'int 水印图片的所在页码，-1为所有页面都添加水印，0~N为指定页码添加水印, //-- 以下是 optType = imageText 给图片文件(s)添加文字(S)水印',
    kind: 'number',
    default: -1,
  },
  {
    key: 'fontType',
    description: 'string 水印字体 这个暂时无效',
  },
  {
    key: 'fontSize',
    description: 'string 水印字体大小',
    kind: 'number',
    default: 0,
  },
  {
    key: 'color',
    description: 'string 水印颜色',
  },
  {
    key: 'textList',
    description: '[ { x: x坐标',
    kind: 'number',
    default: 0,
  },
  {
    key: 'text',
    description: '文字列表，可以是单个文字，也可以是一个文字列表',
    kind: 'number',
    default: 0,
  },
  {
    key: 'rotation',
    description: 'string 水印旋转角度',
  },
  {
    key: 'isRepeat',
    description: 'true | false 水印是否重复, //-- 以下是 optType = textShade 给pdf中的文字添加底色',
    kind: 'boolean',
    default: false,
  },
]);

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
