# 页面、动作与上下文合同

所属领域：page。状态：当前合同。更新日期与代码核验：2026-11-04。
代码真源：[page.ts](../../../locode-www/packages/schema/types/page.ts)、[node.ts](../../../locode-www/packages/schema/types/node.ts)、[action.ts](../../../locode-www/packages/schema/types/action.ts)、[context.ts](../../../locode-www/packages/schema/types/context.ts)、[contract.ts](../../../locode-www/packages/schema/types/contract.ts)。

## 页面与组件

PageSchema.body必须为SchemaNode或数组；dialogs为独立弹层节点。surface为page/mobile；id/name/moduleId/description/aliases为页面身份与说明，viewport管理布局。组件名、props/events/slots/children形状由所选surface的契约定义，避免凭旧示例臆造属性。

页面保存与发布的租户统一取所属应用的 `ApplicationInfo.topUnit`，草稿的 `topUnit` 是冗余归属信息。发布时该字段缺失或与应用不一致，只校正该字段；不要求重新保存页面正文，不覆盖本地正文或清空待同步请求。草稿已同步与正式页面已发布是两个独立状态。

ComponentContract当前props为ContractPropEntry数组`{key,prop}`，支持通过defineContractProps将输入Record转换；不是旧草案仅Record的正式输出。每组件在分域目录单文件，PC为contracts/page，移动为contracts/mobile，Gateway为contracts/gateway/nodes。displayNameKey/icon/usageScenario/setterGroups/color/ports等元信息供编辑器消费，不替代运行组件实现。

ContractProp支持type/oneOf/shape/items/default/enum/required/setter/dependsOn/resetOnHidden等；字段可见性和隐藏值规则唯一正文见 [Setter条件](../../frontend/Description/setter-conditions.md)。JSON描述、组件合同和真正resolver必须相互对齐，只有契约没有resolver不能宣称可运行。

## 上下文值类型

ContextValueSchema.kind为string/number/boolean/object/array/any/void，可有properties/items/oneOf/enum/nullable/customType/typeRef。**required是boolean，source的判别字段是type**，不是旧设计片段的required:string[]和source.kind。

```json
{
  "kind": "object",
  "properties": {
    "recordId": { "kind": "string", "required": true }
  },
  "allowUnknownChildren": false,
  "source": { "type": "manual" }
}
```

| 页面位置 | 默认值与结构 |
| --- | --- |
| params | params保存默认值；paramsSchema为参数名到ContextValueSchema的映射 |
| state | StateFieldDef.type/default与schema；结构化schema可描述子字段 |
| methods | params为参数顺序，paramSchema为输入映射，returnSchema为返回值类型，body为ActionChain |

默认值推导、显式schema合并、路径解析和类型兼容工具统一在schema。ContextTypeRef引用元数据表、Gateway输入输出、组件state、页面state/param、method输入输出等，registry/resolver提供跨文件类型解析。诊断计算与UI是否显示分开。

Gateway使用同一值类型语言：默认参数在文档params并进入extProps.params；编辑参数类型在contextSchema.params及schemaProps.gatewayEditorDocument；节点输出由配置/表元数据/引用推导，不另存人为填写的节点返回字段。具体接口合同归 [dde](../../dde/README.md)。

### 工作流页面入参

办理页、查看页在 `paramsSchema` 声明实际消费的入参及类型、说明和必填性，`params` 只保存真实默认值。自动传入的流程上下文仍属于页面入参合同，但节点配置不逐项重复展示或建议同名映射；需要其他业务参数名时可映射原生字段。

待办保留完整 `optParamsJson`，动态上下文位于任务记录；页面选择、参数来源及 `NO` 的含义见 [工作流业务接入](../../workflow/Description/business-integration.md)。通用办理页脚手架及 Agent 生成页默认在 `mode=view` 时只读并阻止提交方法写入，用户明确指定的自定义行为仍由页面实现，业务权限由服务端判断。PageSchema 使用 `params`，React 页面使用注入的 `locode.params` 消费入参。

## ActionChain与事件

ActionChain是Action数组；type从action.ts和ACTION_CONTRACTS闭集选择，字段/defaultTemplate/subChains/AI摘要唯一来源为 [action-contracts](../../../locode-www/packages/schema/contracts/action-contracts.ts)。setState/callMethod/fetch/callGateway、modal/drawer、validate/condition/loop、delay/tryCatch/throw/setFormField/openUrl等以当前类型为准。

嵌套then/else/body/catch/finally/onSuccess/onError/onFinally仍是动作链，不能用一张独立workflow图替代。batch当前按数组顺序执行，不把旧计划中parallel/sequence改名建议当作已实施。callModuleMethod使用Model节点moduleNodeId定位子runtime，普通callMethod只调用当前页面方法。

生命周期包括onLoad/onMount/onShow/onUnmount；watchers可通过sourcePath/methodName/enabled或其支持的显式handler配置。MethodBindInput只是快捷绑定入口，不能丢掉现有完整ActionChain。未实现JSON↔DSL双向编辑见PAGE-02。

## 引擎跨层与业务限制

CompiledExpression/CompiledColumn/CompiledLoop/CompiledNode、StateAction、PageRuntime和ComponentResolver真源是engine/src/types/contracts.ts；mock需同步，但旧MVP并行冻结时态已结束。PageRuntime.fetcher是宿主HTTP适配器，不能序列化进PageSchema携凭证。

Container.variant=query复用220px最小网格与8px/12px间距；Model.loadingVariant控制加载占位；confirm.centered控制弹窗位置。命名Form.Item required与rules的合并以engine渲染逻辑为准。FileUpload controlled模式只接受fileId/fileName展示与业务预览/下载回调，读取授权仍由业务接口检查，组件展示模式不能绕过附件权限。
