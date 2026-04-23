import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const workCalendarProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'calcType',
    description:
      '计算类型：isWorkDay | calcHolidays | calcWorkDays | calcWorkingDeadline | rangeHolidays | rangeWorkDays',
    kind: 'enum',
    values: [
      'isWorkDay',
      'calcHolidays',
      'calcWorkDays',
      'calcWorkingDeadline',
      'rangeHolidays',
      'rangeWorkDays',
    ],
  },
  {
    key: 'startDate',
    description: '开始日期（必填）',
    required: true,
  },
  {
    key: 'endDate',
    description: '结束日期（calcHolidays、calcWorkDays、rangeHolidays、rangeWorkDays时必填）',
    kind: 'number',
    default: 0,
    required: true,
  },
  {
    key: 'timeLimit',
    description: "时间期限，格式如'5D'表示5天（calcWorkingDeadline时必填）",
    required: true,
  },
]);

export const workCalendarContract: GatewayNodeContract = {
  componentType: 'Gateway.WorkCalendar',
  nodeType: 'work-calendar',
  displayNameKey: '工作日历',
  category: 'gateway-system',
  icon: 'Calendar',
  color: '#3b82f6',
  description: '工作日历操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: workCalendarProps,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'calendar', label: '日历', dataType: 'object' }],
  },
};
