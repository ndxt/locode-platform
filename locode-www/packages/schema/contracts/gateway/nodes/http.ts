import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  propEntry,
  textProp,
  numberProp,
  booleanProp,
  enumProp,
  enumOption,
  expressionStringProp,
  typedValueProp,
} from '../props';

export const httpProps: ContractProps = [
  propEntry(
    'httpServiceId',
    textProp('HTTP(S)服务资源ID,必填,在资源管理中配置', { default: '', required: true }),
  ),
  propEntry(
    'method',
    enumProp(
      'HTTP请求方法:get|post|put|delete,默认post',
      [
        enumOption('get', 'get'),
        enumOption('post', 'post'),
        enumOption('put', 'put'),
        enumOption('delete', 'delete'),
      ],
      { default: 'post', setter: 'enum' },
    ),
  ),
  propEntry(
    'url',
    textProp('相对URL路径,不是完整http://开头的URL,而是相对于httpServiceId配置的baseUrl的路径', {
      default: '',
    }),
  ),
  propEntry('timeOut', numberProp('超时时间,整数,单位毫秒,默认300000(5分钟)', { default: 300000 })),
  propEntry(
    'autoUnpack',
    booleanProp(
      'true|false,是否自动解包返回数据,当返回JSON格式为{code,message,data}结构时自动提取data部分,默认false',
      { default: false },
    ),
  ),
  propEntry(
    'returnAsFile',
    booleanProp('true|false,是否将响应作为文件返回,默认false', { default: false }),
  ),
  propEntry(
    'inheritParameter',
    booleanProp('true|false,是否继承上游请求参数,默认false', { default: false }),
  ),
  propEntry(
    'parameters',
    typedValueProp('请求参数MAP,格式', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('参数名', { default: '' }) },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('字符串模版，或者表达式（=开头），优先级高于下面的value', ''),
        },
        { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'inheritHeader',
    booleanProp('true|false,是否继承上游请求头,默认false', { default: false }),
  ),
  propEntry(
    'headers',
    typedValueProp('自定义请求头MAP,格式', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('header名', { default: '' }) },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('字符串模版，或者表达式（=开头），优先级高于下面的value', ''),
        },
        { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'inheritCookie',
    booleanProp('true|false,是否继承上游Cookie,默认false', { default: false }),
  ),
  propEntry(
    'cookies',
    typedValueProp('自定义Cookie MAP,格式', {
      valueKinds: [
        'constant',
        'template',
        'variable',
        'json-string',
        'json-string-template',
        'list-as-map',
      ],
      defaultValue: { __type__: 'list-as-map', value: [] },
      columns: [
        { key: 'key', label: 'key', prop: textProp('cookie名', { default: '' }) },
        {
          key: 'template',
          label: 'template',
          prop: expressionStringProp('字符串模版，或者表达式（=开头），优先级高于下面的value', ''),
        },
        { key: 'value', label: 'value', prop: textProp('数值常量', { default: '' }) },
      ],
    }),
  ),
  propEntry(
    'bodyType',
    enumProp(
      '请求体类型:multipart|file|json|form|soap,仅POST/PUT有效',
      [
        enumOption('multipart', 'multipart'),
        enumOption('file', 'file'),
        enumOption('json', 'json'),
        enumOption('form', 'form'),
        enumOption('soap', 'soap'),
      ],
      {
        setter: 'enum',
        dependsOn: { field: 'method', op: 'in', values: ['post', 'put'] },
        resetOnHidden: 'default',
      },
    ),
  ),
  propEntry(
    'fileFieldName',
    textProp('文件字段名,文件上传时的表单字段名,仅bodyType=file或multipart时有效', {
      default: '',
      dependsOn: { field: 'bodyType', op: 'in', values: ['file', 'multipart'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('file', {
    type: 'object',
    default: {},
    description: '文件数据,可以是文件ID字符串或FileDataSet对象,仅bodyType=file或multipart时有效',
    setter: 'json',
    dependsOn: { field: 'bodyType', op: 'in', values: ['file', 'multipart'] },
    resetOnHidden: 'default',
  }),
  propEntry('body', {
    ...typedValueProp('请求体内容,格式: ,根据bodyType格式化', {
      defaultValue: { __type__: 'template', value: '' },
    }),
    dependsOn: { field: 'method', op: 'in', values: ['post', 'put'] },
    resetOnHidden: 'default',
  }),
];

export const httpContract: GatewayNodeContract = {
  componentType: 'Gateway.Http',
  nodeType: 'http',
  displayNameKey: 'HTTP 请求',
  category: 'gateway-http',
  icon: 'Globe',
  color: '#3b82f6',
  description: '调用第三方 HTTP(S) REST 服务',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: httpProps,
  ports: {
    inputs: [{ id: 'request', label: '请求参数', dataType: 'object' }],
    outputs: [{ id: 'response', label: '响应结果', dataType: 'object' }],
  },
};
