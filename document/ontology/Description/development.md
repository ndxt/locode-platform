# 本体维护、绑定与生成

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-23。

代码真源：[ontology包](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/)、[ontology插件](../../../locode-www/packages/editor-plugins/ontology/)、[Schema](../../../locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json)。

## 编辑、来源与候选

workspace保存ontology/ontoCandidate。逻辑图、属性/JSON、诊断与历史共享正文，分组组织业务语义，独立候选采用ontoCandidate而非另一分组。图与ER保持一致操作；模型动作不要求先实现API，普通无模型开发与局部修改保留。属性栏的实现追踪与复杂属性支持局部 JSON 编辑、应用/取消和原生文件保存；应用只修改选定属性且可撤销，无效局部输入不写正文，未知关联字段保持原值。

正向从需求建立对象/属性/关系/动作/策略/生命周期/投影，未确认事实inferred。反向从授权表设计/物理元数据形成候选，保留sourceId与版本/hash，确认后再生成。漂移只产生stale/broken，不自动改写已发布语义。

## Agent消费与扩展

summary/full/neighborhood上下文把真实来源/批准修订送入神笔现有四类工件writer，差异保留人工修改。未绑定动作可先设计；effect/权限/发布审查不能由模型说明替代授权。最新published为消费真源，无消费者对象/动作索引已删除。

impact后端已实现双向依赖但尚无用户/Agent入口，编辑器Agent按需调用为下一步；独立研究者须显式pilot并证明收益才考虑。Schema/前端类型/校验器/MCP/locode-ontology skill同步修改。独立运行时暂缓，不恢复旧M5框架。

## 表达式边界

模型中的表达式是设计声明，target/actor/params/context 是描述变量域。普通本体检查不执行表达式，也不使用 SQL/脚本关键字黑名单模拟运行时安全；既有表达式字段内的凭据字面量仍拒绝。真实求值复用平台受限合同及权限，不由模型声明授权。旧对象查询、Action preview/execute、FunctionRegistry 求值属于暂缓方向。既有 DDE 求值语法见 [expressions](../../dde/Description/expressions.md)。

## 统一检查的维护入口

Schema、结构安全读取视图、引用与语义规则均维护在后台 ontology/validation。可选技术属性通过 Schema 的 `x-diagnostic-*` 注解定义非阻断诊断，后台与离线工具复用注解；未知实现只作保留线索，不按额外字段猜测工件身份。已核对的 `dde-api` 关联支持可选 `nodeId`，节点失效为 warning，不把局部节点套成整个 API 的调用合同。OntologyValidationReportService 负责当前文件覆盖、只读快照核对、指纹和文件归属；同模块其他文件读取保存内容。OntologySessionStore 拥有前端报告状态，诊断只在校验发布中展示并与文件徽标共用报告，不在图或表单中复制必填/引用/业务规则。输入控件和安全图投影继续保留。

修改规则时同步检查正式评审/发布、来源漂移、Agent/MCP、canonical locode-ontology Skill、双语资源与定向测试。删除规则同时删除其专属测试和提示，不添加旧响应/旧码映射器。当前合同见 [诊断](diagnostics.md)，检查不写入用户模型。
