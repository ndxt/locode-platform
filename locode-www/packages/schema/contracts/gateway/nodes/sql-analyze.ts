import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { booleanProp, mapTableProp, propEntry, textProp } from '../props';

export const sqlAnalyzeProps: ContractProps = [
  propEntry('sql', {
    type: 'string',
    default: '',
    required: true,
    description:
      '待分析的 SQL 文本；支持参数驱动 SQL 增强语法（{table:alias} 外置过滤占位符、[(expr)(params)|stmt] 与 [params|stmt] 内置条件块）',
    setter: {
      type: 'code',
      language: 'sql',
      placeholder: 'select a, b from t1 where 1=1 {t1:t1} [p1| and a = :p1]',
    },
  }),
  propEntry(
    'dialect',
    textProp('方言提示（mysql/postgresql/oracle 等，可选，当前主要用于标注）', {
      default: 'mysql',
      setter: { type: 'text', placeholder: 'mysql / postgresql / oracle' },
    }),
  ),
  propEntry(
    'defaultSchema',
    textProp('默认 schema 标注；不拼接进 SQL，不改变原文解析结果', { default: '' }),
  ),
  propEntry(
    'sampleParams',
    mapTableProp(
      '示例参数 Map；提供时额外输出按这些参数翻译后的实际 SQL（translatedSampleSql），用于预览参数驱动 SQL 的运行形态',
      '参数名',
      '参数值',
      {
        default: {},
        setter: {
          valueKinds: ['variable', 'template', 'constant'],
        },
      },
    ),
  ),
  propEntry(
    'expandOnly',
    booleanProp('仅返回增强语法全展开后的 SQL（resolvedSql），不做语句类型/表/列等结构分析', {
      default: false,
    }),
  ),
];

export const sqlAnalyzeContract: GatewayNodeContract = {
  componentType: 'Gateway.SqlAnalyze',
  nodeType: 'sql-analyze',
  displayNameKey: 'SQL 分析',
  category: 'gateway-data-hub',
  icon: 'Search',
  color: '#10b981',
  description: '对 SQL 文本做纯计算的语义/引用分析，支持参数驱动 SQL 增强语法；不执行 SQL',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: sqlAnalyzeProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '分析结果', dataType: 'object' }],
  },
};
