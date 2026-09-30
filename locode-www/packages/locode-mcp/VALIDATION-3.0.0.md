# MCP 3.0.0 / Skills 3.0.0 发布验证

日期：2026-09-30。正式候选源码提交为 `89786c668`，构建及打包后未修改 tarball。
两包均已发布至官方 npm registry，`latest` / `next` 均为 `3.0.0`；官方元数据、空缓存
安装的 lockfile 与本地验收 tarball 的 shasum、SHA-512 integrity 逐项一致。
`release.json` 已在官方安装验证通过后切换为 `published`。

## 版本与迁移

- MCP、Claude 插件描述、Skills bundle、安装命令和连接向导推荐版本统一为 `3.0.0`。
- MCP 精确依赖 `@locode2/skills: 3.0.0`，正式包无 workspace 运行时依赖。
- 从 2.0.1 升级包含破坏性返回契约变化：`context_get` 使用紧凑索引与全量计数，
  通过 `file_search` 分页发现、`file_read` 读取；`gateway_run.data` 保留原始后端信封。
  消费方迁移说明见本包 README 和 RELEASE_NOTES，不能继续使用 `context.artifacts`。
- 新布局工具、手工/固定保护、选区和预览规则已包含在同一组包中。私有 workspace 包
  的 0.1.0 与共享布局引擎的 1.1.0 是独立版本，不冒充 npm 发行版本。

## 验证结果

| 检查                | 结果                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------- |
| 共享 MCP 全量       | 515 通过，1 项 Windows 符号链接测试跳过，0 失败                                          |
| 公开 MCP 包         | 14/14                                                                                    |
| Skills 包           | 78/78；10 个 Skill 的入口、引用、便携脚本与摘要通过                                      |
| 内置 Bridge         | 12/12                                                                                    |
| 配置向导            | 35/35；覆盖候选、精确版本不匹配及正式状态，提示为“推荐安装版本”                          |
| 类型和格式          | 公开/共享 MCP 类型、共享布局构建、Skill 合同及修改文件格式检查通过                       |
| 本地 tarball 安装   | 仓库外独立目录，无 workspace 链接；两包版本与依赖正确                                    |
| 官方 npm 安装       | 新目录、空 npm 缓存，精确安装两包 3.0.0，完整性与候选相符                                |
| 两次真实 stdio 验收 | 本地 tarball 与官方安装均通过 version、doctor、Skill resource/read、布局和大工件协议验证 |
| 原生 Skills 安装    | 两种包来源各验证 Codex、OpenCode、Claude Code；10 个 Skill 均 current，重复安装仍通过    |
| 本机安装            | 使用官方安装包更新 Codex 受管 Skills，doctor 全通过；本机 MCP CLI 返回 3.0.0             |

真实 stdio 使用模拟后端，验证 160,000 字节工件的 inline/localFiles、冻结快照、原子草稿
提交、独立回读、幂等重放、菜单及 API 响应契约；另外的 built stdio 大参数回归也分别
针对本地/官方安装通过。没有调用真实项目写入或运行发布。

布局验收覆盖完整新图、无归属旧图默认保护、选区固定节点、手工线路保持和无效选区阻断。
五次布局调用的后端请求/写入均为零，业务属性与视口不变。包内和临时原生安装的全部
10 份 Skill 摘要与 canonical 源一致，MCP 声明的摘要、资源正文与新布局指引逐项相符。

## 不可变安装包

| 文件                     |  字节数 | SHA-256                                                            |
| ------------------------ | ------: | ------------------------------------------------------------------ |
| locode2-skills-3.0.0.tgz |  543840 | `505ac2de165a6c475b1847fbc55b90503df25962ef9a158f0dd47cb5dbb21ce6` |
| locode2-mcp-3.0.0.tgz    | 2664370 | `80dcd9c81499100830f6bc79a7c3da704843d4dc8b33416c6dcaf715c20ca9fb` |

Skills integrity：`sha512-rqfc1JBFG0spGlQwrS1sTxnj4GqlZWemKfmvukRbxCpwbZwRoUtwVgkPHOy6JO95wAUePzM5QMAfFlz5oSmReg==`

MCP integrity：`sha512-grdcZUKJuOAxss80rS9asyC/IgboZlAFUOIEhU2AjhRfVg7yaV6qU+cDYMvbnDSN05N8qUrQrUa0XZha+tgdtA==`

MCP 包仅 9 个允许发布文件，Skills 包 718 个；凭据、本机配置、流程备份和前端
`release.json` 均未进入 tarball。安装包及清单位于 ignored
`release/locode-mcp-3.0.0-20260930/`，验收记录位于 ignored `tmp/npm-release-3.0.0/`。
版本无关的共享 MCP/Bridge 测试记录另保留在 `tmp/npm-release-2.1.0/`；2.1.0 仅为本地
准备阶段候选，识别出返回契约变化后改用 3.0.0，从未发布 2.1.0。

## 部署与当前进程边界

npm 发布未部署后端、浏览器编辑器或 Agent 宿主，未修改任何业务流程草稿。
连接向导推荐版本随源码更新，不是对活动客户端版本的探测。
本机 CLI/Skills 已更新，但本会话附加的 MCP 进程仍报告 bundleVersion 2.0.1；需要
重启或重连后再核验 initialize、skill_list 版本与摘要。绿灯仅说明连接正常。
