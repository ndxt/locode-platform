# MCP 2.0.0 / Skills 2.0.0 发布验证

2026-09-22 已正式发布，两个包的 `latest` / `next` 均为 2.0.0。
最终 npm 包摘要、官方 registry 全新安装复验和配套部署记录见
[2.0.0 正式发布验证](./VALIDATION-2.0.0.md)。下方保留的是较早的本地候选验收，
其 tarball 摘要不代表最终发布包。后续源码变更必须使用新版本号发布，不能重发 2.0.0。

日期：2026-09-22。本版移除应用地图功能（9 个 `application_map_*` 工具、
`context_get.applicationMap` 契约字段、`locode-application-map` 技能，技能集合 11→10），
是破坏性变更故升主版本。

## 早期本地候选验收（历史记录）

候选 tarball（MCP 依赖为精确 `@locode2/skills: 2.0.0`，无 `workspace:` 协议；
`release.json` 不入包；源 package.json 保持 workspace 协议不变）：

| 文件                     |  字节数 | SHA-256                                                          |
| ------------------------ | ------: | ---------------------------------------------------------------- |
| locode2-skills-2.0.0.tgz |  491118 | c06abb476e1402e68c76330931aba617ea5e3d935602a2ee246111b8b535600a |
| locode2-mcp-2.0.0.tgz    | 2014682 | eb4239c8c9edd51460fd258a3909871223283d4f3d8bcee0d1204ce987c282a9 |

| 检查                                                                           | 结果                         |
| ------------------------------------------------------------------------------ | ---------------------------- |
| 仓库外隔离安装（两个 tarball 同时装入）                                        | 通过，无工作区链接           |
| 安装后 CLI `--version`                                                         | 2.0.0                        |
| `doctor --offline`                                                             | 退出 0                       |
| `skills:check` 清单                                                            | 10 Skills，bundle 2.0.0      |
| 安装后 64KB 大参数 stdio Validate/Diff/Stage                                   | 1/1                          |
| 安装后完整 Workspace V2 契约 stdio 场景（`test-locode-release-candidate.mjs`） | 1/1                          |
| 共享 MCP / Bridge / 公开包 / Skills 测试                                       | 220/220、12/12、13/13、13/13 |
| 全仓 type-check（含插件边界）                                                  | 通过                         |

## npm 发布（已完成）

正式发布使用的同一份 tarball 已通过官方 registry 安装后的 doctor、完整 stdio、
大参数回归与三客户端 Skills 安装校验。`release.json` 已切换为 `published`。
完整过程与不可变包摘要以 `VALIDATION-2.0.0.md` 为准。

---

# MCP 1.7.0 / Skills 1.3.0 发布验证

日期：2026-09-16。最终安装包对应源码提交：
`bc975419adde8f73184ba6e7f4b3814af50aa000`。

两个包已发布，官方 registry 回读和全新安装复验均已通过。MCP 的 `latest` / `next`
均为 1.7.0，Skills 的 `latest` / `next` 均为 1.3.0；前端 `release.json` 已切换为 `published`。

## 源码与回归

本次安装包包含 Workspace V2 原子草稿提交、计划文档读取与保存、提交后上下文刷新、
独立的草稿 API 调试，以及 11 个配套 Skills。相比 2026-09-15 的候选产物，本次重新打包
纳入了本体 schema 资源路径迁移，并修复油品生成测试引用已迁移文档的问题。

本机曾保留拉取前的依赖构建产物。重新构建 shared MCP 的全部工作区依赖后，页面静态
校验和 Bridge 浏览器导出回归均通过。以下是重建后的最终结果；各行是独立测试组，
不应累加为互不重叠的用例总数。

| 检查                                      | 结果                                                      |
| ----------------------------------------- | --------------------------------------------------------- |
| 共享 MCP 全量测试                         | 225 通过，0 失败；1 个符号链接用例因 Windows 权限限制跳过 |
| 内置 Bridge 全量测试                      | 14/14                                                     |
| 公开 MCP 包测试                           | 13/13                                                     |
| Skills 包测试                             | 13/13                                                     |
| 三客户端连接配置与向导                    | 35/35                                                     |
| MCP、Skills、共享 MCP 类型检查            | 通过                                                      |
| Bridge 与 Preview 类型检查                | 通过                                                      |
| Skills 内容、目录与摘要检查               | 通过，11 Skills                                           |
| 仓库外本地安装包完整 stdio 场景           | 1/1                                                       |
| 仓库外本地安装包既有大参数 stdio 场景     | 1/1                                                       |
| 官方 registry 安装后完整 stdio 场景       | 1/1                                                       |
| 官方 registry 安装后既有大参数 stdio 场景 | 1/1                                                       |
| 三客户端原生 Skills 安装与摘要校验        | 每个客户端独立临时 home，均为 11 Skills，无冲突           |

上述为该版本的历史验收窗口。当前油品生成工具从代码测试资源读取夹具，以显式
`LOCODE_ACCEPTANCE_*` 环境变量提供账号和HTTP配置，不解析仓库Markdown；
现行环境合同见 `document/mcp/Description/development.md`，当前验证范围见
`document/mcp/Description/testing.md`。本轮路径整理未执行真实HTTP业务验收或修改用户Skills目录。

## 安装包验收

先打包 Skills，再打包 MCP。检查 tarball 只包含允许发布的文件；MCP 的唯一运行依赖是
精确的 `@locode2/skills: 1.3.0`，没有 `workspace:` 协议。前端门禁 `release.json` 不在
tarball 中。

两个 tarball 在仓库外的新目录，通过 `npm install --offline --ignore-scripts
--no-audit --no-fund` 同时安装。安装仅产生这两个包，没有工作区链接或 `NODE_PATH`。
使用安装后的实际 CLI 验证：

- `--version` 和 stdio initialize 均为 1.7.0；`doctor --offline` 正常退出。
- doctor 能拒绝内容摘要被改动的 Skill；测试恢复文件后继续验收。
- 全部 11 个 Skills 可读取，包含 application-map、ontology；原生安装也使用安装包中的代码。
- 同一份包含 160,000 字节测试文本的 API，通过 inline 和 localFiles 两路完成
  Validate → Diff → Stage → Commit，保存内容一致，Stage 后改动文件不改变提交快照。
- 两次提交分别只产生一次原子 Workspace commit；立即回读成功，幂等重放无额外写入，
  没有自动发布请求。
- 显式 draft 使用 `/dde/runDraft/{id}`；默认 published 使用 `/dde/run/{id}`。
- 菜单创建与删除没有生成隐藏权限 API、级联删除业务文件或隐式创建、改写模块归属。
- 既有超过 64 KiB 的真实 stdio Validate、Diff、Stage 回归通过。

这些测试使用模拟后端，不能替代部署后的真实业务权限验收。

## 最终产物

本地产物与详细日志保存在 `release/locode-mcp-1.7.0-20260916/`，其中 `integrity.json`
记录版本、源码提交、字节数、SHA-1、SHA-256 与 SHA-512 integrity。

| 文件                     |  字节数 | SHA-256                                                          |
| ------------------------ | ------: | ---------------------------------------------------------------- |
| locode2-skills-1.3.0.tgz |  500992 | 9d6412e644e28a212672e4ba6d7859a7b590d8fc1b7d89581b88c1763162bea3 |
| locode2-mcp-1.7.0.tgz    | 2057117 | 9d149723d28433d2e34d1f9231eec7f4b366bd0b63b949b4b0e49dd15cafa8e5 |

Skills integrity：
`sha512-Gkd/RUx3IfegcWBwRPP9PfPxCxPh4CvOIQLT+kmK2Qhmm4qspAr+FIQ4HcVDrTbxUji6ppwrIIY0aePmbMHTQg==`

MCP integrity：
`sha512-rQyh/JHFPTyVaItYX5hoDRBCi1teL+0Fhwl/ZOxrTXrJPn+Pa1+l3r373Megekfy02BJMtIxjE4UjhD8Xu0DvA==`

## Registry 验证与连接向导

先将已验收的同一份 Skills tarball 发布到 `next`，核对 registry 元数据后，再发布 MCP。
两者的版本、SHA-1、SHA-512 integrity 与本地验收产物一致；MCP 的 Skills 依赖为精确 1.3.0。

在第二个空目录中使用全新的 npm 缓存，按精确版本从官方 registry 安装两个包。
检查 lockfile 的下载地址均为 `https://registry.npmjs.org/`，完整性值与最终 tarball
一致，没有工作区链接；真实 CLI 的 doctor、完整 stdio 与大参数回归均再次通过。
官方 registry 安装产物也在三个独立临时 home 中完成客户端原生 Skills 安装，每个客户端
均校验通过 11 个 Skills，且无副本冲突。最后提升并回读两个包的 `latest`，与 `next` 一致。

registry 验证完成后，前端 `release.json` 切换为 `published`，连接向导的 35 个回归
用例通过。该状态变更不改变已发布 tarball；连接提示仍自动引用两个 package.json 的版本，
需要在前端部署后对线上用户生效。本次未执行前端服务器部署。

现有客户端需要更新固定 MCP 版本、安装配套 Skills 并重启。旧 1.6.1 的自动发布行为与
当前 Workspace V2 契约不同，单独重启旧进程不能完成升级。
