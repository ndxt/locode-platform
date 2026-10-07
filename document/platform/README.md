# 平台能力文档（document/platform）

> 定位：本目录是 **locode 平台自身能力**的权威文档归宿——平台总体架构、跨工件模型、
> 权限模型、AI 契约与工具治理等平台级主题。领域专题文档（DDE、工作流、监控、IM 等）
> 仍在各自目录（`document/dde`、`document/workflow` 等），后续平台能力相关文档将逐步
> 迁移到本目录。

## 文档索引

| 文档 | 内容 | 状态 |
| --- | --- | --- |
| [architecture.md](./Description/architecture.md) | 平台总体架构（第二版，2026-09-01 从 `document/ai-prompt/model-design/` 迁入） | 基线 |
| [file-and-permission-organization.md](./Description/file-and-permission-organization.md) | workspace 文件/文档身份、模块权限、回收站、离线交换与开发约束 | 组织契约；切换状态见文末 |
| [01-跨工件清单与发布依赖.md](./Description/01-跨工件清单与发布依赖.md) | 细化项 1：页面/API/流程/表/菜单/模块之间的引用事实、发布依赖顺序与影响分析缺口 | 细化稿 |
| [02-统一权限模型与Agent授权边界.md](./Description/02-统一权限模型与Agent授权边界.md) | 细化项 2：七层权限现状盘点、Agent 工具授权矩阵与审计输出口径 | 细化稿 |
| [03-工件JSON共同元模型.md](./Description/03-工件JSON共同元模型.md) | 细化项 3：四类工件 JSON 的共同骨架与本体层候选字段清单 | 细化稿 |
| [04-AI生成-校验-暂存-发布契约.md](./Description/04-AI生成-校验-暂存-发布契约.md) | 细化项 4：以 DDE、表发布、工作流推进为样本的 AI 工件生命周期契约 | 细化稿 |
| [05-Agent工具治理统一方案.md](./Description/05-Agent工具治理统一方案.md) | 细化项 5：外部 MCP、应用内 Runtime、DDE 工具描述三条能力线的统一治理 | 细化稿 |
| [06-数据中台能力.md](./Description/06-数据中台能力.md) | 数据中台（数据治理）能力汇总：数据集成、作业调度编排、元数据与血缘、数据质量四大能力域的现状、边界、可扩展潜力与代码落点（源自 `document/dde/process/DataMiddlePlatform` 建设工作与实证） | 能力清单 |
| [CodeStandards.md](./Description/CodeStandards.md) | 项目概览与前后端代码规范（分层架构、命名、i18n、构建命令） | 规范 |
| [应用设置-访问与运行改造方案.md](./Description/应用设置-访问与运行改造方案.md) | 登录页与框架页目录、来源引用合同、匿名运行、默认业务入口与实施验收记录 | 已实施 |
| [测试环境信息.md](./Description/测试环境信息.md) | 通用测试环境：登录账号、开发库/测试库、服务构建启停、AI 服务配置、运行门户 | 环境说明 |

## 与其他目录的关系

| 目录 | 分工 |
| --- | --- |
| `document/platform` | 平台级横切能力（架构、工件、权限、AI 契约、工具治理） |
| `document/dde`、`document/workflow` 等 | 领域专题（领域内现状、方案、实施记录） |
| `document/model-design` | 本体论（业务语义层）方案，其现状基线引用本目录架构文档 |
| `document/sop` | 标准作业过程（SOP）体系，消费本目录的工件/权限/契约结论 |
| `document/mcp` | MCP/Agent 子系统专题分析 |

## 迁移纪律

1. 文档迁入本目录时用 `git mv` 保留历史，并同步更新全仓引用；
2. 历史任务记录（`task_history.md`、`提示词.md`）中的旧路径引用一并更新，保持指引有效；
3. 本目录文档只描述**已核实的事实**或明确标注为方案/计划的内容，不把目标方案当作现状。
