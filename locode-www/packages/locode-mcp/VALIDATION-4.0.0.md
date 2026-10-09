# MCP 4.0.0 / Skills 4.0.0 发布验收

## 官方 registry 阶段（latest / next 均为 4.0.0）

2026-10-09，主任务将本记录下方 `final-e65f2cf5e/` 中的同一份冻结 tarball 发布到官方
npm registry。07:30 UTC（北京时间 15:30）的独立回读确认两包精确版本均为 `4.0.0`，
`next` 均为 `4.0.0`，该次回读的 `latest` 仍为 `3.0.0`。配套后端随后完成正式部署与
健康检查，`release.json` 更新为 `published`，配置向导两组测试 35/35 通过。主任务完成
两包稳定标签的官方 MFA 后，再次执行 `verify-registry.mjs --latest --install`，独立
确认两包 `latest` / `next` 均为 `4.0.0`，官方 tarball 与已安装锁文件仍匹配冻结摘要。

核验直接访问 `https://registry.npmjs.org` 的版本元数据和 tarball，逐项比较 SHA-256、
SHA-512 integrity、SHA-1 shasum，与下方最终候选的冻结值完全一致；公开 MCP 仍精确
依赖 `@locode2/skills: 4.0.0`。Skills 起初连续三次只读返回 404，退避后第四次通过；
期间没有重复发布。MCP 较早可读，不能用单包成功代替配对验收。

使用仓库外全新目录和空 npm 缓存，从官方 registry 安装两包精确 `4.0.0`，没有使用
本地 tarball、workspace 链接或旧缓存。安装后再次执行 `verify-registry.mjs --install`，
锁文件的 `resolved` 和 `integrity` 与官方元数据及冻结记录一致。

对官方安装按顺序完成：

1. 综合真实 stdio 验收 1/1：包含离线 doctor、10 个 canonical/native Skill 摘要、
   160,000 字节工件、4 次草稿提交、未知 commit POST 后只读恢复、分页差异、摘要绑定
   显式模拟发布，以及 5 次无后台请求的布局调用。
2. 64KB stdio 校验、差异比较与暂存验收 1/1。
3. Codex、OpenCode、Claude Code 各自独立临时 home 安装两次，每次 10 个 Skill 都为
   current，目录摘要一致；此步骤在会临时修改测试安装包的综合验收结束后执行。

MCP 协议测试使用隔离模拟后端，没有对真实项目提交或发布。后端检查初次发现 ContextLoad
使用的 localtest schema 缺少迁移；主任务随后完成 core 共 818 项（813 通过、5 项条件
跳过）、API 配置与真实 context 24/24，并将后端镜像 `locode-background-apis:51` 正式
上线。独立证据确认 Deployment generation 102、Pod Ready 1/1、0 次重启、Service
仅指向新 Pod，运行镜像与 Harbor 回读摘要均为
`sha256:6e0e32eaeb0e45baa9294008061447a5b7f71ed748aff57e149deffed416a482`。
NodePort 和云端入口的心跳及验证码均正常；新验证码会话确实写入 Redis DB 6，TTL 为
7500 秒。上述健康检查支持配套后端已部署，不代表真实项目业务已经验收。

本机证据位于 `tmp/npm-release-4.0.0/`：`registry-verification.json`、
`registry-installed-verification.log`、`registry-latest-verification.log`、`official-install.log`、
`official-candidate-validation.log`、`official-stdio-validation.log`、
`official-client-install-verification.json`；`official-install-root.txt` 和
`official-cache-root.txt` 记录隔离目录；`published-gate-setup.log` 记录门禁测试。
后端摘要证据为 `tmp/backend-release-51/` 下的 `deployment-verification.json`、
`health-after.json`、`redis-session-verification.json` 和 `registry-verification.json`。
真实用户 Skill 目录和当前会话 MCP 均未替换。

## 最终候选：e65f2cf5e

2026-10-09 合并最新流程选项合同后，重新构建并冻结本节产物。源码基线为
`e65f2cf5e471ce101b2b78c806fd3cb8e37d8a64`。**下文首轮候选已经失效，不得发布；旧包、
摘要和日志仅保留历史证据。** 本节记录冻结时尚未发布 npm 的候选状态；后续官方
registry 验收见上节。云端最终部署和稳定门禁仍需独立验收。

本轮重新构建 Schema、共享 MCP、Skills 与公开 CLI，并核对 `create-flow` 的 `flowCode`
使用当前 API 所属模块及通用模块选项，支持 constant/template/variable；新 Skill 参考与
Schema 的 `typedValue`、`locode.flow.listGatewayFlowOptions` 合同一致，已进入新安装包。

重新执行共享 MCP（704 通过、1 项原有 Windows 符号链接权限用例跳过）、Skills 79/79、
公开 MCP 14/14 及类型检查、Bridge 19/19、Preview 配置向导 35/35，均通过。
新 tarball 的仓库外安装通过综合候选测试 1/1、64KB stdio 测试 1/1，以及 Codex、
OpenCode、Claude Code 各两次隔离安装；每次 10 个 Skill 的目录摘要均与新 manifest 一致。
综合协议统计仍为 4 次草稿提交、160,000 字节工件、2 个树节点分页、4 处类型化差异分页、
1 次显式模拟发布、1 次未知 commit POST、5 次不访问后台的布局调用。

三端安装初次与综合测试并行时，综合测试为验证 doctor 拒绝损坏包，短暂向安装目录的
`locode-ontology/SKILL.md` 添加测试标记，导致另一安装测试捕获非当前摘要。综合测试的
`finally` 已恢复原文件；随后使用全新隔离 home 串行复验三端全部通过。这是验收脚本
共享安装目录的并发干扰，没有修改产品源码，也没有变更 tarball。后续这些验收须串行。

后端旧依赖阻塞已经解除：取得正式上游 `JDK17-20261009.071350-10`，SHA-256 为
`dddfdf63f9ade3914683820a68ef7a0fc6e6fb44e26431b17c1b05bd0b72a817`；主任务报告 core 68/68、
H2 矩阵 24/24 及真实沙箱 MySQL 类型/容量验证通过。最终后端构建与扩大回归仍在进行，
这些结果不能替代后续正式云端部署、业务验收或 npm registry 验收。

### 本轮冻结产物

忽略目录：`tmp/locode-release-4.0.0/final-e65f2cf5e/`。

| 文件                     |  字节数 | SHA-256                                                            |
| ------------------------ | ------: | ------------------------------------------------------------------ |
| locode2-skills-4.0.0.tgz |  567447 | `e497f9f4741a43084a10870904a071b332f120de83f67e23cd027ab455162cb8` |
| locode2-mcp-4.0.0.tgz    | 2848850 | `a0d9dfcc955757e4c70fd871d4e389d917bc32ad246ef0b974db3d0948c8cb6a` |

Skills shasum：`0c8d58f5155bf2018558bd425c1fbf42cdc93bd5`。

Skills integrity：`sha512-dmfQtuLTC0N+4SSFA0V42LZ9ZLi2aFMF1fKF5vtPevDoNJUNqWRWtyHVA1m8PJYLBCoGHKuskXU8WpCnSJMTkA==`。

MCP shasum：`b9dea6bed4e96ba6680afc8b9cc99800eaa6ddcf`。

MCP integrity：`sha512-MjgFXJAP3hRY21Ae7Ie2K1B/dr9VOPyl3Kz0TOBnWbo8xzndpu+Q5F+sRhnj0v/rKrwzIiBXz+EeQ2vsj3iqyg==`。

三端验收后重新计算 SHA-512，仍与上述冻结值相同。新目录的 `tarball-digests.json`、
`install-root.txt`、`candidate-validation.log`、`stdio-validation.log` 和
`client-install-verification.json` 记录完整证据；各包复验日志为 `tmp/mcp-4-final-*.log`。
旧目录的 `SUPERSEDED.md` 明确指向本轮候选。真实用户 Skill 目录未被更改。

## 首轮记录（已失效，仅历史证据）

日期：2026-10-09。**当前仅完成本地候选包验收，尚未发布 npm，也未完成云端部署。**
`release.json` 保持 `candidate`。官方 registry 本轮检查的两包 `latest` / `next` 均为
`3.0.0`；旧发布记录不能替代本次候选或未来 registry 安装验收。

候选源码提交为 `3b14161479b17eeb9b77a8573b30248057acef7f`。综合隔离验收脚本的更新提交为
`db681bc21`，后者不改变已打包 MCP/Skills 内容。两份 tarball 已冻结，后续验收没有重打或
替换安装包。MCP 运行依赖精确为 `@locode2/skills: 4.0.0`，没有 workspace 运行时依赖。

## 发布前提与边界

- 新契约需要匹配的原生后端：项目 generation、资源 write-state、操作回执与未知请求解析、
  发布状态及摘要检查。后端验收当前有 3 项测试被旧公共 persistence `JDK17-SNAPSHOT`
  依赖阻塞，正在等待正确仓库或制品位置；该前提未通过，因此暂不发布 npm。
- 本记录不宣称后台已升级、云端部署成功、真实项目业务通过或当前已连接 MCP 会话已刷新。
  所有下述写入、恢复与发布场景均使用隔离模拟后端，没有对真实项目写入或发布。
- 后续须在前提通过后发布同一份 tarball，并从官方 registry 在新目录安装精确版本，核对
  完整性与验收结果，才将 `release.json` 切换为 `published` 并开放配置向导。

## 测试结果

| 检查                  | 结果                                                                            |
| --------------------- | ------------------------------------------------------------------------------- |
| 共享 MCP              | 705 项：704 通过、1 项 Windows 符号链接权限用例跳过、0 失败                     |
| Skills 包             | 79/79；10 个技能的入口、便携几何合同与内容摘要通过                              |
| 公开 MCP 包           | 14/14，类型检查通过                                                             |
| 内置 Bridge           | 19/19；完整依赖闭包构建通过                                                     |
| Preview 配置向导      | 35/35，含 4.0.0 推荐版本及 candidate/published 门禁                             |
| 真实 stdio 大参数测试 | 仓库 CLI 与外部隔离安装 CLI 各 1/1                                              |
| 综合隔离 tarball 验收 | 1/1；实际安装包、模拟后端、真实 stdio                                           |
| 原生 Skill 安装       | Codex、OpenCode、Claude Code 三端各安装两次；每次 10 个技能均 current，摘要一致 |
| 格式与提交钩子        | 相关 ESLint、Prettier、差异检查和 Skills 检查通过                               |

首次检查发现旧 Schema/runtime 构建产物缺少新导出，已按依赖顺序重建后重新验证。共享
回归另发现流程缺少 `attrs.moduleId` 时丢失同步前预检，已恢复该校验；补齐作者意图测试
夹具，并修正 mobile 夹具的文件后缀。最终共享全量结果如上，没有以跳过失败代替修复。

## 隔离安装与协议验收

两个本地 tarball 安装到仓库外的新目录；未使用 workspace 链接、`NODE_PATH` 或修改
包内依赖。安装后的 `version` 返回 `4.0.0`，虚拟凭据下 `doctor --offline` 退出 0。

综合验收覆盖：

- 160,000 字节 API 通过 inline 和 localFiles 两条路径校验、比较、暂存、提交及回读；
  暂存后的本地文件变动不影响冻结内容，两条路径的提交内容一致。
- 共 4 次 Workspace commit，含丢失原 POST 响应后再次调用仅查回执、解析预览和原回执恢复。
  未确认请求仅发送 1 次 commit POST，不重复写入；已完成 Stage 回放不增加业务写入。
- 文件树 2 个节点完整分页，差异 4 处变化按快照绑定分页，检查类型化值摘要及稳定身份。
- 保存与发布分离：草稿提交的自动发布次数为 0；另外显式发布场景验证只读预览、过期摘要
  拒绝、精确摘要确认与独立回读，共 1 次授权模拟发布。
- 10 个 Skill 的 MCP resource/read、canonical 目录摘要和已安装副本一致；5 次纯布局调用
  的后台请求与写入均为 0，覆盖新图、手工保护、固定选区、路线保留和无效范围诊断。
- Codex、OpenCode、Claude Code 分别使用独立临时 home 安装，再重复安装一次；逐份计算
  目标目录摘要并与包 manifest 比较。真实用户的 Skill 目录未被更改。

原生恢复的确切未提交证明、旧 Stage 封禁、身份不符、跨应用、丢失 resolver 响应及并发
解析等分支由共享 MCP 全量回归覆盖。静态和模拟检查不代表真实云端业务验收。

## 冻结产物

仓库内忽略目录：`tmp/locode-release-4.0.0/`。

| 文件                     |  字节数 | SHA-256                                                            |
| ------------------------ | ------: | ------------------------------------------------------------------ |
| locode2-skills-4.0.0.tgz |  567457 | `6de923a05d3a472682fed642ec0f4f812eb45fa019a33f1e6ebe0440070aabf3` |
| locode2-mcp-4.0.0.tgz    | 2848801 | `f0a0ff8c26c17a13a742e22a975d813687b787139f90ae2ac3a6e316e1efdc68` |

Skills shasum：`2b5e4b8d2426bf718567d7e334468dd68a1a8a12`。

Skills integrity：`sha512-ktZYtOE2YiB6PKhr3SU3vYxj+LP1KUmjBN8ar4ekRB/Zx4UADIEYKPwIOwzqewGdKpCnTkX7CcfCUpESwrbCBQ==`。

MCP shasum：`9d990489094732d16f98cdb6af62c1b9c658c014`。

MCP integrity：`sha512-eFG8oTwaMeFMfaOHzcY4NZfIobJxraUH1sSprlvMlaWbFFHCQuI3Kl1zXg6YYNkX7RXMlwKCIfsaKwrMwd3CvA==`。

三端重复安装后再次读取 tarball 并计算 SHA-512，与冻结记录逐项相等。

## 本机证据位置

- `tmp/locode-release-4.0.0/tarball-digests.json`：冻结提交号、完整性与大小。
- `tmp/locode-release-4.0.0/client-install-verification.json`：三端隔离 home、两次安装结果及逐技能摘要。
- `tmp/npm-release-4.0.0/candidate-validation.log`：综合 tarball/stdio 验收。
- `tmp/mcp-4-shared.log`、`tmp/mcp-4-skills.log`、`tmp/mcp-4-public.log`、
  `tmp/mcp-4-bridge.log`、`tmp/mcp-4-setup.log`：各包检查。
- `tmp/mcp-4-stdio.log`、`tmp/mcp-4-installed-stdio.log`：两次真实 stdio 大参数验收。

上述本机日志、安装目录和模拟凭据均不进入发行包。后续正式发布记录应追加 registry
完整性与真实部署证据，不改写这份候选阶段已观测的结果。
