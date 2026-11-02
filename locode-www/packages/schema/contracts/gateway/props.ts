import {
  type ContractEnumOption,
  type ContractProp,
  type ContractPropEntry,
  type ContractProps,
  type ContractPropSetterConfig,
  type ContractPropSetterColumn,
  type ContractPropSetterType,
  type ContractTypedValueKind,
} from '../../types/contract';

export function propEntry(key: string, prop: ContractProp): ContractPropEntry {
  return { key, prop };
}

/**
 * 预设 setter 的辅助函数使用的选项类型。
 * setter 字段允许传入部分配置（不要求 type），函数内部会自动补全。
 */
export type PropOptions = Omit<Partial<ContractProp>, 'setter'> & {
  setter?: ContractPropSetterType | Partial<ContractPropSetterConfig>;
};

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

export function enumOption(
  value: string | number,
  label: string,
  options: Omit<ContractEnumOption, 'value' | 'label'> = {},
): ContractEnumOption {
  return { value, label, ...options };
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

export function variableProp(
  description: string,
  options: Partial<ContractProp> = {},
): ContractProp {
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

export function leftValueProp(description: string): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'leftValue',
      value: '',
    },
    description,
    allowExpression: true,
    setter: {
      type: 'leftValue',
      placeholder: '数据集名.变量名 或表达式',
    },
  };
}

export function fileProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'object',
    default: {
      __type__: 'filePath',
      value: '',
    },
    description,
    setter: {
      type: 'file',
      valueKinds: ['filePath', 'fileId', 'variable'],
      placeholder: '文件ID 或 数据集名.变量名',
    },
    ...options,
  };
}

export function objectListProp(
  description: string,
  columns: ContractPropSetterColumn[],
  rowTemplate: Record<string, unknown>,
  options: PropOptions = {},
): ContractProp {
  const { setter, ...propOptions } = options;
  const setterOverrides = typeof setter === 'object' ? setter : undefined;
  return {
    type: 'array',
    default: [],
    description,
    setter: {
      ...setterOverrides,
      type: 'objectList',
      columns: setterOverrides?.columns ?? columns,
      rowTemplate: setterOverrides?.rowTemplate ?? rowTemplate,
    },
    ...propOptions,
  };
}

/**
 * 键值对属性 设置，可以用一个表格设置键值对
 * 通过 keyLabel 和 valueLabel 配置 key / value 标题，value 默认支持常量、变量、模板。
 * mapTableLayout 默认为 horizontal，传 table 时使用表头布局。
 * @param description 描述
 * @param keyLabel key列的标签
 * @param valueLabel value列的标签
 * @param options 属性选项
 */
export function mapTableProp(
  description: string,
  keyLabel: string,
  valueLabel: string,
  options: PropOptions = {},
): ContractProp {
  const { setter, ...propOptions } = options;
  const setterOverrides = typeof setter === 'object' ? setter : undefined;
  return {
    type: 'object',
    default: {},
    description,
    setter: {
      ...setterOverrides,
      type: 'mapTable',
      keyLabel: setterOverrides?.keyLabel ?? keyLabel,
      valueLabel: setterOverrides?.valueLabel ?? valueLabel,
      valueKinds: setterOverrides?.valueKinds ?? ['constant', 'template'],
      mapTableLayout: setterOverrides?.mapTableLayout ?? 'horizontal',
    },
    ...propOptions,
  };
}

export function charsetProp(
  description = '文件编码',
  options: Partial<ContractProp> = {},
): ContractProp {
  return enumProp(description, charsetOptions, { setter: 'enum', ...options });
}

export function fontProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return enumProp(description, fontOptions, { setter: 'enum', ...options });
}

export function datetimeProp(
  description: string,
  options: Partial<ContractProp> = {},
): ContractProp {
  return {
    type: 'string',
    default: '',
    description,
    setter: typedValueSetter({
      valueKinds: ['constant', 'template', 'variable'],
    }),
    ...options,
  };
}

export function colorProp(description: string, options: Partial<ContractProp> = {}): ContractProp {
  return {
    type: 'string',
    default: '#000000',
    description,
    setter: {
      type: 'color',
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

export function expressionStringProp(
  description: string,
  options: Partial<ContractProp> & { default?: string } = {},
): ContractProp {
  return {
    type: 'string',
    default: options.default ?? '',
    description,
    allowExpression: true,
    setter: {
      type: 'expression',
      placeholder: '支持模板语法 ${变量名} 或 ${数据集名.字段名} 和表达式 =变量名+数据集名.字段名',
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

const fontOptions = [
  enumOption('SimSun', '宋体'),
  enumOption('SimHei', '黑体'),
  enumOption('KaiTi', '楷体'),
  enumOption('FangSong', '仿宋'),
  enumOption('Microsoft YaHei', '微软雅黑'),
  enumOption('Arial', 'Arial'),
  enumOption('Helvetica', 'Helvetica'),
  enumOption('Times New Roman', 'Times New Roman'),
  enumOption('Courier New', 'Courier New'),
  enumOption('Georgia', 'Georgia'),
  enumOption('Verdana', 'Verdana'),
  enumOption('Comic Sans MS', 'Comic Sans MS'),
  enumOption('Trebuchet MS', 'Trebuchet MS'),
  enumOption('Impact', 'Impact'),
  enumOption('Palatino', 'Palatino'),
  enumOption('Garamond', 'Garamond'),
  enumOption('Bookman', 'Bookman'),
];

// 常用颜色常量
export const COLOR_CONSTANTS = {
  BLACK: '#000000',
  WHITE: '#FFFFFF',
  RED: '#FF0000',
  GREEN: '#00FF00',
  BLUE: '#0000FF',
  YELLOW: '#FFFF00',
  CYAN: '#00FFFF',
  MAGENTA: '#FF00FF',
  GRAY: '#808080',
  LIGHT_GRAY: '#D3D3D3',
} as const;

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
  propEntry('retryCount', numberProp('失败重试次数，0表示不重试，默认0', { default: 0 })),
  propEntry('retryInterval', numberProp('首次重试间隔(毫秒)，默认1000', { default: 1000 })),
  propEntry(
    'retryBackoff',
    numberProp('指数退避系数，重试间隔=retryInterval×系数^次数，默认2', { default: 2 }),
  ),
];
