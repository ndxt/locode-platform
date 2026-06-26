import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  booleanProp,
  enumOption,
  enumProp,
  fileProp,
  mapTableProp,
  numberProp,
  propEntry,
  textProp,
  typedValueSetter,
  variableProp,
} from '../props';

export const httpProps: ContractProps = [
  propEntry(
    'httpServiceId',
    textProp('HTTP(S)服务资源ID,必填,在资源管理中配置', {
      required: true,
      setter: {
        type: 'commandEnum',
        commandId: 'locode.database.listBoundResourceOptions',
      },
    }),
  ),
  propEntry(
    'method',
    enumProp(
      'HTTP请求方法:get|post|put|delete,默认post',
      [
        enumOption('get', 'GET'),
        enumOption('post', 'POST'),
        enumOption('put', 'PUT'),
        enumOption('delete', 'DELETE'),
      ],
      { default: 'get', setter: 'enum' },
    ),
  ),
  propEntry(
    'url',
    textProp('相对URL路径,相对于httpServiceId配置的baseUrl的路径', {
      required: true,
      setter: typedValueSetter({ valueKinds: ['constant', 'template'] }),
    }),
  ),
  propEntry('inheritParameter', booleanProp('是否继承上游请求参数,默认false', { default: false })),
  propEntry('parameters', mapTableProp('请求参数MAP', '参数名', '参数值')),
  propEntry('inheritHeader', booleanProp('是否继承上游请求头,默认false', { default: false })),
  propEntry('headers', mapTableProp('自定义请求头MAP', 'header名', '值')),
  propEntry('inheritCookie', booleanProp('是否继承上游Cookie,默认false', { default: false })),
  propEntry('cookies', mapTableProp('自定义Cookie MAP', 'cookie名', '值')),
  propEntry(
    'bodyType',
    enumProp(
      '请求体类型:multipart|file|json|form|soap,仅POST/PUT有效',
      [
        enumOption('multipart', 'multipart'),
        enumOption('file', '文件'),
        enumOption('json', 'json'),
        enumOption('form', '表单'),
        enumOption('soap', 'soap'),
      ],
      {
        setter: 'enum',
        dependsOn: { field: 'method', op: 'in', values: ['post', 'put'] },
      },
    ),
  ),
  propEntry(
    'body',
    variableProp('请求体内容,根据bodyType格式化', {
      setter: typedValueSetter({
        valueKinds: [
          'constant',
          'template',
          'variable',
          'variable-template',
          'json-string',
          'json-string-template',
        ],
      }),
      dependsOn: { field: 'method', op: 'in', values: ['post', 'put'] },
    }),
  ),
  propEntry(
    'fileFieldName',
    textProp('文件字段名,文件上传时的表单字段名,仅bodyType=file或multipart时有效', {
      default: 'file',
      dependsOn: {
        all: [
          { field: 'method', op: 'in', values: ['post', 'put'] },
          { field: 'bodyType', op: 'in', values: ['file', 'multipart'] },
        ],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'file',
    fileProp('文件数据,仅bodyType=file或multipart时有效', {
      setter: { type: 'file', valueKinds: ['fileId', 'filePath', 'variable'] },
      dependsOn: {
        all: [
          { field: 'method', op: 'in', values: ['post', 'put'] },
          { field: 'bodyType', op: 'in', values: ['file', 'multipart'] },
        ],
      },
      resetOnHidden: 'default',
    }),
  ),
  propEntry(
    'timeOut',
    numberProp('超时时间,单位毫秒,默认300000(5分钟)', {
      default: 300000,
    }),
  ),
  propEntry(
    'respondType',
    enumProp(
      '响应处理方式:json|string|innerJson|file,默认json',
      [
        enumOption('json', 'json数据'),
        enumOption('string', '原始字符串'),
        enumOption('innerJson', 'Locode平台返回的Json'),
        enumOption('file', '文件', { dependsOn: { field: 'method', value: 'get' } }),
      ],
      { default: 'json', setter: 'enum' },
    ),
  ),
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
