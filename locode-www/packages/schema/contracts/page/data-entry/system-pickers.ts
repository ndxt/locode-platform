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
    description: '兼容旧页面和本地缓存命名空间；服务端始终使用认证租户，不能据此跨租户查询',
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
  keyword: {
    type: 'string' as const,
    allowExpression: true,
    description: '后端选项查询关键字',
    setterGroup: 'filter',
  },
  pageNo: {
    type: 'number' as const,
    default: 1,
    allowExpression: true,
    description: '选项查询页码',
    setterGroup: 'advanced',
  },
  pageSize: {
    type: 'number' as const,
    default: 200,
    allowExpression: true,
    description: '选项查询每页数量',
    setterGroup: 'advanced',
  },
};

const systemPickerFilterProps = {
  unitCode: {
    type: 'string' as const,
    allowExpression: true,
    description: '限定机构编码；人员选择时仅返回该机构范围内的人员',
    setterGroup: 'filter',
  },
  includeSubUnits: {
    type: 'boolean' as const,
    default: false,
    allowExpression: true,
    description: '限定机构时是否包含下级机构',
    setterGroup: 'filter',
  },
  formula: {
    type: 'string' as const,
    allowExpression: true,
    description: '服务端权限表达式；与 formulaCode 按后端约定选择其一',
    setterGroup: 'filter',
  },
  formulaCode: {
    type: 'string' as const,
    allowExpression: true,
    description: '已保存的权限表达式编码',
    setterGroup: 'filter',
  },
  calcParams: {
    type: 'object' as const,
    allowExpression: true,
    setter: { type: 'object' as const, layout: 'compactObject' as const },
    description: '权限表达式计算参数',
    setterGroup: 'filter',
  },
};

const setterGroups: ComponentContract['setterGroups'] = [
  { key: 'basic', label: '基础', category: 'data', icon: 'Settings', defaultOpen: true },
  { key: 'filter', label: '数据范围', category: 'data', icon: 'ListFilter' },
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
    ...systemPickerFilterProps,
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
    ...systemPickerFilterProps,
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

export const dictionaryPickerContract: ComponentContract = {
  componentType: 'DictionaryPicker',
  runtimeType: 'locode.DictionaryPicker',
  category: 'data-entry',
  icon: 'BookOpenText',
  version: COMPONENT_CONTRACT_V1_VERSION,
  usageScenario: '从平台数据字典中选择业务编码，值为 dataCode',
  setterGroups,
  props: defineContractProps({
    ...commonPickerProps,
    catalogCode: {
      type: 'string',
      required: true,
      allowExpression: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.dictionary.listCatalogOptions',
      },
      description: '数据字典 catalogCode；运行时通过统一选项接口读取条目',
      setterGroup: 'basic',
    },
    placeholder: {
      ...commonPickerProps.placeholder,
      default: '请选择数据字典',
    },
  }),
  events: {
    onChange: {
      description: '数据字典编码变化时触发',
      params: [{ name: 'value', type: 'string | string[]' }],
    },
  },
  slots: {},
  children: { type: 'none' },
};

export const unitUserPickerContract: ComponentContract = {
  componentType: 'UnitUserPicker',
  runtimeType: 'locode.UnitUserPicker',
  category: 'data-entry',
  icon: 'UsersRound',
  version: COMPONENT_CONTRACT_V1_VERSION,
  usageScenario: '从指定机构及其可选下级机构中选择人员，值为 userCode',
  setterGroups,
  props: defineContractProps({
    ...commonPickerProps,
    ...systemPickerFilterProps,
    unitCode: {
      ...systemPickerFilterProps.unitCode,
      description: '可选所属机构编码；也可仅使用权限表达式过滤',
    },
    placeholder: {
      ...commonPickerProps.placeholder,
      default: '请选择机构人员',
    },
  }),
  events: {
    onChange: {
      description: '机构人员编码变化时触发',
      params: [{ name: 'value', type: 'string | string[]' }],
    },
  },
  slots: {},
  children: { type: 'none' },
};
