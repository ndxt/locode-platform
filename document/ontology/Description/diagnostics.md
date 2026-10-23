# 本体诊断合同

所属领域：ontology。状态：当前统一报告与规则合同。更新日期：2026-10-23。

## 规则归属

本体用于 ShenBi 的结构化需求分析、需求确认和实现跟踪。`@shenbi/schema/ontology` 是正文规则唯一源，Schema 位于 `locode-www/packages/schema/contracts/ontology/ontology-schema-v1.json`。编辑器、ShenBi Browser/Node 工具和独立 Skill CLI 调用同一 TypeScript 实现；Java 不再维护正文校验、校验报告或漂移规则副本。

正文检查同步执行格式、稳定 ID、内部引用、生命周期与效果、跨对象策略提示、可选实现关联格式和凭据字面量检查。缺少业务键、未绑定实现、推断待确认、未引用元素、生命周期终态和环不逐项告警。检查不执行表达式，不授予业务运行权限。

`ONT-SEM-109` 列出动作目标对象、绑定策略及策略关联对象的名称和稳定 ID。合理的跨对象关联可以保留，应明确实际权限检查依据的对象；不改写已有动作或共享策略。

`ONT-IMPL-407` 为“实现关联待核实”，不是“动作未实现”。Schema 的 `x-diagnostic-severity` / `x-diagnostic-code` 注解决定可选技术属性上的非阻断分组诊断，详情保留各条结构原因。未知 kind、gatewayFileId、nodeId、parameterMapping 等原信息保持不变，不猜测转换或删除。纯需求设计省略 implementation 不告警。关系基数未知时可省略。

## 正文报告与按需工件核对

`validateOntologySources(sources, {locale})` 接受原始文件正文，先检查每个源，再合并同模块分组并归属诊断，仅返回 `rulesVersion`、`definition`、`sources` 和 `diagnostics`。调用层提供当前文件编辑正文覆盖及其余 VFS 保存内容。非法 JSON 保留原文并报告错误，不能用保存版本替代后显示通过。坏容器不阻止其他独立正常部分被检查，原文不自动修复。

以下为编辑器会话包装示例：输入指纹与项目 generation 来自宿主，正文检查的 `draftRevisions` 当前为空，不为取得原生修订发起后台请求。ShenBi 包装可附带正文 `version.number` 的观测值，仍不代表提交时的完整原生修订；评审提交单独读取完整修订，并与本轮 `expectedDefinition` 一起交给后端执行一致性比较。

```json
{
  "rulesVersion": "2026-10-23.2",
  "inputHash": "实际输入指纹，不是授权凭据",
  "generation": "7",
  "draftRevisions": {},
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
      "localPath": "$.actions[0].target",
      "message": "已声明的对象引用不存在"
    }
  ]
}
```

普通编辑和“技术检查”仅执行正文规则，不请求后台本体校验，不读取 API、流程等外部正文。“核对工件关联”主动调用同源 `validateOntologyArtifacts`，从已有 workspace 清单和文件读取器核对可观察的保存设计、API 参数/节点及需求锚点/hash。API、流程或页面的指定版本、缺少的参数契约、缺失或未知格式的需求 hash 基线、数据库元数据及运行行为缺少可比对事实时保持待核实；草稿不能冒充发布或执行证据。

workspace 清单、IndexedDB 正文缓存、懒加载去重、按 contentRevision 失效、跨标签和远端变更通知都复用宿主机制。不增加本体清单、持久缓存或轮询，不为每次编辑另外请求 snapshot/revisions/逐件原生文档。未打开的文件可能只有元数据，所需正文由现有 reader 按需加载。缓存反映已观察到的同步状态，不保证任意后台修改均已即时到达；版本变化、冲突和读取失败不能冒充成功。

当前清单未命中、身份不唯一、隐藏、未同步或读取失败表示“未能核实”，不等于已删除或已授权。未知关联元数据不自动解引用；核对结果也不自动删除关联。正式来源读取仍由原有文件/API 权限控制，不能跨租户查找资源。

## 文件归属与界面状态

path 为合并模型路径，localPath 为来源文件路径。重复 ID 保留多个来源，不按 ID 覆盖；`related` 可标识其他 ontology-file 及其 localPath。

“校验与发布”与文件徽标共用一份会话报告，仅该标签展示诊断列表，提供当前文件/整个模块筛选；重复的控制台“问题”标签已删除。固定输入说明为当前文件编辑内容加其他本体文件保存内容。多个分组同时编辑时，先保存其他分组再核对完整输入。

正文检查和工件核对分别显示未检查、处理中、完成、过期及失败。编辑、身份或来源修订变化使结果过期；迟到结果不能覆盖新输入。旧列表保留不代表新输入通过。工件变更使工件结果过期，不应为此自动加载所有工件重新检查。

定位将具体 localPath 送到右侧属性栏，对应区域标红，展示原文、自动展开和滚动。复杂属性支持局部 JSON 编辑、应用/取消、撤销和原生保存；无效局部文本不污染正文。跨文件定位先核对工作副本与报告来源，不按陈旧索引定位已重排元素。

## 诊断与可信边界

| code                     | 级别    | 含义                                     |
| ------------------------ | ------- | ---------------------------------------- |
| ONT-SCH-101              | error   | JSON 或核心正文结构错误                  |
| ONT-SEM-001              | error   | 同类元素稳定 ID 重复                     |
| ONT-SEM-003/106/107/108  | warning | 状态、效果、目标或名称语义待核对         |
| ONT-SEM-109              | warning | 明确双方对象，合理跨对象关联可保留       |
| ONT-REF-202              | error   | 已填内部引用不存在或不唯一               |
| ONT-REF-201              | warning | 外部关联未能核实，不将未知当删除         |
| ONT-IMPL-401/403/405/406 | warning | 参数、读写效果、函数说明或流程版本待核对 |
| ONT-IMPL-407             | warning | 实现关联待核实，原值保留；未绑定不告警   |
| ONT-IMPL-408             | warning | 当前保存 API 设计中未找到指定节点        |
| ONT-BIND-120/121         | warning | 需求内容变化或章节无法唯一定位           |
| ONT-SEC-501              | error   | 既有分析字段中的凭据字面量               |

前端的新鲜正文报告有 error 时阻止设计提交，warning 不要求第二次确认。后端独立保留原生存储身份、应用/模块权限、项目 generation、完整修订、提交的 checked definition 和评审 hash 一致性。后端不信任客户端报告来授予运行权限，也不重新执行 Java 正文规则。设计确认、发布、工件可执行和业务验收各自有独立证据。
