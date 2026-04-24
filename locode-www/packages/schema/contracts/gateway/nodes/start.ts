import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { propEntry, readOnlyMirrorProp } from '../props';

export const startProps: ContractProps = [
  propEntry('httpMethod', readOnlyMirrorProp('HTTP 方法镜像，以接口级 taskType 为准', 'GET')),
  propEntry('path', readOnlyMirrorProp('路由镜像，以接口级 routeUrl 为准', '/')),
];

export const startContract: GatewayNodeContract = {
  componentType: 'Gateway.Start',
  nodeType: 'start',
  displayNameKey: '开始',
  category: 'gateway-endpoints',
  icon: 'Play',
  color: '#10b981',
  description: 'API 入口节点，接收请求参数',
  version: COMPONENT_CONTRACT_V1_VERSION,
  maxInstances: 1,
  props: startProps,
  ports: {
    inputs: [],
    outputs: [{ id: 'request', label: '请求参数', dataType: 'object' }],
  },
};
