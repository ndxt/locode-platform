import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { gatewayCallParamsProps } from '../props';

export const logWriteProps: ContractProps = gatewayCallParamsProps([
  {
    key: 'logType',
    description: '日志类型：compare(差异比较) | normal(普通日志)，默认normal',
  },
  {
    key: 'logLevel',
    description:
      '日志级别：0(信息) | 1(错误) | 2(警告) | 3(调试) | 4(同机构可见) | 5(仅自己可见)，默认0',
  },
  {
    key: 'optTag',
    description: '业务标签，业务对象的关键字，不能为空',
  },
  {
    key: 'optMethod',
    description: '操作方法，默认使用当前apiId',
  },
  {
    key: 'optContent',
    description: '日志内容描述 不能为空',
  },
  {
    key: 'unitCode',
    description: '日志归宿部门',
  },
  {
    key: 'newValue',
    description: '新值（更新后的值）',
  },
  {
    key: 'oldValue',
    description: '旧值（更新前的值）',
  },
]);

export const logWriteContract: GatewayNodeContract = {
  componentType: 'Gateway.LogWrite',
  nodeType: 'log-write',
  displayNameKey: '日志写入',
  category: 'gateway-system',
  icon: 'FilePlus',
  color: '#64748b',
  description: '写入日志',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: logWriteProps,
  ports: {
    inputs: [{ id: 'log', label: '日志', dataType: 'object' }],
    outputs: [{ id: 'result', label: '结果', dataType: 'object' }],
  },
};
