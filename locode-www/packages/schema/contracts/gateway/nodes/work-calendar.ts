import { COMPONENT_CONTRACT_V1_VERSION } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';

export const workCalendarContract: GatewayNodeContract = {
  componentType: 'Gateway.WorkCalendar',
  nodeType: 'work-calendar',
  displayNameKey: '工作日历',
  category: 'gateway-system',
  icon: 'Calendar',
  color: '#3b82f6',
  description: '工作日历操作',
  version: COMPONENT_CONTRACT_V1_VERSION,
  ports: {
    inputs: [{ id: 'params', label: '参数', dataType: 'object' }],
    outputs: [{ id: 'calendar', label: '日历', dataType: 'object' }],
  },
};
