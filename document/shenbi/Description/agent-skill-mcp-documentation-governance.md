# Agent、Skill 与 MCP 文档组织及更新规范

> 状态：v1 基线草案，待团队评审后转为正式规范
>
> 责任人：张凯（文档治理 DRI，负责讲解、归属仲裁和定期复核）
>
> 最后复核：2026-09-16（本次复核：Skill 清单 9→11、docs/ 目录迁移至 document/、§13 入口链接重定向；§12 条 1/2/5/6 经复核仍属实）
>
> 适用范围：Locode Agent 运行时、Locode Skills、Locode MCP 及其关联文档

本文同时使用三种标签：

- **【现状】**：已经由仓库文件或代码确认的事实。
- **【拟议】**：建议团队采用的治理规则或后续动作。
- **【待决】**：已有差异或缺口，需要团队明确结论。

## 1. 结论先行

Agent、Skill 和 MCP 应分层维护：

- **Agent 负责决定与编排**：理解任务、选择能力、管理会话与权限。
- **Skill 负责说明怎么做**：提供可复用的领域工作流、约束、参考资料和确定性脚本。
- **MCP 负责提供真实能力**：把外部工具、资源和上下文连接给 Agent，并定义安全的读写契约。

三者不是三份互相复制的说明书。治理原则是：

1. 同一事实只保留一个内容真源（Source of Truth）。
2. 包级接口和运行说明放在 owning package 的 README。
3. Skill 的流程与领域知识只在仓库根 `skills/` 下维护。
4. MCP 的工具、认证、错误和兼容契约由 MCP 代码、测试和包 README 共同负责。
5. 跨包地图、职责、更新链和规划只维护在文档目录（原 `docs/active/`，2026-09-14 起迁移为仓库 `document/<领域>/Description/`，如本文所在的 `document/shenbi/Description/`），不复制各包的详细接口。
6. 生成目录、发布镜像和用户本机安装副本都不是编辑源。

## 2. 概念与文档边界

| 对象                   | 解决的问题                         | 应维护的内容                                      | 不应承载的内容                          |
| ---------------------- | ---------------------------------- | ------------------------------------------------- | --------------------------------------- |
| Agent                  | 谁来理解、规划和编排任务           | 会话、模型、权限、能力边界、宿主协议              | 完整 Skill 参考资料、MCP 工具实现       |
| `AGENTS.md`            | Agent 在某个目录范围内必须遵守什么 | 仓库规则、命令、边界、就近作用域约束              | 大段架构史、完整 API 手册               |
| Skill                  | 某类任务应该怎样稳定完成           | 触发范围、步骤、输入输出、约束、参考路由、验证    | 凭证、连接配置、MCP 的真实服务实现      |
| MCP                    | Agent 能调用什么真实工具和上下文   | 工具 Schema、资源、认证、权限、错误、幂等、兼容性 | 重复 Skill 的长工作流、业务页面生成细节 |
| Package README         | 某个实现包怎样使用和维护           | 包职责、公开契约、运行配置、测试入口              | 跨包治理总览                            |
| `docs/active` 治理文档 | 多个包之间如何协作与同步更新       | 地图、归属规则、责任、更新流程、规划              | 易漂移的工具参数全集或 Skill 内容副本   |

一句话判断内容放哪里：

- “Agent 必须遵守什么”写到最近作用域的 `AGENTS.md`。
- “Locode 文件应该怎样生成”写到对应 Skill。
- “后端工具怎样调用、失败和授权”写到 MCP owning package。
- “这些文档怎样一起维护”写到本文。

本文所说的 **外部 Coding Agent**（Codex、OpenCode、Claude Code 等）与 Locode 产品内嵌
Agent 是两套运行环境：前者读取仓库规则、原生 Skill 或 stdio MCP；后者由
`packages/agent-*` 和编辑器 Agent 插件承载。`packages/editor-plugins/*` 是 Locode
编辑器内部插件，不是 Codex/ChatGPT Plugin；`agents/openai.yaml` 是 Skill 的展示和依赖
元数据，也不是子 Agent 定义。

## 3. 当前仓库文档地图

### 3.1 总体结构

【现状】当前结构可以归纳为：

```text
AGENTS.md
  仓库范围的 Agent 开发约定

skills/AGENTS.md
  skills 子树的局部约定

skills/<skill-name>/
  SKILL.md
  references/
  scripts/
  agents/openai.yaml

packages/agent-runtime/README.md
packages/agent-pi/README.md
packages/editor-plugins/agent/README.md
  Agent 运行时、具体引擎和编辑器宿主边界

packages/locode-skills/README.md
  Skill 校验、构建、安装与分发

vendor/claude-lib/packages/locode-mcp/src/
packages/locode-mcp/
  MCP 核心实现与公开包封装

packages/locode-mcp-activity/README.md
packages/editor-plugins/mcp-activity/README.md
  MCP 活动协议与编辑器展示/跟随策略

（docs/ 目录已于 2026-09-14 整体迁出 monorepo）
document/<领域>/Description/
  仍有效的跨包架构、流程和治理文档（按 platform/dde/workflow/frontpage/shenbi/mcp 等领域分目录）

document/<领域>/process/
  开发过程记录与历史方案（原 docs/archive 职责并入此结构）
```

### 3.2 Agent 文档

| 路径                                      | 当前职责                                |
| ----------------------------------------- | --------------------------------------- |
| `AGENTS.md`                               | 仓库结构、命令、包边界和 Agent 工作规则 |
| `packages/agent-runtime/README.md`        | 引擎中立的 Agent Runtime 契约           |
| `packages/agent-pi/README.md`             | ShenBi Mini 的能力与限制                |
| `packages/editor-plugins/agent/README.md` | 右侧 Agent 面板的引擎中立插件门面       |

【现状】不同 Agent 引擎的能力并不完全相同。例如 ShenBi Mini 明确不提供外部 MCP adapter，而是通过浏览器 RuntimeTools 使用 Locode 业务工具。因此总览文档不得把某个引擎的能力写成所有 Agent 的共同能力。

### 3.3 Skill 文档

【现状】前端 monorepo 的 `locode-www/skills/` 是十一个 Locode Skill 的唯一内容真源（2026-08-10 新增 `locode-application-map`，2026-09-11 新增 `locode-ontology`）：

| Skill                  | 主要职责                                           |
| ---------------------- | -------------------------------------------------- |
| `locode`               | Locode 工作区总入口、跨文件组织和各专用 Skill 路由 |
| `locode-page`          | PageSchema 页面 JSON                               |
| `locode-page-theme`    | 后台页面视觉质量门                                 |
| `locode-react-page`    | 明确需要 TSX 时的 React Page                       |
| `locode-mobile`        | 移动端 PageSchema                                  |
| `locode-api`           | API Gateway JSON                                   |
| `locode-flow`          | 页面 ActionChain、工作流和审批流                   |
| `locode-menu`          | 菜单定义、同步和权限入口                           |
| `locode-db`            | 数据库 ER 元数据                                   |
| `locode-application-map` | 应用能力地图（applicationmap.json，2026-08-10 加入） |
| `locode-ontology`      | 本体模型文件（.ontology.json，2026-09-11 加入）    |

`packages/locode-skills` 读取上述真源，负责校验、构建、安装和分发。其 `dist/skills/**` 和 manifest 是构建产物，不应手工维护。

### 3.4 MCP 文档

【现状】MCP 相关职责目前分为四层：

| 层次     | 路径                                                                     | 维护内容                                              |
| -------- | ------------------------------------------------------------------------ | ----------------------------------------------------- |
| 核心实现 | `vendor/claude-lib/packages/locode-mcp/src/`                             | 工具定义、处理器、服务、鉴权、stage/commit 和资源实现 |
| 公开分发 | `packages/locode-mcp/`                                                   | CLI、公开包、配置模板、doctor、版本和用户入口 README  |
| 配置生成 | `apps/preview/src/locode/codex-mcp-setup.ts`                             | Codex、OpenCode、Claude Code 的客户端配置生成         |
| 活动链路 | `packages/locode-mcp-activity/`、`packages/editor-plugins/mcp-activity/` | MCP 写活动 wire contract、历史记录和编辑器导航策略    |

`@locode2/mcp` 复用 `@locode2/skills` 的同一份 Skill bundle，并通过 MCP resources、prompts、`skill_list` 和 `skill_read` 提供后备读取。MCP 不维护第二份 Skill 内容。

## 4. 内容放置决策表

【拟议】新增或修改文档时按下表决定位置：

| 内容类型                 | 唯一真源                                  | 需要同步的位置                                | 禁止做法                              |
| ------------------------ | ----------------------------------------- | --------------------------------------------- | ------------------------------------- |
| 仓库开发规则             | 根 `AGENTS.md`                            | 必要时包 README                               | 在多个 README 复制相同强制规则        |
| Skill 子树规则           | `skills/AGENTS.md`                        | 必要时具体 `SKILL.md`                         | 把局部规则提升成全仓规则              |
| Skill 触发、主流程和路由 | `skills/<name>/SKILL.md`                  | `agents/openai.yaml` 的展示/依赖元数据        | 修改本机安装副本后当作提交源          |
| Skill 详细规范和示例     | `skills/<name>/references/`               | `SKILL.md` 中增加按需路由                     | 把所有细节塞回 `SKILL.md`             |
| Skill 确定性操作         | `skills/<name>/scripts/`                  | 验证说明和脚本测试                            | 用大段自然语言替代可验证脚本          |
| 生成型 Skill 参考        | 生成器及其上游 contract                   | 重新生成 reference、运行 drift 检查           | 只手改生成结果                        |
| Agent 运行时契约         | 对应 `packages/agent-*/README.md` 和代码  | 跨包边界变化时更新本文                        | 在 Skill 中描述引擎内部实现           |
| MCP 工具契约             | MCP tool definition、类型、handler 和测试 | `packages/locode-mcp/README.md`、受影响 Skill | 在治理文档手写易漂移的工具全集       |
| MCP 安装、认证和运维     | `packages/locode-mcp/README.md`           | 配置模板、doctor 测试                         | 在示例中写真实 Token 或个人路径       |
| 跨包关系、责任和路线图   | 本文                                      | 各领域 `document/<领域>/README.md` 索引        | 再创建平行的总览文档                  |
| 已失效方案               | `document/<领域>/process/`（历史归档）    | 从 Description 索引移除或改为历史链接         | 让过期计划继续留在 Description        |

## 5. Skill 的组织与更新

### 5.1 目录约定

【拟议】每个 Skill 保持渐进披露：

```text
skills/<name>/
  SKILL.md                 必需：name、description、主流程和引用路由
  references/              可选：详细规范、配方、示例和检查表
  scripts/                 可选：生成、迁移、校验等确定性操作
  assets/                  可选：模板或静态资源
  agents/openai.yaml       可选：展示信息、调用策略和工具依赖
```

`SKILL.md` 应短而可导航，至少回答：

1. 什么时候触发，什么时候不触发。
2. 需要哪些输入和上下文。
3. 主流程的最短路径是什么。
4. 输出是什么，完成条件是什么。
5. 有哪些硬约束和高风险动作。
6. 什么情况下读取哪份 reference。
7. 怎样验证。

详细组件、节点、Schema 和长示例放在 `references/`。只有需要确定性、可重复或外部工具时才增加 `scripts/`。

### 5.2 真源与三条加载链

【现状】同一份 Skill 内容有三种读取方式，但只有一个维护源：

| 场景                  | 加载位置或 URI                                                      | 更新方式                                               |
| --------------------- | ------------------------------------------------------------------- | ------------------------------------------------------ |
| 仓库维护              | `skills/<name>/`                                                    | 直接修改的唯一内容真源                                 |
| 外部 Codex/OpenCode   | `~/.agents/skills/<name>/SKILL.md`                                  | `@locode2/skills` 安装，或开发同步脚本                 |
| 外部 Claude Code      | `~/.claude/skills/<name>/SKILL.md`                                  | `@locode2/skills` 安装器管理                           |
| Locode 内嵌 Web Agent | `skill://<name>/...`；总约定为 `skill://_instructions/AGENTS.md`    | Web sidecar 从仓库 Skill bundle 暴露                   |
| 外部 Locode stdio MCP | `locode://skills/<name>/...`；后备工具为 `skill_list`、`skill_read` | `@locode2/mcp` 从 `@locode2/skills` 的同一 bundle 暴露 |

官方 Codex 支持从 `.agents/skills` 和 `~/.agents/skills` 发现原生 Skill。本项目为了同时支持多个 Agent 客户端，选择在仓库根 `skills/` 维护便携真源，再由 `@locode2/skills` 安装或由 MCP 暴露。

启动 `@locode2/mcp serve` 或只添加 MCP JSON/TOML 配置不会安装原生 Skill。外部 Agent 如果没有安装原生 Skill，必须通过 MCP resource 或 `skill_read` 读取后备内容。

不要新增一份内容相同的 `.agents/skills` 镜像，也不要在用户目录修好后忘记回写仓库真源。

### 5.3 Skill 更新流程

1. 在 `skills/<name>/` 修改唯一真源。
2. 如果修改的是生成型 reference，先修改上游 contract 或 generator，再重新生成。
3. 仅当触发条件、主流程或跨 reference 路由变化时修改 `SKILL.md`。
4. 修改 Schema、组件或节点契约时，同步检查依赖它们的 Skill。
5. 运行最小校验：

```bash
pnpm skills:check
node skills/locode/scripts/validate-skill-content.mjs skills
pnpm --filter @locode2/skills test
```

6. 涉及页面组件、Gateway 节点或 Flow 节点 contract 时再运行：

```bash
pnpm skills:check-contracts
```

7. 本机安装验证先预览，再确认是否覆盖用户目录：

```bash
node scripts/sync-locode-skills.mjs --dry-run
pnpm skills:sync:locode
```

`skills:sync:locode` 是开发同步命令，会写入目标 Skill 目录；它不应成为提交源。面向普通使用者的安装、更新和备份策略以 `packages/locode-skills/README.md` 为准。

## 6. MCP 的组织与更新

### 6.1 Skill 与 MCP 的边界

【拟议】按下面的判断拆分内容：

- Skill 说明“先获取上下文，再生成，再校验、diff、stage、commit”的工作流。
- MCP 定义 `context_get`、`artifact_validate` 等工具真实接受什么、返回什么、怎样失败。
- Skill 可以引用工具名，但不复制完整 JSON Schema。
- MCP server instructions 可以给出跨工具约束和速率/安全提醒，但不复制各 Skill 的领域细节。
- 同一工具被重命名或弃用时，MCP 先提供兼容策略，再同步更新引用它的 Skill。

### 6.2 每个 MCP 工具必须可回答的问题

【拟议】工具定义、测试或包内文档应共同覆盖：

1. 目的和适用场景。
2. 输入字段、必填条件和大小限制。
3. 成功输出及关键字段。
4. 可预期错误、重试和超时语义。
5. 读操作还是写操作。
6. 认证、授权和审批要求。
7. 幂等、stage/commit、重复调用和部分失败语义。
8. 兼容版本、别名和弃用窗口。
9. 最小可运行示例。

工具描述要让 Agent 在只看到描述时也能做出安全选择。服务级 instructions 的开头应自包含，优先放跨工具的强约束。

### 6.3 MCP 更新流程

1. 在 owning code 中修改类型、tool definition、handler 和测试。
2. 同 PR 更新 `packages/locode-mcp/README.md` 中受影响的安装、配置、认证、工具或兼容说明。
3. 如果客户端配置生成变化，同步检查 `apps/preview/src/locode/codex-mcp-setup.ts` 及其测试。
4. 如果调用顺序或工具名变化，检索并更新相关 Skill。
5. 如果影响活动事件，检查 `packages/locode-mcp-activity` 和编辑器 `mcp-activity` 插件。
6. 运行最小校验：

```bash
pnpm --dir vendor/claude-lib --filter @local/claude-code-agent-locode-mcp type-check
pnpm --dir vendor/claude-lib --filter @local/claude-code-agent-locode-mcp test
pnpm --filter @locode2/mcp type-check
pnpm --filter @locode2/mcp test
```

7. 涉及安装或认证时，再用 `doctor` 和目标客户端做一次真实 smoke test。
8. 发布前确认 `@locode2/mcp` 与 `@locode2/skills` 的依赖版本和兼容说明一致。

### 6.4 安全底线

- 文档只写环境变量名和占位值，不提交 Token、Cookie、内网密码或个人绝对路径。
- 新增写工具必须说明审批、权限、幂等和回滚/恢复语义。
- 认证模式之间不得静默降级。
- 本地文件模式只能使用显式配置的项目根，并保留路径逃逸、符号链接和大小限制校验。
- 示例默认使用最小权限；读写工具分开说明。

## 7. Agent 文档的更新

【拟议】Agent 相关变更按 owning package 更新：

| 变更                         | 首要更新                                  |
| ---------------------------- | ----------------------------------------- |
| 通用会话、能力或引擎协议     | `packages/agent-runtime/README.md`        |
| Pi 引擎能力或限制            | `packages/agent-pi/README.md`             |
| 编辑器面板装配、开关和兼容层 | `packages/editor-plugins/agent/README.md` |
| 仓库开发规则                 | 最近作用域的 `AGENTS.md`                  |
| 跨 Agent/Skill/MCP 边界      | 本文                                      |

不要为了“总览完整”在本文复制每个引擎的所有 capability。能力矩阵应由 owning package 提供事实，本文只链接和解释边界。

## 8. 统一更新流程

【拟议】所有 Agent、Skill、MCP 文档变更遵循同一条链：

1. **分类**：判断是工作规则、领域流程、工具契约、包使用说明还是跨包治理。
2. **定位真源**：先找到 owning code、`SKILL.md`、reference 或 README。
3. **修改真源**：代码和文档在同一 PR 更新；生成内容从上游重新生成。
4. **传播检查**：检索工具名、字段名、包名、环境变量和引用路径的所有使用点。
5. **最小验证**：先跑 owning package 的检查，再按影响范围扩大。
6. **双层评审**：实现 Owner 确认事实，张凯确认跨层归属、链接和更新链。
7. **安全复核**：涉及认证、凭证、写操作或外部访问时增加安全 reviewer。
8. **发布与安装验证**：版本、Changelog、doctor、安装和目标客户端 smoke test 按需执行。
9. **归档**：被替代的阶段文档移到 `document/<领域>/process/`，不要留两个有效入口。

发布是外部状态变更，必须由发布负责人按项目发布流程单独执行；本文不自动授权 npm 发布或生产配置修改。

## 9. 责任分工

【拟议】责任模型如下：

| 角色                | 责任                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| 张凯（DRI）         | 讲解 Agent/Skill/MCP 边界；维护本文；仲裁文档归属；组织月度巡检和季度复核  |
| PR 作者             | 判断影响层、同步代码与文档、执行检查并记录结果                             |
| Agent Runtime Owner | 保证 Agent 契约、能力矩阵和引擎差异准确                                    |
| Skill Domain Owner  | 保证触发边界、references、generator、validator 与领域 contract 一致        |
| MCP Owner           | 保证工具 Schema、认证、权限、幂等、错误和兼容策略准确                      |
| Reviewer            | owning code reviewer 确认事实；张凯确认跨层治理；高风险变更加安全 reviewer |
| Release Owner       | 版本、Changelog、发布、安装和回滚验证                                      |

各领域 Owner 的具体姓名目前尚未形成仓库内清单，作为 P1 任务补齐。张凯是文档治理 DRI，不替代各实现 Owner 对技术事实的责任。

### 张凯首次讲解建议

安排一次 30 分钟 walkthrough：

1. 10 分钟：Agent、Skill、MCP 的边界和仓库地图。
2. 10 分钟：用一个“新增页面并通过 MCP 提交”的变更演示更新链。
3. 5 分钟：演示 `skills:check`、contract drift 和 MCP package tests。
4. 5 分钟：收集问题，明确 Owner 和待决项。

会后将重复问题回写本文，不另建脱离真源的会议纪要式规范。

## 10. PR 与发布检查清单

### 10.1 PR 检查

- [ ] 已确认唯一真源，没有手改 `dist`、manifest、用户安装副本或发布镜像。
- [ ] 新内容符合“内容放置决策表”，没有复制同一契约。
- [ ] `AGENTS.md` 规则简短且作用域明确。
- [ ] Skill 的 `name`、`description`、触发/不触发边界和 reference 路由清楚。
- [ ] 生成型 reference 从上游重新生成。
- [ ] MCP 新增或修改的工具覆盖输入、输出、错误、权限、幂等和兼容。
- [ ] 没有凭证、个人路径或环境私密值进入文档和示例。
- [ ] 已运行最小相关检查；跨 contract 变更运行了 `skills:check-contracts`。
- [ ] 已核对不同 Agent 引擎的能力差异。
- [ ] 链接、命令、包名、Skill 名和工具名可以定位。

### 10.2 发布检查

- [ ] `@locode2/skills` 与 `@locode2/mcp` 的版本和依赖关系正确。
- [ ] 用户可见变更进入 Changelog 或发布说明。
- [ ] `doctor`、安装/更新和至少一个目标客户端 smoke test 通过。
- [ ] 兼容别名和弃用窗口已经说明。
- [ ] 回滚版本或恢复路径明确。

## 11. 分阶段规划

【拟议】按 P0 到 P3 推进：

| 阶段             | 建议周期 | 主要产物                                                             | 验收标准                                    | 状态                   |
| ---------------- | -------- | -------------------------------------------------------------------- | ------------------------------------------- | ---------------------- |
| P0：建立基线     | 1～2 天  | 本文、各领域 `document/<领域>/README.md` 索引、根 README 安装路径修正、首次讲解        | 团队能从一个入口定位 Agent/Skill/MCP 真源   | 文档已落地，讲解待安排 |
| P1：责任收口     | 1 周     | 十一个 Skill Owner、MCP 工具域 Owner、Agent 能力矩阵、关键 README 互链 | 每类变更都有明确实现 Owner 和 reviewer      | 待执行                 |
| P2：模板与自动化 | 1～2 周  | Skill/MCP 文档模板、PR 检查项、链接/版本/生成漂移检查                | 关键漂移在合并前自动失败                    | 待执行                 |
| P3：常态治理     | 持续     | 月度轻量巡检、季度正式复核、发布兼容表、故障后 FAQ                   | active 文档无已知过期入口，历史方案及时归档 | 待执行                 |

### P1 具体动作

1. 为十一个 Skill 登记领域 Owner、最后复核日期和主要 contract 依赖。
2. 为 MCP 工具按 context、artifact、file、menu、database、runtime 等域登记 Owner。
3. 补充 Claude/Pi 等 Agent 的能力矩阵，明确 MCP、RuntimeTools、Skills 和多 Agent 差异。
4. 在关键 package README 之间增加最少的“相关文档”互链。

### P2 具体动作

1. 收口一个 `skills:verify` 入口，覆盖内容、bundle、contract drift 和必要测试，并评估纳入 CI。
2. 为生成型 reference 增加“修改源文件而不是生成结果”的自动漂移检查。
3. 为 MCP tool definition 增加 Schema/工具名快照或兼容性测试。
4. 为 Markdown 增加内部链接和易漂移版本号检查。
5. 建立 Skill/MCP 统一发布清单，并在 PR 模板中加入本文的精简检查项。
6. 明确或清理旧 Skill 镜像、旧 reference generator 和历史根目录计划文档。

### P3 复核节奏

- 每月：检查新 Skill、MCP 工具、包移动、失效链接和未登记 Owner。
- 每季度：张凯组织一次正式复核，更新本文的日期、地图和待决项。
- 每次公开发布：复核版本、兼容、弃用、doctor 和安装说明。
- 每次严重故障：把根因对应到真源文档、校验脚本或测试，避免只补一份 FAQ。

## 12. 已知差异与待决项

1. **【待决】pnpm 版本口径**：根 `AGENTS.md` 当前写 `pnpm@10`，根 `package.json` 当前声明 `pnpm@11.9.0`。应由仓库维护者确认目标版本后在同一 PR 统一，本文不替团队选择。
2. **【待决】contract drift 质量门**：`skills:check-contracts` 已存在，但根 `type-check` 当前只固定包含 `skills:check`。P2 决定是否提升为必跑门禁。
3. **【待决】Owner 清单**：十一个 Skill 和 MCP 工具域还没有可检索的实名 Owner 表。
4. **【待决】Agent 能力矩阵**：现有 README 分别描述能力，但缺少一个由各 owning package 共同确认的轻量矩阵。
5. **【待决】旧 Skill 镜像**：`vendor/claude-lib/skills/locode` 已与根 `skills/locode` 分叉，当前打包只认根 `skills/`；需要归档、移除或显式标记为非真源。
6. **【待决】旧生成器**：`scripts/generate-skill-refs.ts` 仍面向已废弃的 `.claude/skills/shenbi-schema`，不应进入当前更新 SOP，后续需确认移除。
7. **【待决】MCP README 分工**：公开包与 vendor 私有实现各有 README。建议公开安装、版本和认证以 `packages/locode-mcp/README.md` 为准，内部实现/调试留在 vendor README，并减少重复内容。
8. **【待决】发布清单**：Skill/MCP 版本目前分散在 package、README、依赖和测试中，尚无统一的版本更新与回滚清单。

## 13. 相关入口与外部基线

仓库内入口：

- [document 文档索引](../../../document/README.md)
- [前端仓库 Agent 约定](../../../locode-www/AGENTS.md)
- [Skill 子树约定](../../../locode-www/skills/AGENTS.md)
- [Locode Skills 构建与分发](../../../locode-www/packages/locode-skills/README.md)
- [Locode MCP](../../../locode-www/packages/locode-mcp/README.md)
- [Agent Runtime](../../../locode-www/packages/agent-runtime/README.md)
- [ShenBi Mini](../../../locode-www/packages/agent-pi/README.md)
- [Agent 编辑器插件](../../../locode-www/packages/editor-plugins/agent/README.md)
- [MCP Activity 协议](../../../locode-www/packages/locode-mcp-activity/README.md)
- [MCP Activity 编辑器插件](../../../locode-www/packages/editor-plugins/mcp-activity/README.md)

外部规范基线（最后核对：2026-08-24）：

- [OpenAI：Build skills](https://developers.openai.com/codex/skills)
- [OpenAI：Model Context Protocol](https://developers.openai.com/codex/mcp)

外部文档用于校准通用格式和客户端行为；Locode 的目录、真源、工具和发布规则仍以本仓库 owning code、测试和 README 为准。
