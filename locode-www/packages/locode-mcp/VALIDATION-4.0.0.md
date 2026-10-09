# MCP 4.0.0 / Skills 4.0.0 候选验收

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
