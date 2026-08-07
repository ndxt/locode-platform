import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { booleanProp, enumOption, enumProp, numberProp, propEntry, textProp } from '../props';

export const jobDependencyProps: ContractProps = [
  propEntry(
    'upstreamJobIds',
    textProp('上游作业 API ID，CSV 或数组，最多 50 个；这里只做运行时 sensor，不声明 DAG', {
      required: true,
      setter: { type: 'text', placeholder: '例如 job-a,job-b' },
    }),
  ),
  propEntry(
    'businessDate',
    textProp('依赖业务日期；省略时读取当前 JobRun businessDate', {
      setter: { type: 'text', placeholder: 'yyyy-MM-dd 或变量表达式' },
    }),
  ),
  propEntry(
    'mode',
    enumProp(
      '检查模式；check 只查一次，wait 有界等待',
      [enumOption('check', '只检查'), enumOption('wait', '等待就绪')],
      { default: 'check', setter: 'enum' },
    ),
  ),
  propEntry('requireAll', booleanProp('是否要求全部上游 SUCCESS；默认是', { default: true })),
  propEntry(
    'timeoutSeconds',
    numberProp('wait 最大等待秒数，必须 1~300；不能无限等待', { default: 30 }),
  ),
  propEntry(
    'pollIntervalMillis',
    numberProp('wait 轮询间隔毫秒，必须 200~10000；默认 1000', { default: 1000 }),
  ),
  propEntry(
    'failOnUpstreamError',
    booleanProp('上游 FAILED/CANCELLED 时是否返回错误；默认是', { default: true }),
  ),
];

export const jobDependencyContract: GatewayNodeContract = {
  componentType: 'Gateway.JobDependency',
  nodeType: 'job-dependency',
  displayNameKey: '作业依赖',
  category: 'gateway-data-hub',
  icon: 'GitBranch',
  color: '#7c3aed',
  description: '检查或有界等待同租户、同业务日期的上游 JobRun；不重复声明 DAG 配置',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: jobDependencyProps,
  ports: {
    inputs: [{ id: 'params', label: '依赖参数', dataType: 'object' }],
    outputs: [{ id: 'dependency', label: '依赖状态', dataType: 'object' }],
  },
};
