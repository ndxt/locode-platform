# 乐扣平台文档中心

所有非代码类文档（设计、计划、过程记录、SQL 变更、宣传与帮助文档）统一归档在本目录。
代码目录中的 README、以及 AI agent 自用文件（AGENTS.md、MEMORY.md、CLAUDE.md 等）不在此管理。

## 本轮清理规划

- [统一目录结构与维护规则](./platform/Description/documentation-structure.md)
- [详细清理计划与运行依赖盘点](./platform/process/doc-reorganization/cleanup-plan.md)

以下为清理前现有目录索引。目录调整和过程文件清理按计划分批执行；运行、构建和测试所需资产归对应代码目录。

## 一级目录

| 目录 | 内容 |
| --- | --- |
| `platform/` | 平台总体：架构、规范、契约、框架改进过程；`sql/` 为平台表结构变更记录 |
| `system/` | 系统框架：认证授权、用户体系 |
| `frontpage/` | 交互界面：`locode-www` 前端monorepo 跨包文档 |
| `model-design/` | 本体论（ontology）设计与验收 |
| `sop/` | 标准工作流程（SOP）体系 |
| `shenbi/` | 智能体：AI 生成、提示词模板、Mastra 评估 |
| `metadata/` | 数据库元数据 |
| `dde/` | 接口（DDE 数据交换引擎）、网关、数据中台；`BestPractice/` 为流程模板库 |
| `workflow/` | 工作流引擎 |
| `mcp/` | MCP 服务能力 |
| `im/` | IM 与机器人 |
| `delopAndVersion/` | 应用版本、归档、导入恢复与发布；将按计划并入 application |
| `migration/` | 租户基础数据迁移能力说明与当前交付/测试工件 |
| `propaganda/` | 宣传文档与 PPT |
| `help-doc/` | 平台帮助文档（按章节组织） |

## 清理前的目录内部约定

以下记录现有布局；清理后的维护规则见[统一目录设计](./platform/Description/documentation-structure.md)。

- `Description/`：描述性文档，供其他模块开发时阅读
- `process/`：开发过程文档，每个重要特性一个子目录
- `sql/`：仅 `platform/`，记录数据库表结构变更
- 各模块特有的明确分类（如 `model-design/fixtures`、`dde/BestPractice`）保持在模块根下

## 被代码引用的路径（移动前需同步修改代码）

- `platform/sql/*.sql`：后端集成测试以相对路径引用
- `model-design/fixtures/`：`locode-platform-core` 测试引用（`ontology-schema-v1.json` 已迁至 `locode-platform-core/src/main/resources/ontology/`，不再位于本目录）
- `workflow/Description/最佳实践/`：`OntologyStage5IntegrationTest` 及流程业务接入测试引用
- `dde/process/improve/dde-operator-manifest.json`、`shenbi/Description/templates/optNodeList.json`：`locode-www/scripts/check-dde-operator-manifest.mjs` 引用

项目归档运行 Schema 已迁至 `locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json`，Maven 不再从文档目录打包该资源。其它运行、启动与测试依赖的迁移任务见本轮清理计划。
