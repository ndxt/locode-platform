import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import {
  enumOption,
  enumProp,
  fileProp,
  objectListProp,
  propEntry,
  textProp,
  variableProp,
} from '../props';

export const htmlParseProps: ContractProps = [
  propEntry(
    'htmlType',
    enumProp(
      'HTML来源类型:string(字符串)|file(文件)',
      [enumOption('string', '字符串'), enumOption('file', '文件')],
      { default: 'string', setter: 'enum' },
    ),
  ),
  propEntry('htmlString', {
    ...variableProp('HTML字符串数据集,通常为http节点respondType=string的输出'),
    required: true,
    dependsOn: { field: 'htmlType', op: 'in', values: ['string'] },
  }),
  propEntry(
    'htmlFile',
    fileProp('HTML文件', {
      dependsOn: { field: 'htmlType', op: 'in', values: ['file'] },
      resetOnHidden: 'default',
    }),
  ),
  propEntry('itemSelector', textProp('列表项选择器,匹配多个item每个抽一条;留空则整篇抽一条')),
  propEntry(
    'extractType',
    enumProp(
      '选择器语法:css|xpath,默认css',
      [enumOption('css', 'CSS'), enumOption('xpath', 'XPath')],
      { default: 'css', setter: 'enum' },
    ),
  ),
  propEntry(
    'fields',
    objectListProp(
      '字段抽取规则列表',
      [
        { key: 'key', label: '字段名', prop: textProp('输出字段名', { default: '' }) },
        { key: 'selector', label: '选择器', prop: textProp('CSS或XPath选择器', { default: '' }) },
        {
          key: 'type',
          label: '取值方式',
          prop: enumProp(
            'text|html|outerHtml|attr',
            [
              enumOption('text', 'text'),
              enumOption('html', 'html'),
              enumOption('outerHtml', 'outerHtml'),
              enumOption('attr', 'attr'),
            ],
            { default: 'text', setter: 'enum' },
          ),
        },
        {
          key: 'attr',
          label: '属性名',
          prop: textProp('type=attr时属性名,如href/src', { default: '' }),
        },
      ],
      { key: '', selector: '', type: 'text', attr: '' },
    ),
  ),
  propEntry(
    'nextPageSelector',
    textProp('下一页元素选择器(可选),配合cycle实现翻页', { default: '' }),
  ),
  propEntry('nextPageAttr', textProp('下一页链接属性名,默认href', { default: 'href' })),
];

export const htmlParseContract: GatewayNodeContract = {
  componentType: 'Gateway.HtmlParse',
  nodeType: 'htmlParse',
  displayNameKey: 'html文件解析',
  category: 'gateway-data-proc',
  icon: 'Code',
  color: '#22c55e',
  description: '按CSS/XPath选择器从HTML文本中抽取结构化数据',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: htmlParseProps,
  ports: {
    inputs: [{ id: 'html', label: 'HTML', dataType: 'string' }],
    outputs: [{ id: 'rows', label: '数据列表', dataType: 'array' }],
  },
};
