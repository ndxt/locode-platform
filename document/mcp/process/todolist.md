# MCP 服务提升方案

> **状态（2026-09-16）**：本任务已完成——2026-06-29 产出 10/11/12 三份方案文档（见 `../Description/` 与本目录）。
> 文中路径 `document/ai-prompt/*` 已于 2026-09-14 迁移（prompt → `document/shenbi/Description/prompt/`）；
> 补充材料所引 `FlowEngineImpl.java` 已删除（工作流引擎能力归位，见
> `document/workflow/Description/workflow-engine-overview.md` §3.1）。

## 目标
更好的生成 API编排服务、数据库表结构、工作流流程图； 有很多细节比如：json格式转换、表达式生成、流程引擎中的任务分配（权限表达式和权限引擎）等等；它们相关的规范在 document\ai-prompt\prompt 目录和 locode-www\packages\schema\contracts\gateway\fixtures\nodeCallParams 中

## 途径与方法
现在mcp是根据现有的接口和现有的文档构建的。 现在想仔细分析后台的代码，是否可以通过改进或者新增后台接口，提供更多的服务，和 完善现有的文档和规范文件 来让AI agent更好的生成相关内容。

或者从专业的角度提出其他的改进方案

## 结果
生成改进建议 和 执行计划，也写入到 document\mcp 目录中。

## 补充材料

流程定义相关代码：locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowDefineImpl.java
流程执行引擎 ： locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowEngineImpl.java
表结构生成代码：locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/TableStructManagerImpl.java
DDE的执行引擎： locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java
DDE的组件列表在目录 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt 中

## 第一步更新文档

现在AI相关的提示文档：
document/ai-prompt/prompt
document/ai-prompt/template
locode-www/skills/locode-api/references/recipes
locode-www/skills/locode-api/references/nodes
locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams
