import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  colorProp,
  enumOption,
  enumProp,
  expressionStringProp,
  fileProp,
  fontProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const qrCodeProps: ContractProps = [
  propEntry(
    'data',
    variableProp('数据集', {
      setter: typedValueSetter({ valueKinds: ['variable', 'template', 'variable-template'] }),
    }),
  ),
  propEntry(
    'fileType',
    enumProp(
      'single | allInOne | pdf',
      [
        enumOption('single', '单个二维码'),
        enumOption('allInOne', '多个二维码一个文件'),
        enumOption('pdf', '转pdf文件'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry(
    'qrsEachRow',
    numberProp('每行显示的二维码数量，fileType = allInOne', {
      default: 4,
      dependsOn: { field: 'fileType', value: 'allInOne' },
    }),
  ),
  propEntry(
    'fileName',
    textProp('二维码文件名模版', {
      setter: typedValueSetter({ valueKinds: ['template', 'constant'] }),
    }),
  ),
  propEntry('content', expressionStringProp('二维码的内容模版')),
  propEntry('height', numberProp('二维码的边长（正方形）', { default: 200 })),
  propEntry('padding', numberProp('二维码边框的空白边距，单位像素', { default: 10 })),
  propEntry('topText', expressionStringProp('二维码上方的文字模版')),
  propEntry('topTextFontSize', numberProp('二维码上方文字的字体大小', { default: 12 })),
  propEntry('topTextFontType', textProp('二维码上方文字的字体类型', { default: '' })),
  propEntry('topTextColor', colorProp('二维码上方文字的颜色')),
  propEntry('downText', expressionStringProp('二维码下方的文字模版')),
  propEntry('downTextFontSize', numberProp('二维码下方文字的字体大小', { default: 12 })),
  propEntry('downTextFontType', fontProp('二维码下方文字的字体类型')),
  propEntry('downTextColor', colorProp('二维码下方文字颜色')),
  propEntry('offColor', colorProp('二维码的背景色', { default: '#FFFFFF' })),
  propEntry('onColor', colorProp('二维码的色块颜色')),
  propEntry('frameColor', colorProp('二维码边框颜色')),
  propEntry(
    'logoImage',
    fileProp('二维码中间的logo图片', {
      setter: { type: 'file', valueKinds: ['fileId', 'filePath', 'variable'] },
    }),
  ),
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
