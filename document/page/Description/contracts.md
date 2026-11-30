# 页面、动作与上下文合同

所属领域：page。状态：当前合同。页面导航入参核验于 2026-11-20。
代码真源：[page.ts](../../../locode-www/packages/schema/types/page.ts)、[node.ts](../../../locode-www/packages/schema/types/node.ts)、[action.ts](../../../locode-www/packages/schema/types/action.ts)、[context.ts](../../../locode-www/packages/schema/types/context.ts)、[contract.ts](../../../locode-www/packages/schema/types/contract.ts)。

## 页面与组件

PageSchema.body必须为SchemaNode或数组；dialogs为独立弹层节点。surface为page/mobile；id/name/moduleId/description/aliases为页面身份与说明，viewport管理布局。组件名、props/events/slots/children形状由所选surface的契约定义，避免凭旧示例臆造属性。

页面保存与发布的租户统一取所属应用的 `ApplicationInfo.topUnit`，草稿的 `topUnit` 是冗余归属信息。发布时该字段缺失或与应用不一致，只校正该字段；不要求重新保存页面正文，不覆盖本地正文或清空待同步请求。草稿已同步与正式页面已发布是两个独立状态。

ComponentContract当前props为ContractPropEntry数组`{key,prop}`，支持通过defineContractProps将输入Record转换；不是旧草案仅Record的正式输出。每组件在分域目录单文件，PC为contracts/page，移动为contracts/mobile，Gateway为contracts/gateway/nodes。displayNameKey/icon/usageScenario/setterGroups/color/ports等元信息供编辑器消费，不替代运行组件实现。

ContractProp支持type/oneOf/shape/items/default/enum/required/setter/dependsOn/resetOnHidden等；字段可见性和隐藏值规则唯一正文见 [Setter条件](../../frontend/Description/setter-conditions.md)。JSON描述、组件合同和真正resolver必须相互对齐，只有契约没有resolver不能宣称可运行。

移动 `Dropdown.Item` 的 `props.key` 与父 `Dropdown.activeKey` 或 `defaultActiveKey` 对应；`id` 是页面节点标识。筛选控件放在 Item 的 `children` 中，由原生下拉弹层显示；例如嵌套 `Input` 的 `onChange` 仍按页面事件处理。见 [Dropdown 与 Item 的组件合同](../../../locode-www/packages/schema/contracts/mobile/experimental/basic.ts)。

## 上下文值类型

页面表达式和 `JSFunction` 属性回调保留成功求得的 JavaScript 值，包括 `null`、`false`、`0` 和空字符串。未返回值、编译失败或执行异常得到 `undefined`。例如可空字段的 `Form.Item.normalize` 可以返回 `null` 表示主动清空，提交部分更新时可通过变更字段区分清空和未编辑。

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

### 可带参打开的页面

在顶层 `paramsSchema` 中按参数名声明页面实际消费的输入，在 `description` 里说明用途、类型所表达的含义和取值格式。只有打开页面就必须提供的输入才标记 `required: true`。可选筛选项可以只有声明，`params` 仅保存应用确实采用的默认值。IDE 的页面参数面板可以编辑和删除没有默认值的声明。

同一组固定选项可以供页面控件和业务助手共用。例如，以下 PageSchema 片段让调用方指定视图模式，页面的 Select 可将 `props.options` 绑定到 `{{ state.viewModes }}`。

```json
{
  "paramsSchema": {
    "mode": { "kind": "string", "description": "打开时采用的视图模式", "enumFromState": "viewModes" }
  },
  "state": {
    "viewModes": {
      "type": "array",
      "default": [
        { "value": "summary", "label": "汇总视图", "aliases": ["汇总"] },
        { "value": "detail", "label": "明细视图" }
      ]
    }
  }
}
```

- `enumFromState` 适用于顶层 `string` 或 `number` 入参，填写本页状态的键名。发布页面元数据只读取该键的静态 `default` 数组。每项包含稳定的 `value`、显示用的 `label` 和可选的 `aliases`。页面作者也可以直接声明 `enum`，同一字段只选一种来源。
- 数组包含 1 至 100 项。`value` 与入参类型一致且在列表中唯一，字符串非空并至多 256 个字符，数值须能由 JavaScript 数字准确传递。`label` 和各别名均为非空文本，长度上限为 100，每项至多 8 个别名。正式详情将通过校验的选项投影为 `enum` 和同序 `enumOptions`。无效引用、类型冲突或超限会阻止助手带参打开。按用户权限或实时数据变化的对象通过有权的只读接口选择。[正式页面的静态选项投影](../../../locode-platform-core/src/main/java/net/locode/platform/page/service/impl/PageParameterOptions.java)
- 页面自行读取 `params` 并初始化控件、状态或方法参数。列表或报表需要入页即查询时，先完成控件所需的类型转换，再用同一组筛选值执行首次只读查询。验收同时检查控件回显、首次请求实参和普通菜单入口的默认表现。[页面生成规范](../../../locode-www/skills/locode-page/references/page-schema.md) · [业务助手导航合同](../../business-assistant/Description/contracts.md#页面导航与返回)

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

## 供业务助手执行的页面查询

正式桌面 JSON 页面可以用根级 `assistantActions` 声明查询。每项配置 `label`、`effect: "query"`、根页面中唯一的 Form 节点 `formRef`、本页具名 `method` 和 `inputs`。输入逐项引用 `paramsSchema` 的标量字段，顺序与方法的 `params` 一致。查询过程中未提及的字段沿用当前表单值。应用作者须保证只运行该方法时也能显示筛选和查询结果，特别是新建受控页签会跳过普通入口的首次查询。首期报表只接受 `Button.onClick` 和 `Form.onFinish` 两种手工事件，可用于保留查询、清空等按钮。组件自动聚焦、弹窗显隐回调以及嵌套页面都有自己的触发时机，需要这类交互的页面可继续通过普通导航打开。

方法体只支持静态、同应用、同步的正式只读 GET。每个来源出现一次。参数使用形如 `{"q":"{{ params.keyword }}"}` 的明确映射；成功回调可用 `setState` 将 `{{ response }}` 或 `{{ response.items }}` 一类路径写入已声明的页面状态。依赖自动数据源、活动 watcher、URL 双向同步、自由脚本或嵌套方法的查询应由应用提供独立且可核验的适配。页面发布时检查正式来源，运行时重新核验个人权限和定义版本。[页面声明编译](../../../locode-www/packages/schema/types/assistant-page.ts) · [Java 发布验证](../../../locode-platform-core/src/main/java/net/locode/platform/page/service/impl/PageAssistantActions.java)

可选 `result` 形如 `{"apiId":"查询接口标识","path":["total"],"label":"已声明指标","unit":"计量单位"}`。路径相对于解包后的正式业务响应，必须与该来源已发布的输出字段和口径相符。数组、分页中的子集、展示脚本产生的合计均不自动形成可答指标。缺少结果声明时可只提供查询状态。[业务助手工作区查询](../../business-assistant/Description/contracts.md#工作区页面查询)
