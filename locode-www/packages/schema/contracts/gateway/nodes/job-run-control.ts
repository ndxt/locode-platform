import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry, textProp } from '../props';

export const jobRunControlProps: ContractProps = [
  propEntry('runId', textProp('目标 JobRun ID，必填', { required: true })),
  propEntry(
    'action',
    enumProp(
      '控制动作；当前只支持取消和重跑',
      [enumOption('cancel', '取消'), enumOption('rerun', '重跑')],
      { required: true, setter: 'enum' },
    ),
  ),
];

export const jobRunControlContract: GatewayNodeContract = {
  componentType: 'Gateway.JobRunControl',
  nodeType: 'job-run-control',
  displayNameKey: '控制作业运行',
  category: 'gateway-data-hub',
  icon: 'SquareStop',
  color: '#dc2626',
  description: '取消活动 JobRun 或重跑终态 JobRun；pause/resume 当前不支持',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: jobRunControlProps,
  ports: {
    inputs: [{ id: 'params', label: '控制参数', dataType: 'object' }],
    outputs: [{ id: 'result', label: '控制结果', dataType: 'object' }],
  },
};
