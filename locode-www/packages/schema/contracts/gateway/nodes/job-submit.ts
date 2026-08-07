import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, textProp, typedValueSetter } from '../props';

export const jobSubmitProps: ContractProps = [
  propEntry(
    'optApiId',
    textProp('目标作业 API ID，必须是当前租户可运行的 API', { required: true }),
  ),
  propEntry(
    'businessDate',
    textProp('业务日期，可填 yyyy-MM-dd；省略时按目标作业配置和共享时区解析', {
      setter: { type: 'text', placeholder: '例如 2026-08-07 或 ${businessDate}' },
    }),
  ),
  propEntry(
    'triggerType',
    enumProp(
      '触发类型；DDE 节点只允许手动或上游触发',
      [enumOption('MANUAL', '手动'), enumOption('UPSTREAM', '上游')],
      { default: 'MANUAL', setter: 'enum' },
    ),
  ),
  propEntry('variables', {
    type: 'object',
    default: {},
    description: '初始作业变量对象；最多 50 个键、总大小 8KiB，不放凭据',
    setter: typedValueSetter({
      valueKinds: ['constant', 'template', 'variable', 'json-string', 'json-string-template'],
    }),
  }),
  propEntry(
    'requestKey',
    textProp('显式幂等请求键；与租户/API组合后参与 dedupe，最长 128 字符', {
      setter: { type: 'text', placeholder: '同一逻辑触发使用相同键' },
    }),
  ),
];

export const jobSubmitContract: GatewayNodeContract = {
  componentType: 'Gateway.JobSubmit',
  nodeType: 'job-submit',
  displayNameKey: '提交作业',
  category: 'gateway-data-hub',
  icon: 'Send',
  color: '#2563eb',
  description: '只创建平台 JobRun 的 PENDING 实例并立即返回 runId，由 agent 异步执行',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: jobSubmitProps,
  ports: {
    inputs: [{ id: 'params', label: '提交参数', dataType: 'object' }],
    outputs: [{ id: 'run', label: '作业运行实例', dataType: 'object' }],
  },
};
