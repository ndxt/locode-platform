import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const qrCodeProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'data',
    description: '变量， 数据集就用这个',
    kind: 'variable',
  },
  {
    key: 'fileType',
    description: 'single | allInOne | pdf',
    kind: 'enum',
    values: ['single', 'allInOne', 'pdf'],
  },
  {
    key: 'qrsEachRow',
    description: '每行显示的二维码数量 int, fileType = allInOne',
    kind: 'number',
    default: 0,
  },
  {
    key: 'fileName',
    description: '动态的 二维码文件名模版 String',
  },
  {
    key: 'content',
    description: '动态的 二维码的内容模版 String',
  },
  {
    key: 'height',
    description: '高 int 二维码的边长，目前只有正方形的二维码',
    kind: 'number',
    default: 0,
  },
  {
    key: 'padding',
    description: '边距 int 二维码边框的空白边距，单位像素，值越小越dense',
    kind: 'number',
    default: 0,
  },
  {
    key: 'topText',
    description: '动态的 二维码上方的文字模版 String',
  },
  {
    key: 'topTextFontSize',
    description: '二维码上方文字的字体大小 int',
    kind: 'number',
    default: 0,
  },
  {
    key: 'topTextFontType',
    description: '二维码上方文字的字体类型 String',
  },
  {
    key: 'topTextColor',
    description: '二维码上方文字的颜色 String',
  },
  {
    key: 'downText',
    description: '动态的 二维码下方的文字模版 String',
  },
  {
    key: 'downTextFontSize',
    description: '二维码下方文字的字体大小 int',
    kind: 'number',
    default: 0,
  },
  {
    key: 'downTextFontType',
    description: '二维码下方文字的字体类型 String',
  },
  {
    key: 'downTextColor',
    description: '二维码下方文字颜色 Color',
  },
  {
    key: 'offColor',
    description: '二维码的背景色 Color',
  },
  {
    key: 'onColor',
    description: '二维码的色块颜色 Color',
  },
  {
    key: 'frameColor',
    description: '二维码边框颜色 Color',
  },
  {
    key: 'logoImage',
    description: '二维码中间的logo图片 文件',
  },
]);

export const qrCodeContract: GatewayNodeContract = {
  componentType: 'Gateway.QrCode',
  nodeType: 'qr-code',
  displayNameKey: '二维码',
  category: 'gateway-file',
  icon: 'QrCode',
  color: '#6366f1',
  description: '生成二维码',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: qrCodeProps,
  ports: {
    inputs: [{ id: 'data', label: '数据', dataType: 'string' }],
    outputs: [{ id: 'image', label: '图片', dataType: 'any' }],
  },
};
