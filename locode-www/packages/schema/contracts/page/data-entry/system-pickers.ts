import {
  defineContractProps,
  COMPONENT_CONTRACT_V1_VERSION,
  type ComponentContract,
} from '../../../types/contract';

const commonPickerProps = {
  value: {
    type: 'any' as const,
    allowExpression: true,
    description: '当前系统编码；单选为 string，多选为 string[]',
    setterGroup: 'basic',
  },
  defaultValue: {
    type: 'any' as const,
    allowExpression: true,
    description: '默认系统编码',
    setterGroup: 'basic',
  },
  mode: {
    type: 'enum' as const,
    enum: ['multiple'],
    allowExpression: true,
    description: '留空为单选，multiple 为多选',
    setterGroup: 'basic',
  },
  placeholder: {
    type: 'string' as const,
    allowExpression: true,
    description: '占位提示',
    setterGroup: 'basic',
  },
  allowClear: {
    type: 'boolean' as const,
    default: true,
    allowExpression: true,
    description: '是否允许清除',
    setterGroup: 'interaction',
  },
  showSearch: {
    type: 'boolean' as const,
    default: true,
    allowExpression: true,
    description: '是否允许按名称和编码搜索',
    setterGroup: 'interaction',
  },
  disabled: {
    type: 'boolean' as const,
    default: false,
    allowExpression: true,
    description: '是否禁用',
    setterGroup: 'interaction',
  },
  topUnit: {
    type: 'string' as const,
    allowExpression: true,
    description: '租户顶级机构编码；留空时使用页面运行时租户',
    setterGroup: 'advanced',
  },
  className: {
    type: 'string' as const,
    allowExpression: true,
    description: '自定义类名',
    setterGroup: 'advanced',
  },
  style: {
    type: 'object' as const,
    allowExpression: true,
    setter: { type: 'object' as const, layout: 'compactObject' as const },
    description: '自定义样式',
    setterGroup: 'advanced',
  },
};

const setterGroups: ComponentContract['setterGroups'] = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Settings', defaultOpen: true },
  { key: 'interaction', label: '交互', category: 'interaction', icon: 'MousePointerClick' },
  { key: 'advanced', label: '高级', category: 'advanced', icon: 'SlidersHorizontal' },
];

export const userPickerContract: ComponentContract = {
  componentType: 'UserPicker',
  runtimeType: 'locode.UserPicker',
  category: 'data-entry',
  icon: 'UserRoundSearch',
  version: COMPONENT_CONTRACT_V1_VERSION,
  usageScenario: '从当前租户的系统用户中选择责任人、协办人、审批人等，值为 userCode',
  setterGroups,
  props: defineContractProps({
    ...commonPickerProps,
    placeholder: {
      ...commonPickerProps.placeholder,
      default: '请选择人员',
    },
  }),
  events: {
    onChange: {
      description: '人员编码变化时触发',
      params: [{ name: 'value', type: 'string | string[]' }],
    },
  },
  slots: {},
  children: { type: 'none' },
};

export const unitPickerContract: ComponentContract = {
  componentType: 'UnitPicker',
  runtimeType: 'locode.UnitPicker',
  category: 'data-entry',
  icon: 'Building2',
  version: COMPONENT_CONTRACT_V1_VERSION,
  usageScenario: '从当前租户的系统机构树中选择部门或机构，值为 unitCode',
  setterGroups,
  props: defineContractProps({
    ...commonPickerProps,
    placeholder: {
      ...commonPickerProps.placeholder,
      default: '请选择机构',
    },
  }),
  events: {
    onChange: {
      description: '机构编码变化时触发',
      params: [{ name: 'value', type: 'string | string[]' }],
    },
  },
  slots: {},
  children: { type: 'none' },
};
