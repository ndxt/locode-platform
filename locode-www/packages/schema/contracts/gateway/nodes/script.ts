import { COMPONENT_CONTRACT_V1_VERSION, type ContractProps } from '../../../types/contract';
import type { GatewayNodeContract } from '../shared';
import { enumOption, enumProp, propEntry } from '../props';

const gatewayScriptTypeOptions = [enumOption('python', 'Python'), enumOption('js', 'JavaScript')];

export const scriptProps: ContractProps = [
  propEntry(
    'scriptType',
    enumProp('python | js', gatewayScriptTypeOptions, {
      default: 'js',
      setter: 'enum',
    }),
  ),
  propEntry('scriptText', {
    type: 'string',
    required: true,
    description: 'js/python 脚本，必须包含 runOpt(var bizModel) 函数',
    setter: {
      type: 'code',
      languageFrom: {
        field: 'scriptType',
        map: {
          js: 'javascript',
          python: 'python',
        },
        fallback: 'javascript',
      },
    },
  }),
];

export const scriptContract: GatewayNodeContract = {
  componentType: 'Gateway.Script',
  nodeType: 'script',
  displayNameKey: 'JS 脚本',
  category: 'gateway-data-proc',
  icon: 'Code',
  color: '#a855f7',
  description: '利用 Nashorn（Java 嵌入式 JavaScript 引擎）通过 JS 脚本进行处理',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: scriptProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
