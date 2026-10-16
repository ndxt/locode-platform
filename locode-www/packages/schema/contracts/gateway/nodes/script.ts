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
    description:
      "js/python 脚本，必须定义 runOpt(bizModel)。JS 使用真实 Graal，引擎直接传入 BizModel 与当前 Java 宿主对象，不是 HTTP JSON。`__session_user` 为 UserInfo：用 `bizModel.getDataSet('__session_user').getUserCode()/getUserName()` 读取必要字段，禁止返回或序列化整个用户对象。分页 PageQueryResult 用 getObjList()/getPageDesc()；create-flow 的 FlowInstance 用 getFlowInstId()/getInstState()；JSONObject/Map 字段可用 get('字段')，JSONArray/List 可用 Array.isArray、length、索引和 map。跨脚本的对象数组返回值会脱离脚本上下文成为 Java ArrayList<Map>；直接 JSON.stringify 可能产生 [{},{}]，须按已知业务字段显式投影为普通 JS 对象，再 JSON.stringify 投影结果；Long 主键从原值转精确字符串，不做 Number 转换。不得整体 JSON.parse(String(javaObject))、导出未知字段或将 typed 模板/公式的反射点路径当作 JS 属性语法；HTTP JSON 的字段访问保持原合同",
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
  description:
    '仅开发者明确要求使用或修改脚本时选用；默认使用原生算子，能力不足先说明缺口。使用 Graal JavaScript 或 Python 执行 runOpt(bizModel)，读取真实 Java 数据集并返回当前节点结果',
  version: COMPONENT_CONTRACT_V1_VERSION,
  props: scriptProps,
  ports: {
    inputs: [{ id: 'input', label: '输入', dataType: 'any' }],
    outputs: [{ id: 'output', label: '输出', dataType: 'any' }],
  },
};
