import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
} from '../props';

export const serialNumberProps: ContractProps = [
  propEntry(
    'codeCode',
    textProp('序列号代码（必填）', {
      required: true,
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
    }),
  ),
  propEntry(
    'optTye',
    enumProp(
      '序列号类型：new(生成) | view(预览)，默认new',
      [enumOption('new', '生成'), enumOption('view', '预览')],
      { default: 'new', setter: 'enum' },
    ),
  ),
  propEntry(
    'baseDateType',
    enumProp(
      '基准日期类型：Y(年) | M(月) | W(周) | D(日) | N(无周期)，默认Y',
      [
        enumOption('Y', '年'),
        enumOption('M', '月'),
        enumOption('W', '周'),
        enumOption('D', '日'),
        enumOption('N', '无周期'),
      ],
      { default: 'Y', setter: 'enum' },
    ),
  ),
  propEntry(
    'lshField',
    textProp('返回结果中序列号字段名，默认lsh', {
      default: 'lsh',
    }),
  ),
  propEntry(
    'owner',
    textProp('序列号拥有者代码，默认空', {
      default: '',
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
    }),
  ),
  propEntry('isBaseDate', booleanProp('是否使用自定义基准日期，默认false', { default: false })),
  propEntry(
    'codeBaseDate',
    textProp('自定义基准日期，默认当前时间', {
      default: '',
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      dependsOn: { field: 'isBaseDate', value: true },
    }),
  ),
  propEntry(
    'template',
    textProp('序列号模板，支持变量替换', {
      default: 'lsh',
    }),
  ),
  propEntry(
    'databaseId',
    textProp('可选数据库资源；配置后流水号与该资源业务写入使用同一事务，留空沿用平台流水号', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
    }),
  ),
  propEntry(
    'serialTable',
    textProp(
      '资源流水池表名；必须有 OWNER_CODE、CODE_CODE、CODE_DATE、CUR_NO、CREATE_TIME、LAST_CODE_TIME 列及三列主键',
      {
        default: 'LOCODE_OPT_NUMBER_POOL',
        setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
      },
    ),
  ),
  propEntry(
    'minValue',
    numberProp('资源模式已使用序号下限，默认0；只提高下限，不重置已有流水号', {
      default: 0,
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
    }),
  ),
  propEntry(
    'maxValue',
    numberProp('资源模式序号上限；留空为Long.MAX_VALUE，达到上限后拒绝分配', {
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
    }),
  ),
];

export const serialNumberContract: GatewayNodeContract = {
  componentType: 'Gateway.SerialNumber',
  nodeType: 'serial-number',
  displayNameKey: '流水号',
  category: 'gateway-system',
  icon: 'Hash',
  color: '#3b82f6',
  description: '生成流水号',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: serialNumberProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'serialNo', label: '流水号', dataType: 'string' }],
  },
};
