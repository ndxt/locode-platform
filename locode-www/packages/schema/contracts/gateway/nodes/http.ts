import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const httpProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'httpServiceId',
    description: 'HTTP(S)服务资源ID,必填,在资源管理中配置',
    required: true,
  },
  {
    key: 'method',
    description: 'HTTP请求方法:get|post|put|delete,默认post',
    kind: 'enum',
    default: 'post',
    values: ['get', 'post', 'put', 'delete'],
  },
  {
    key: 'url',
    description: '相对URL路径,不是完整http://开头的URL,而是相对于httpServiceId配置的baseUrl的路径',
  },
  {
    key: 'timeOut',
    description: '超时时间,整数,单位毫秒,默认300000(5分钟)',
    kind: 'number',
    default: 300000,
  },
  {
    key: 'autoUnpack',
    description:
      'true|false,是否自动解包返回数据,当返回JSON格式为{code,message,data}结构时自动提取data部分,默认false',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'returnAsFile',
    description: 'true|false,是否将响应作为文件返回,默认false',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'inheritParameter',
    description: 'true|false,是否继承上游请求参数,默认false',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'parameters',
    description: '请求参数MAP,格式',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: '参数名',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
  {
    key: 'inheritHeader',
    description: 'true|false,是否继承上游请求头,默认false',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'headers',
    description: '自定义请求头MAP,格式',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'header名',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
  {
    key: 'inheritCookie',
    description: 'true|false,是否继承上游Cookie,默认false',
    kind: 'boolean',
    default: false,
  },
  {
    key: 'cookies',
    description: '自定义Cookie MAP,格式',
    kind: 'listAsMap',
    columns: [
      {
        key: 'key',
        label: 'key',
        description: 'cookie名',
      },
      {
        key: 'template',
        label: 'template',
        description: '字符串模版，或者表达式（=开头），优先级高于下面的value',
        kind: 'expression',
      },
      {
        key: 'value',
        label: 'value',
        description: '数值常量',
      },
    ],
  },
  {
    key: 'bodyType',
    description: '请求体类型:multipart|file|json|form|soap,仅POST/PUT有效',
    kind: 'enum',
    values: ['multipart', 'file', 'json', 'form', 'soap'],
  },
  {
    key: 'fileFieldName',
    description: '文件字段名,文件上传时的表单字段名,仅bodyType=file或multipart时有效',
  },
  {
    key: 'file',
    description: '文件数据,可以是文件ID字符串或FileDataSet对象,仅bodyType=file或multipart时有效',
  },
  {
    key: 'body',
    description: '请求体内容,格式: ,根据bodyType格式化',
    kind: 'typedValue',
  },
]);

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
