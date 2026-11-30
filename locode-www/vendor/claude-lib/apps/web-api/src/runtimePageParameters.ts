import {
  compileAgentForm,
  validateAgentFormValues,
  pageParameterJsonSchema,
  type AgentFormObject,
} from '@shenbi/schema';
import { RuntimePolicyError } from './runtimePolicy.js';

const record = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
export type PageParameterOptions = Record<
  string,
  Array<{ value: string | number; label: string; aliases?: string[] }>
>;

/** Labels describe an already constrained field; they cannot introduce additional values. */
function readEnumOptions(field: Record<string, any>): PageParameterOptions[string] | undefined {
  const options = field.enumOptions;
  if (
    !Array.isArray(options) ||
    !Array.isArray(field.enum) ||
    !options.length ||
    options.length > 100 ||
    options.length !== field.enum.length
  )
    return undefined;
  const result: PageParameterOptions[string] = [];
  for (const [index, option] of options.entries()) {
    if (
      !record(option) ||
      option.value !== field.enum[index] ||
      !['string', 'number'].includes(typeof option.value) ||
      typeof option.label !== 'string' ||
      !option.label.trim() ||
      option.label.length > 100
    )
      return undefined;
    if (
      option.aliases !== undefined &&
      (!Array.isArray(option.aliases) ||
        option.aliases.length > 8 ||
        !option.aliases.every(
          (alias: unknown) => typeof alias === 'string' && alias.trim() && alias.length <= 100,
        ))
    )
      return undefined;
    result.push({
      value: option.value,
      label: option.label,
      ...(option.aliases?.length ? { aliases: option.aliases } : {}),
    });
  }
  return result;
}
const reserved = new Set([
  '__proto__',
  'prototype',
  'constructor',
  'token',
  'accessToken',
  'unit',
  'applicationId',
  'pageId',
  'fileId',
  'nodeInstId',
  'flowInstId',
  'userCode',
  'grantor',
  '__locodePreview',
]);

/** Project the published native contract; never infer parameters from page source code. */
export function preparePageParameters(
  metadata: { params?: unknown; paramsSchema?: unknown },
  supplied: unknown,
  complete = false,
): {
  inputSchema: Record<string, unknown>;
  parameterValues: AgentFormObject;
  params: Record<string, string>;
  parameterOptions?: PageParameterOptions;
  parameterIssue?: string;
} {
  const defaults = record(metadata.params) ? metadata.params : {};
  // PageSchema stores a field map; also accept the already persisted object wrapper.
  const declared = metadata.paramsSchema;
  const native =
    record(declared) && typeof declared.kind !== 'string'
      ? { kind: 'object', properties: declared }
      : declared;
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  const parameterOptions: PageParameterOptions = {};
  let issue = '';
  if (
    native != null &&
    (!record(native) ||
      native.kind !== 'object' ||
      native.typeRef ||
      native.oneOf ||
      native.customType)
  )
    issue = '页面入参契约不完整，请在应用页面中选择业务对象。';
  const fields = record(native) && record(native.properties) ? native.properties : {};
  if (Object.keys(defaults).some((key) => !Object.hasOwn(fields, key)))
    issue = '页面参数缺少类型声明，请先补充页面入参契约。';
  if (Object.keys(fields).length > 50) issue = '页面参数过多，请使用应用页面入口。';
  for (const [name, field] of Object.entries(fields)) {
    if (
      !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) ||
      reserved.has(name) ||
      !record(field) ||
      !['string', 'number', 'boolean', 'object', 'array'].includes(field.kind) ||
      field.typeRef ||
      field.oneOf ||
      field.customType
    ) {
      issue = '页面包含暂不支持的导航参数类型，请使用应用页面入口。';
      continue;
    }
    const converted = pageParameterJsonSchema(field);
    if (!converted) {
      issue = '页面包含未解析的参数类型，请使用应用页面入口。';
      continue;
    }
    if (Object.hasOwn(field, 'enumOptions')) {
      const options = readEnumOptions(field);
      if (!options) {
        issue = '页面的静态参数选项与已发布契约不一致，请使用应用页面入口。';
        continue;
      }
      parameterOptions[name] = options;
    }
    properties[name] = converted;
    if (field.required === true) required.push(name);
  }
  const inputSchema = { type: 'object', properties, required, additionalProperties: false };
  const compiled = compileAgentForm(inputSchema);
  if (!compiled.supported) issue = '页面入参契约无法生成补参控件，请使用应用页面入口。';
  const unavailable = (message: string) => {
    if (complete || (record(supplied) && Object.keys(supplied).length))
      throw new RuntimePolicyError(409, message);
    return { inputSchema, parameterValues: {}, params: {}, parameterIssue: message };
  };
  if (issue) return unavailable(issue);
  if (supplied !== undefined && !record(supplied))
    throw new RuntimePolicyError(409, '页面参数必须为对象。');
  const values: AgentFormObject = { ...defaults, ...(supplied ?? {}) };
  // Generated detail pages commonly initialize required string parameters to "".
  // An empty default is an unanswered field, not a malformed navigation request.
  for (const name of required) {
    if (
      !Object.hasOwn(supplied ?? {}, name) &&
      typeof values[name] === 'string' &&
      !values[name].trim()
    )
      delete values[name];
  }
  if (
    !compiled.supported ||
    validateAgentFormValues(compiled.form, values, complete ? 'submit' : 'draft').length
  )
    throw new RuntimePolicyError(409, '页面参数缺失或无效，请补齐后打开。');
  const params = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      typeof value === 'string' && !fields[key]?.nullable ? value : JSON.stringify(value),
    ]),
  );
  if (params.view === 'standalone') {
    return unavailable('页面参数不能切换到独立运行模式。');
  }
  return {
    inputSchema,
    parameterValues: values,
    ...(Object.keys(parameterOptions).length ? { parameterOptions } : {}),
    params,
  };
}
