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

export function variableProp(description: string): ContractProp {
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

export function objectListProp(
  description: string,
  columns: Array<{ key: string; label?: string; prop: ContractProp }>,
  rowTemplate: Record<string, unknown>,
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
  };
}

export function mapTableProp(description: string): ContractProp {
  return {
    type: 'object',
    default: {},
    description,
    setter: {
      type: 'mapTable',
    },
  };
}

export function stringListProp(description: string): ContractProp {
  return {
    type: 'array',
    default: [],
    description,
    setter: {
      type: 'stringList',
    },
  };
}

export function expressionStringProp(description: string, defaultValue = ''): ContractProp {
  return {
    type: 'string',
    default: defaultValue,
    description,
    allowExpression: true,
    setter: {
      type: 'expression',
    },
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
): ContractProp {
  return {
    type: 'any',
    default: options.defaultValue ?? '',
    description,
    setter: typedValueSetter(options),
  };
}

const gatewayNodeLogLevelOptions = [
  enumOption('error', 'Error'),
  enumOption('info', 'Info'),
  enumOption('debug', 'Debug'),
];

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
    booleanProp('执行节点异常时，是否将异常视为错误并中断流程。', { default: false }),
  ),
  propEntry(
    'logLevel',
    enumProp('节点日志级别：error|info|debug，默认info。', gatewayNodeLogLevelOptions, {
      default: 'info',
      setter: 'enum',
    }),
  ),
];
