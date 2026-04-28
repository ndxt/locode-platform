import {COMPONENT_CONTRACT_V1_VERSION, type ContractProps} from '../../../types/contract';
import type {GatewayNodeContract} from '../shared';
import {datetimeProp, enumOption, enumProp, propEntry, textProp, typedValueSetter} from '../props';

export const workCalendarProps: ContractProps = [
  propEntry(
    'calcType',
    enumProp(
      '计算类型：isWorkDay | calcHolidays | calcWorkDays | calcWorkingDeadline | rangeHolidays | rangeWorkDays',
      [
        enumOption('isWorkDay', '判断是否是工作日'),
        enumOption('calcHolidays', '计算假期天数'),
        enumOption('calcWorkDays', '计算工作日天数'),
        enumOption('calcWorkingDeadline', '按工作日计算期限'),
        enumOption('rangeHolidays', '获取假期列表'),
        enumOption('rangeWorkDays', '获取工作日列表'),
      ],
      { setter: 'enum' },
    ),
  ),
  propEntry('startDate',
    datetimeProp('（开始）日期', {
      required: true,
      setter: typedValueSetter({valueKinds: ['template', 'constant',],}),
  })),
  propEntry(
    'endDate',
    textProp('结束日期（calcHolidays、calcWorkDays、rangeHolidays、rangeWorkDays时必填）', {
      setter: typedValueSetter({valueKinds: ['template', 'constant',]}),
      dependsOn: {field: 'calcType', op: 'in', values:
          ['calcHolidays','calcWorkDays','rangeHolidays', 'rangeWorkDays'] },
    }),
  ),
  propEntry(
    'timeLimit',
    textProp("时间期限，格式如'5D'表示5天（calcWorkingDeadline时必填）", {
      setter: typedValueSetter({valueKinds: [ 'constant','template',]}),
      dependsOn: {field: 'calcType', value: 'calcWorkingDeadline'},
    }),
  ),
];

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
