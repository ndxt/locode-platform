# ShenBi Skills 入口整理：第一批交付

本轮落实能力/效率计划 P0-6 的第一批：整理 `locode`、`locode-api`、`locode-page`，保留现有十个技能身份、资源路径和验收边界。比较基线为 `424cc4f1a1beadcc998f35df421401b2a2dbec67`。没有修改样本业务，也没有运行生产 API、真实模型或恢复旧监控。

## 改动与规则归属

| 内容 | 落点与加载条件 |
| --- | --- |
| 范围、独立小改、可选本体、真实身份、目录、后台回读 | `locode/SKILL.md` 保留必要规则；长任务读原 durable workflow，实际写入/恢复读原 progressive workflow |
| 页面组件、节点、事件、字段细节 | 从总入口路由到对应专业技能；不再复述全部页面规则 |
| API 批量契约审计 | 新 `locode-api/references/batch-contract-audit.md`；仅现有 API 批审计/修复时读取 |
| Swagger | 新 `locode-api/references/swagger-workflow.md`；仅文档生成/刷新时读取，保留不能用业务写入猜响应的约束 |
| SQL、下载、表达式 | 回到已有 SQL/下载/表达式 recipe；使用哪类节点就读其真实合同和 Ports |
| 页面参数审计、预填 | 原 `recipes/context-schema.md` 承接；保留真实初始化链、不得初始化写业务、后台回读和运行验收 |
| Writer、modelBasis | 原 `page-patterns.md` 承接细节；显式 writer 失败不能父级代写及重试边界仍在入口 |
| Picker、上传下载、日历、主从子表 | 按业务语义和任务分支读取已有 reference，不要求普通页面预读全部控件 |
| 索引 | 已知准确契约路径可直接读取；未知路径先索引，禁止猜名。必要组件/节点合同没有省略 |

共通规则没有合并为一个所有任务都必须读取的大附件。名称、description/frontmatter、UI 元数据没有改变；原 628 个打包路径没有缺失，现为 631 个。新增的是两份 API 专题说明和一份缺失的节点合同；631 包含本地脚本等资源，不能称为 631 个 Web 文件 URI。

## 静态上下文测量

口径：统一 LF，Skill 入口去 frontmatter，文本 trim，同一场景每个资源计一次。UTF-8 字节和 Unicode code point 分列；没有 tokenizer，也没有模型 usage。下表不是全模型请求、账单或自动路由的实测结果。

| 入口正文 | 原字节 | 新字节 | 减少 |
| --- | ---: | ---: | ---: |
| locode | 13,341 | 7,442 | 44.22% |
| locode-api | 22,883 | 10,365 | 54.70% |
| locode-page | 15,752 | 10,321 | 34.48% |
| 三入口合计 | 51,976 | 28,128 | 45.88% |

为避免只测入口，固定任务前提并保守保留两边共同的必要参考文件。迁到新文件的规则在新集合中加回；SQL/context-schema 等变大的原参考也计入。没有把旧版强制索引全部计入原集合再全部扣除，因此这组数据不追求最大缩减比例。

| 选定资源场景 | 原字节 | 新字节 | 减少 |
| --- | ---: | ---: | ---: |
| 普通 metadata 精确过滤列表 | 92,193 | 73,862 | 19.88% |
| 已确认 SQL 路径的 GET 单条查询 | 88,127 | 70,945 | 19.50% |
| 只刷新 Swagger，不改执行图 | 45,786 | 29,480 | 35.61% |
| 现有 API 批量契约描述审计 | 69,207 | 54,498 | 21.25% |
| 已有合规后台详情页 Button 改字 | 84,505 | 73,294 | 13.27% |
| 页面输入类型/预填链审查，既有动作不变 | 102,538 | 93,645 | 8.67% |

页面集合包含根技能、theme 与其详情场景、页面检查及 Web/持久化所需共同参考。非平凡动作改写还须加载 flow 及动作合同；布局改变还须 theme 的样式资料。DB/业务/本体上下文按各场景前提已提供，动态工具返回未计入。完整前提、逐资源清单及摘要见 [场景定义](2026-09-28-skill-context-scenarios.json) 和 [测量结果](2026-09-28-skill-context-measurement.json)。

在仓库根目录复现：

```powershell
node locode-www/packages/locode-skills/scripts/measure-context.mjs 424cc4f1a document/shenbi/process/2026-09-28-skill-context-scenarios.json
```

脚本只读取 Git 基线、当前真实 bundle 和显式场景清单。它不能自动证明加载集合完整或生成质量；规则审查与模型请求观测仍各自必要。

## 验证与限制

- `pnpm --filter @locode2/skills test`：15/15 通过，包含新入口引用真实入包/读取、旧 URI 代表、摘要/安装/打包以及原渐进交付规则。
- Web API `node --import tsx --test test/web-skill-registry.test.ts`：7/7 通过。新增测试通过真实 app resource 路由列出、读取并比较 canonical 正文，覆盖两份迁移文档、参数审计、Picker、交付流程和新增节点合同。
- `pnpm skills:check`：10 技能、bundle 2.0.1 通过。
- `pnpm skills:check-contracts`：page=113、gateway=99、flow=30，通过；这是合同数量检查，不是每个语义字段一致的证明。
- 内容校验、度量脚本语法检查和 `git diff --check` 通过。全量旧路径比较：628/628 保留；三个入口 frontmatter 与基线一致。
- 独立审查覆盖旧规则的新落点，以及“小页面改字”“单 GET 详情 API”“显式 writer 超时且重试耗尽”本地场景。审查者已经看过实现，不能称为 fresh 评测。尝试创建无历史的新评测代理时工具返回 `agent thread limit reached`；真正无实现背景的前向评测仍待补。
- skill-creator 的 `quick_validate.py` 在系统及内置 Python 都因缺少 `yaml` 无法运行，未安装全局依赖。包校验、frontmatter 原样比对及资源测试已执行，不能把它们记成该 Python 校验器通过。
- 本轮未重跑全套 vendor/Gateway/backend。上一批 14 项既有 Web UI 失败不因此关闭。未验证真实模型 token、运行中会话已加载版本或业务生成质量，未发布 npm 包、重启服务或批量更新用户已安装的技能副本。

## 同时发现并处理的合同漂移

契约检查首次失败为 Gateway 99/98：基线已有 canonical `basic-data-migration` 节点，却缺少对应技能资料。本轮用正式 `generate-api-node-refs.mjs` 的生成逻辑在临时目录输出，仅合入缺失节点全文和生成索引条目/数量；文件与生成结果逐字节相等。没有手写第二份节点定义。Word 下载例中的 `script` 输出端口由错误的 `result` 校正为当前合同的 `output`。

保留以下未解决项，不能通过弱化验收或改真实 ID 绕过：

1. 部分旧 checklist/本地 validator 仍固定文档 ID 为 12/8 位，与当前分域身份合同不同。入口明确保留真实 ID、报告校验合同漂移；后续应从后台合同修正并增加有效/无效身份回归。
2. 节点生成器会清空整个输出目录，而已有索引含人工补充与重复区块。需将补充规则归回生成源/独立 guide，再验证全量可重建；本轮未删除这些历史说明。
3. SQL 旧例中的顶层 params 描述与 canonical extProps 仍需系统审计；不能以“可读到”代替正确性验收。
4. theme、flow 等间接加载链仍较大，小任务仍会承担部分通用验证成本；需用实际来源观测决定下一批调整。

## 下一步

继续计划的上下文来源观测切片：扩展现有出站投影的来源归因，区分 Skill 入口、reference、工具 schema/返回和普通历史，标记版本/摘要及重复加载；真实 usage、缓存与估计分开。随后把共享去重合同接入 Pi/MCP，并扩展其它技能入口。页面/API/流程/DB/本体的能力评测与大任务恢复计划继续保留，未因本轮上下文整理而宣称完成。
