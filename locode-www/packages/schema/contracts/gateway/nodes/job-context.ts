import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, textProp } from '../props';

const jobContextActionOptions = [enumOption('get', '读取'), enumOption('set', '写入')];

export const jobContextProps: ContractProps = [
  propEntry(
    'action',
    enumProp('操作类型：get 读取 / set 写入，默认 get', jobContextActionOptions, {
      default: 'get',
      setter: 'enum',
    }),
  ),
  propEntry(
    'key',
    textProp('上下文键：businessDate | runId | watermark | progress | variables.<name>，必填', {
      required: true,
      setter: { type: 'text', placeholder: '例如 watermark 或 variables.userId' },
    }),
  ),
  propEntry(
    'value',
    textProp('写入值（表达式），仅 set 时必填', {
      setter: { type: 'text', placeholder: '如 ${lastSyncTime}；get 时忽略' },
    }),
  ),
];

export const jobContextContract: GatewayNodeContract = {
  componentType: 'Gateway.JobContext',
  nodeType: 'job-context',
  displayNameKey: '作业上下文',
  category: 'gateway-data-hub',
  icon: 'Context',
  color: '#6366f1',
  description:
    '读写作业运行上下文（businessDate/runId/watermark/progress/variables）；仅在作业运行中可用',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: jobContextProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'value', label: '读取值', dataType: 'any' }],
  },
};
