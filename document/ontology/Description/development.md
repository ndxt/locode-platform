# 本体维护、绑定与生成

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

代码真源：[ontology包](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/)、[ontology插件](../../../locode-www/packages/editor-plugins/ontology/)、[Schema](../../../locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json)。

## 编辑、来源与候选

workspace保存ontology/ontoCandidate。逻辑图、属性/JSON、诊断与历史共享正文，分组组织业务语义，独立候选采用ontoCandidate而非另一分组。图与ER保持一致操作；模型动作不要求先实现API，普通无模型开发与局部修改保留。

正向从需求建立对象/属性/关系/动作/策略/生命周期/投影，未确认事实inferred。反向从授权表设计/物理元数据形成候选，保留sourceId与版本/hash，确认后再生成。漂移只产生stale/broken，不自动改写已发布语义。

## Agent消费与扩展

summary/full/neighborhood上下文把真实来源/批准修订送入神笔现有四类工件writer，差异保留人工修改。未绑定动作可先设计；effect/权限/发布审查不能由模型说明替代授权。最新published为消费真源，无消费者对象/动作索引已删除。

impact后端已实现双向依赖但尚无用户/Agent入口，编辑器Agent按需调用为下一步；独立研究者须显式pilot并证明收益才考虑。Schema/前端类型/校验器/MCP/locode-ontology skill同步修改。独立运行时暂缓，不恢复旧M5框架。

## 表达式边界

当前模型声明和静态检查语义表达式，复用VariableFormula受限子集。target/actor/params/context为设计变量域；未知函数/原始SQL/脚本/凭据/跨租户引用拒绝。旧M1的对象查询、Action preview/execute、FunctionRegistry求值属于暂缓方向，不是现行可调用能力。既有DDE求值语法见 [expressions](../../dde/Description/expressions.md)。
