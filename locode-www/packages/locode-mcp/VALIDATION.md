# MCP / 内置 Agent 重构适配验证

日期：2026-09-15。候选版本：`@locode2/mcp@1.7.0`、`@locode2/skills@1.3.0`。

## 结果

本轮修复了计划 Markdown 文档的识别与保存、提交后的应用上下文失效、内置工作区远端同步、
文件与菜单提交授权，以及宿主 TSX 能力声明。配置向导默认处于候选状态，不能生成或复制
尚未发布的 npm 安装配置，也不会为该操作创建 PAT。

本轮未执行 npm 发布、Windows 客户端配置或业务数据写入。以下集成测试均使用隔离临时
目录及模拟后端，不能替代部署后的角色权限与真实业务验收。

## 回归结果

各行是独立执行的测试组，部分用例交叉，不应累加为总用例数。

| 检查                                                 | 结果                                           |
| ---------------------------------------------------- | ---------------------------------------------- |
| 共享 MCP 全量测试                                    | 225/226；唯一失败见下文                        |
| 共享服务、Workspace、应用地图定向测试                | 82/82                                          |
| 内置 runtime、输入边界、Workspace 提交               | 30/30                                          |
| 真实工作区适配器、迟到列表与附件保护                 | 6/6                                            |
| Shell Workspace V2，含旧拉取成功/失败竞态            | 21/21                                          |
| 既有 workspace、database、page writer 与迁移集成     | 83/83                                          |
| Editor UI 干净、脏、删除标签同步                     | 1/1                                            |
| 公开 MCP 包测试                                      | 13/13                                          |
| Skills 包测试                                        | 13/13                                          |
| 三客户端配置向导                                     | 35/35                                          |
| 仓库外候选安装包完整 stdio 场景                      | 1/1                                            |
| 原有大参数 built stdio 场景，指向安装后 CLI          | 1/1                                            |
| core、共享/公开 MCP、bridge、Preview、Shell 类型检查 | 通过                                           |
| core 与 runtime 浏览器入口类型检查                   | 通过                                           |
| PluginContext 边界与检查器测试                       | 通过，5/5                                      |
| Skills 内容与契约漂移检查                            | 通过：11 Skills；page 113、Gateway 98、flow 30 |
| 本轮修改格式与 diff 空白检查                         | 通过                                           |

新增用例覆盖：计划文档按路径/ID 读取、创建/更新/复制、目录发现失败时保留文档类型；
提交后立即读取、旧请求迟到成功或失败、并发合并、响应丢失与幂等重放；旧内部模块诊断、
新文件 404 与权限/网络失败的区分；拒绝提交零 I/O；整批 TSX 前置拒绝；工作区切换与附件
异步清理隔离；后端成功但同步失败时保留成功回执并附加脱敏 warning。

唯一既有失败：`oilSubmitGeneration.test.ts` 使用的 `generateOilSubmitDraft.ts:25` 仍引用
`document/model-design/test-ontplogy-case.md`，该文件已搬迁至
`document/model-design/process/test-ontplogy-case.md`，因此子进程报 ENOENT。本轮没有修改
该油品场景生成器或其业务绑定；失败日志保留在候选目录的 `shared-tests.log`。

## 安装包验证

两个 tarball 在仓库外的新目录，通过 npm 离线同时安装，使用
`--ignore-scripts --no-audit --no-fund`。安装只产生这两个包，没有 workspace 链接或
`NODE_PATH`；MCP 的发布依赖已转换成精确的 `@locode2/skills: 1.3.0`。

对实际安装后的 CLI 验证：

- `--version`、stdio initialize 版本为 1.7.0；`doctor --offline` 正常退出 0。
- 临时修改已安装 ontology Skill 的内容后，真实 doctor 退出 1 并指出 Skills bundle
  问题；测试恢复原文件后继续验证。
- 11 个 Skills 全部可读，含 application-map、ontology；资源读取正常；保留特殊公共
  工具名，Gateway schema 含 draft/published。
- 同一份大于 64 KiB 的 API，包含 160,000 字节测试文本，分别通过 inline 与 localFiles
  完成 Validate → Diff → Stage → Commit，保存的完整文档一致。
- Stage 后改变源文件不改变提交快照；每次提交只产生一次 Workspace commit，结果
  `published: false`；立即按路径读回成功，重放不增加写入。
- 显式 draft 命中 `/dde/runDraft/{id}`，默认运行命中 `/dde/run/{id}`。
- 菜单创建、删除合计两次模块写入；重放无额外写入；没有隐藏权限 API、业务文件级联回收、
  自动发布、旧 `_files` / `_flow` 或单独 replaceManifest 请求。

复验入口：

```bash
LOCODE_MCP_TEST_INSTALL_ROOT=/absolute/fresh-install \
  node --test scripts/test-locode-release-candidate.mjs

cd packages/locode-mcp
LOCODE_MCP_TEST_CLI=/absolute/fresh-install/node_modules/@locode2/mcp/dist/cli.cjs \
  node --test test/stdio-built.test.mjs
```

## 候选产物与上线

本地产物目录：`release/locode-mcp-1.7.0-candidate-20260915/`，包含 tarball、
`SHA256SUMS`、SHA-512 `integrity.json`、安装与 stdio 日志。

| 文件                     |  字节数 | SHA-256                                                          |
| ------------------------ | ------: | ---------------------------------------------------------------- |
| locode2-skills-1.3.0.tgz |  500865 | c6c6e86151021c757c9f5a4f328ee56428e8ed9d58c0c35ac1c37e6a168c04c6 |
| locode2-mcp-1.7.0.tgz    | 2055318 | 4fd14c6889209474066f0c42491bb65c97c128d1380d13380ce7409e8be00909 |

后续按 `RELEASE_CHECKLIST.md` 发布已验收的相同 tarball：先 Skills、再 MCP，registry
重新下载安装复验后，才将前端 `release.json` 切换为 published 并启用配置向导。门禁文件
不进入 tarball；切换门禁无需改变已经验收的 CLI。

旧 npm 1.6.1 不具备本轮源码契约，设置 localFiles 根目录与重启旧进程不能替代包升级。
