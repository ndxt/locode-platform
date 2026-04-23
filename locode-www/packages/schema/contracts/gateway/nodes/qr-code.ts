import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, textProp, numberProp, enumProp, enumOption, variableProp } from '../props';

export const qrCodeProps: ContractProps = [
  propEntry('data', variableProp('变量， 数据集就用这个')),
  propEntry(
    'fileType',
    enumProp(
      'single | allInOne | pdf',
      [
        enumOption('single', 'single'),
        enumOption('allInOne', 'allInOne'),
        enumOption('pdf', 'pdf'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'qrsEachRow',
    numberProp('每行显示的二维码数量 int, fileType = allInOne', { default: 0 }),
  ),
  propEntry('fileName', textProp('动态的 二维码文件名模版 String', { default: '' })),
  propEntry('content', textProp('动态的 二维码的内容模版 String', { default: '' })),
  propEntry('height', numberProp('高 int 二维码的边长，目前只有正方形的二维码', { default: 0 })),
  propEntry(
    'padding',
    numberProp('边距 int 二维码边框的空白边距，单位像素，值越小越dense', { default: 0 }),
  ),
  propEntry('topText', textProp('动态的 二维码上方的文字模版 String', { default: '' })),
  propEntry('topTextFontSize', numberProp('二维码上方文字的字体大小 int', { default: 0 })),
  propEntry('topTextFontType', textProp('二维码上方文字的字体类型 String', { default: '' })),
  propEntry('topTextColor', textProp('二维码上方文字的颜色 String', { default: '' })),
  propEntry('downText', textProp('动态的 二维码下方的文字模版 String', { default: '' })),
  propEntry('downTextFontSize', numberProp('二维码下方文字的字体大小 int', { default: 0 })),
  propEntry('downTextFontType', textProp('二维码下方文字的字体类型 String', { default: '' })),
  propEntry('downTextColor', textProp('二维码下方文字颜色 Color', { default: '' })),
  propEntry('offColor', textProp('二维码的背景色 Color', { default: '' })),
  propEntry('onColor', textProp('二维码的色块颜色 Color', { default: '' })),
  propEntry('frameColor', textProp('二维码边框颜色 Color', { default: '' })),
  propEntry('logoImage', textProp('二维码中间的logo图片 文件', { default: '' })),
];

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
