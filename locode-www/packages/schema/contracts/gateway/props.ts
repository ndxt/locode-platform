import {
  type ContractEnumOption,
  type ContractProp,
  type ContractPropEntry,
  type ContractProps,
  type ContractPropSetterConfig,
  type ContractTypedValueKind,
} from '../../types/contract';

export function propEntry(key: string, prop: ContractProp): ContractPropEntry {
  return { key, prop };
}

// ---------------------------------------------------------------------------
// Contract definitions
// ---------------------------------------------------------------------------

export function textProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'string',
    description,
    ...options,
  };
}

export function numberProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'number',
    description,
    ...options,
  };
}

export function booleanProp(
  description: string,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'boolean',
    description,
    ...options,
  };
}

export function enumProp(
  description: string,
  values: NonNullable<ContractProp['enum']>,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'enum',
    enum: values,
    description,
    ...options,
  };
}

export function enumOption(value: string | number, label: string): ContractEnumOption {
  return { value, label };
}

export function readOnlyMirrorProp(description: string, defaultValue: string): ContractProp {
  return {
    type: 'string',
    default: defaultValue,
    description,
    setter: {
      type: 'text',
      readOnly: true,
    },
  };
}

export function variableProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'variable',
      value: '',
    },
    description,
    setter: {
      type: 'variable',
      placeholder: '数据集名.变量名',
    },
    ...options,
  };
}

export function templateProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'template',
      value: '',
    },
    description,
    setter: {
      type: 'expression',
      placeholder: '支持模板语法 ${变量名} 或 ${数据集名.字段名} 和表达式 =变量名+数据集名.字段名',
    },
    ...options,
  };
}

export function rightValueProp(description: string): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'rightValue',
      value: '',
    },
    description,
    allowExpression: true,
    setter: {
      type: 'rightValue',
      placeholder: '数据集名.变量名 或表达式',
    },
  };
}

export function fileProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'fileId',
      value: '',
    },
    description,
    setter: {
      type: 'file',
      placeholder: '文件ID 或 数据集名.变量名',
    },
    ...options,
  };
}

export function objectListProp(
  description: string,
  columns: Array<{ key: string; label?: string; prop: ContractProp }>,
  rowTemplate: Record<string, unknown>,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'array',
    default: [],
    description,
    setter: {
      type: 'objectList',
      columns,
      rowTemplate,
    },
    ...options,
  };
}

export function mapTableProp(
  description: string,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'object',
    default: {},
    description,
    setter: {
      type: 'mapTable',
    },
    ...options,
  };
}

// 字符串列表属性 - 用于动态获取选项的场景
// 配合 commandEnum setter 使用，从后端命令动态获取选项列表
// 示例：stringListProp('表 ID，可以是多个', {
//   setter: {
//     type: 'commandEnum',
//     commandId: 'locode.database.listBoundResourceOptions',
//     multiSelect: true,
//     separator: ',',
//   },
// })
export function stringListProp(
  description: string,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'array',
    default: [],
    description,
    setter: {
      type: 'stringList',
    },
    ...options,
  };
}

// 字符串列表选择属性 - 用于静态选项列表的场景
// 选项在代码中预定义，支持多选，结果用逗号分隔
// 示例：stringListSelectProp('选择状态', [
//   enumOption('active', '激活'),
//   enumOption('inactive', '停用'),
// ], true)
export function stringListSelectProp(
  description: string,
  enumOptions: ContractEnumOption[],
  multiSelect = true,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'array',
    default: [],
    description,
    setter: {
      type: 'stringListSelect',
      options: enumOptions,
      multiSelect,
      separator: ',',
    },
    ...options,
  };
}

export function expressionStringProp(
  description: string,
  defaultValue = '',
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'string',
    default: defaultValue,
    description,
    allowExpression: true,
    setter: {
      type: 'expression',
    },
    ...options,
  };
}

export interface TypedValueSetterOptions {
  valueKinds?: ContractTypedValueKind[];
  allowCustomVariable?: boolean;
  columns?: Array<{ key: string; label?: string; prop: ContractProp }>;
}

export function typedValueSetter(options: TypedValueSetterOptions = {}): ContractPropSetterConfig {
  return {
    type: 'typedValue',
    valueKinds: options.valueKinds ?? ['constant', 'template', 'variable'],
    allowCustomVariable: options.allowCustomVariable ?? false,
    ...(options.columns ? { columns: options.columns } : {}),
  };
}

export function typedValueProp(
  description: string,
  options: TypedValueSetterOptions & {
    defaultValue?: unknown;
  } = {},
  propOptions: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'any',
    default: options.defaultValue ?? '',
    description,
    setter: typedValueSetter(options),
    ...propOptions,
  };
}

const gatewayNodeLogLevelOptions = [
  enumOption('error', 'Error'),
  enumOption('info', 'Info'),
  enumOption('debug', 'Debug'),
];

const charsetOptions = [
  enumOption('UTF-8', 'UTF-8'),
  enumOption('GBK', 'GBK'),
  enumOption('GB2312', 'GB2312'),
  enumOption('ISO-8859-1', 'ISO-8859-1'),
  enumOption('US-ASCII', 'US-ASCII'),
];

export function charsetProp(description = '文件编码', options: Partial<ContractProp> = {}): ContractProp {
  return enumProp(description, charsetOptions, { setter: 'enum', ...options });
}

export const gatewayCommonNodeProps: ContractProps = [
  propEntry('name', textProp('节点名称，用于生成后台节点 name。', { default: '' })),
  propEntry(
    'description',
    textProp('节点说明，用于生成后台节点 description。', {
      default: '',
      setter: 'textarea',
    }),
  ),
  propEntry(
    'exceptionAsError',
    booleanProp('执行节点异常时，是否将异常视为错误并中断流程。', { default: true }),
  ),
  propEntry(
    'logLevel',
    enumProp('节点日志级别：error|info|debug，默认info。', gatewayNodeLogLevelOptions, {
      default: 'info',
      setter: 'enum',
    }),
  ),
];
