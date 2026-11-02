# 属性条件与隐藏值处理

所属领域：frontend。范围：共享组件/Gateway契约与Setter展示。状态：当前合同。
更新日期与代码核验：2026-10-14。代码真源：[contract.ts](../../../locode-www/packages/schema/types/contract.ts)、[求值](../../../locode-www/packages/schema/types/contract-visibility.ts)、[Setter](../../../locode-www/packages/editor-plugins/setter/src/SetterPanel.tsx)。

条件定义于ContractProp顶层dependsOn；setter只描述控件形态，新增契约不写旧setter.dependsOn。顶层属性、objectList/keyValueList行内字段共用相同求值。隐藏不等于删除或授权，保存/执行层仍核验有效配置。

| 形态                                           | 语义                                                    |
| ---------------------------------------------- | ------------------------------------------------------- |
| `'enabled'`                                    | 对字段做truthy判断                                      |
| `{field, op, value?, values?, scope?}`         | field支持点路径；scope为props/row/document，行内默认row |
| `{all: [...]}` / `{any: [...]}` / `{not: ...}` | 组合与取反                                              |
| 省略op                                         | 有value为eq；有values为in；否则truthy                   |
| 显式op                                         | truthy/falsy/eq/ne/in/notIn/exists/empty/notEmpty       |

条件为false不渲染控件；无dependsOn默认可见。resetOnHidden默认false，保留已有值；true或'default'回写default，无default删除；'remove'直接移除。可能影响后端执行的Gateway隐藏字段必须显式选择reset策略，避免历史隐藏值继续改变结果。

| 典型场景  | 依赖与注意事项                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------- |
| SqlQuery  | firstRowAsObject=false才显示列表分页/离线文件；isReturnPageInfo还依赖isPaging；offlineFileFormat依赖offlineFile |
| Query     | queryType=get显示级联深度，list显示分页返回；保存参数依照当前节点合同                                           |
| LoopStart | cycleType选择forEach/traverseTree/range，显示对应对象、树策略或区间字段                                         |
| Form.Item | requiredMessage依赖required，最终写入rules，由Setter做转换                                                      |
| Table     | pagination可以是false或object；结构化编辑开关必须使用相同条件语义                                               |

属性显隐与默认值在 schema/contracts/page、mobile、gateway 对应合同维护，不能在配置面板复制业务判断。必填检查统一来自 schema/validation，属性面板消费当前文件报告；动态 commandEnum 查询仅服务编辑选择，不另外生成选项诊断。新增条件同步检查 dependsOn、默认值、隐藏 reset 和行内行为。验证入口为 contract-visibility、prop-structure、schema/validation、SetterPanel 与 GatewayConfigPanel 测试；所有诊断只提醒，不阻断保存或发布。

对象、数组及 any 属性的模板编辑保留 JSON 容器类型：已有结构化 `template.value` 按 JSON 回显，输入 JSON 对象或数组后按原生结构保存，字段中的 `=expr` 留给运行时求值。普通字符串与公式保持字符串，非法 JSON 使用现有字段错误提示并保留编辑内容，不覆盖原值。Gateway End 组装列表返回值用 `{"__type__":"template","value":{"objList":"=node_query"}}`；将整个对象写成 `={...}` 或 JSON 文本字符串都不是同一种返回值。此处复用现有类型解析及错误处理，不增加引擎状态或恢复机制。
