# 本体诊断合同

所属领域：ontology。状态：当前统一报告与规则合同。更新日期：2026-10-21。
运行 Schema 与后端 OntologyValidationService 是规则真源；前端图投影不维护业务诊断。

## 定位和级别

本体可选，用于 ShenBi 的结构化需求分析、需求确认和实现跟踪。缺少对象业务键、尚无实现、推断待确认、未引用的元素、生命周期终态或环不产生逐项诊断。inferred 与缺省绑定仍保留为事实，发布不会自动变成 verified 或已实现。

error 用于结构无法解释、稳定 ID 重复、已填内部引用无效或歧义、来源越权/身份无法证明，以及既有绑定字段内的凭据字面量。warning 用于业务描述矛盾、同名或别名重叠、跨对象策略关联、授权范围内来源失效/漂移及实现契约差异。warning 不需要第二次确认，也不在发布时升为 error。真实执行权限、隐藏字段过滤、工件发布及运行验收保持各自合同。

## 唯一只读报告

`POST /app/ontology/draft/validate/{applicationId}/{moduleId}`

界面传 `{fileId, content, expectedGeneration}`；content 可以是未保存的原始 JSON 字符串或对象。后台授权真实应用/模块，从 workspace 的 fileId 对应原生文档，只替换当前文件，其他同模块文件使用保存内容。无覆盖请求时检查模块保存版本，供 MCP 和脚本使用。两种输入均返回同一种报告，不接受旧数组响应。

```json
{
  "rulesVersion": "2026-10-21",
  "inputHash": "后台实际输入的SHA-256",
  "generation": "7",
  "draftRevisions": { "": 3, "sales": 2 },
  "definition": {},
  "sources": [
    { "fileId": "文件ID", "name": "业务模型", "group": "", "definition": {} }
  ],
  "diagnostics": [
    {
      "severity": "error",
      "code": "ONT-REF-202",
      "path": "actions.submit.target",
      "fileId": "文件ID",
      "localPath": "actions[0].target",
      "message": "已声明的对象引用不存在",
      "source": { "kind": "validator", "name": "ReferenceValidator" }
    }
  ]
}
```

检查不保存、不同步覆盖正文、不创建评审或发布。输入指纹包含实际正文、来源与修订；检查前后核对 generation、workspace revision 和完整分组修订。发生变化则拒收报告，不给旧正文盖上新修订。

原始 JSON 不可解析时返回结构错误，不能回退保存版本显示通过。结构校验隔离坏集合/元素/字段，后续遍历只读取安全部分，仍检查独立的正常部分，不在原文中自动修复。

## 文件归属与界面状态

path 是合并模型路径，localPath 是来源文件内路径。重复 ID 不按 ID 覆盖映射；诊断可使用 `related: [{kind:"ontology-file", id:"文件ID", localPath:"objects[0]"}]` 保留多个来源。其他 related 与 suggestions 仍为可选说明数据，不表示自动修复已执行。

问题页、技术检查、文件标记共用一份会话报告。两页均可按当前文件/整个模块筛选，显示相同范围、数量、级别、code 和来源。固定说明输入为“当前文件编辑内容 + 其他本体文件已保存内容”；多个分组同时编辑时，先保存其他分组再检查。

界面保留未检查、检查中、已完成、已过期、检查失败状态。编辑、连接/身份变化或已知远端修订变化使结果过期；旧响应不能覆盖新输入。网络失败保留上次结果并说明失败，不能用空列表冒充无问题。技术检查强制刷新同入口，不运行另一套校验。

## 当前规则

| code                     | 级别    | 含义                                             |
| ------------------------ | ------- | ------------------------------------------------ |
| ONT-SCH-101              | error   | JSON、核心字段/已填绑定结构、类型、枚举错误      |
| ONT-SEM-001              | error   | 同类元素稳定 ID 重复                             |
| ONT-SEM-003/106/107      | warning | 状态描述、属性效果或动作目标待核对               |
| ONT-SEM-108              | warning | 对象名称/别名重叠                                |
| ONT-SEM-109              | warning | 动作与策略关联不同对象，待复核                   |
| ONT-REF-202              | error   | 已填内部引用不存在或不唯一，包括显式业务键       |
| ONT-REF-201              | warning | 已证明在授权范围内的来源或实现失效               |
| ONT-IMPL-401/403/405/406 | warning | 参数、读写效果、Function 或流程版本待实现/待核对 |
| ONT-BIND-110/111/120/121 | warning | 类型/hash/需求内容变化或需求锚点失效             |
| ONT-SEC-501              | error   | 既有对应字段中的凭据字面量                       |
| ONT-SEC-502              | error   | 明确越权，拒绝读取详情                           |
| ONT-SEC-503              | error   | 来源身份或授权范围无法证明，拒绝读取详情         |

只有在当前授权范围内已证明身份的失效来源才降为 warning。未知、无权和已删除不是同一情况，不扫描其他租户寻找被删资源。来源检查先于外部详情对账；错误不能通过降警告绕过。

SQL/脚本关键字黑名单、普通模型执行策略门禁、warning 确认链与前端规则副本已删除。实际表达式执行继续遵循平台执行入口合同。全平台仍可使用 info，但本体本轮不新增提示级规则；稳定 code 不复用旧含义。

## 评审与消费

编辑报告只作诊断。评审和发布仍检查保存版本，绑定真实 reviewId、内容 hash、完整修订及项目 generation。error 阻断相应操作，warning 供复核。模型设计确认不代表业务批准、授权或工件可执行。

Agent/MCP 使用同一报告并核对输入与修订；沿用既有选中元素、模型依据和上下文过滤，不增加全依赖闭包、局部批准协议、检查历史表或持久缓存。详见 [评审发布](review-and-publication.md)。
