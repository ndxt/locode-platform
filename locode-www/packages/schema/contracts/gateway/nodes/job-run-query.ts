import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { booleanProp, numberProp, propEntry, textProp } from '../props';

export const jobRunQueryProps: ContractProps = [
  propEntry('runId', textProp('精确 JobRun ID；指定后优先精确查询')),
  propEntry('optApiId', textProp('作业 API ID 过滤')),
  propEntry('businessDate', textProp('单日业务日期过滤，按共享时区归一')),
  propEntry('jobState', textProp('状态白名单 CSV：PENDING,RUNNING,SUCCESS,FAILED,CANCELLED')),
  propEntry('triggerType', textProp('触发类型白名单 CSV：CRON,MANUAL,UPSTREAM,BACKFILL,RETRY')),
  propEntry('pageNo', numberProp('页码，从 1 开始；默认 1', { default: 1 })),
  propEntry('pageSize', numberProp('每页条数，默认 20，硬上限 200', { default: 20 })),
  propEntry(
    'includeProgress',
    booleanProp('是否显式返回 progress；默认隐藏且单条最多 8KiB', { default: false }),
  ),
];

export const jobRunQueryContract: GatewayNodeContract = {
  componentType: 'Gateway.JobRunQuery',
  nodeType: 'job-run-query',
  displayNameKey: '查询作业运行',
  category: 'gateway-data-hub',
  icon: 'Search',
  color: '#0891b2',
  description: '只读查询当前租户隔离的 JobRun，支持白名单过滤、精确查询和分页',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: jobRunQueryProps,
  ports: {
    inputs: [{ id: 'params', label: '查询参数', dataType: 'object' }],
    outputs: [{ id: 'runs', label: '运行实例列表', dataType: 'array' }],
  },
};
