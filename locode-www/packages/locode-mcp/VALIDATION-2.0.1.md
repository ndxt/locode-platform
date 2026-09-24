# MCP 2.0.1 / Skills 2.0.1 发布验证

日期：2026-09-23。构建基于 `b5156d94a3e25624cb19db87bac9738bf6f87f3b` 及当前工作区的草稿同步修复；这些修复尚未提交，不能仅用该提交号重建本次包。以下不可变 tarball 及摘要记录实际发布内容。

两个包已发布至官方 npm registry，并已在新建目录、空 npm 缓存中安装精确版本复验。线上元数据、安装 lockfile 的完整性摘要与本地候选逐项相符，`release.json` 已更新为 `published`。2026-09-23 18:01（Asia/Shanghai）回读确认两包 `latest` / `next` 均为 `2.0.1`。

## 验证结果

| 检查                             | 结果                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------- |
| 共享 MCP                         | 246 通过，1 项 Windows 符号链接测试跳过                                      |
| 公开 MCP 包                      | 13/13                                                                        |
| Skills 包                        | 13/13；10 个技能及 bundle 2.0.1 校验通过                                     |
| 内置 Bridge                      | 12/12；当前源码类型检查通过                                                  |
| Preview 连接向导                 | 35/35，包含候选状态及版本不匹配保护                                          |
| 公开 MCP / Skills 类型检查       | 通过                                                                         |
| 本地 tarball 隔离安装            | 精确依赖 2.0.1，无 workspace 链接；与技能真源摘要一致                        |
| 本地真实 CLI                     | version、doctor offline、stdio 及 160,000 字节工件交互通过                   |
| 本地原生技能安装                 | Codex、OpenCode、Claude Code 三个独立临时目录均安装 10 个技能且校验通过      |
| 官方 registry 隔离安装及真实 CLI | 精确版本、doctor offline、stdio、大参数工件交互全部通过                      |
| 官方 registry 原生技能安装       | 三客户端独立临时目录全部通过；本机 Codex Skills 已更新到 2.0.1，严格检查通过 |

真实 CLI 交互使用模拟后端，验证 inline/localFiles 校验、比较、暂存、原子提交、幂等重放、回读、草稿/正式 API 路由以及菜单操作；没有自动发布请求，也没有写真实业务数据。共享 MCP 回归另覆盖未确认提交的原请求重试、确定版本过期及历史模块归属修复。

Bridge 的普通包类型检查遇到旧 `web-ui/dist` 中的 `clearConversation` 声明。将依赖映射当前源码后类型检查通过；本次未重新部署内置 Bridge，后续构建应先正常重建 web-ui 依赖。

## 不可变安装包

MCP 精确依赖 `@locode2/skills: 2.0.1`；两包均只包含允许发布的文件，`release.json` 不在 tarball 内。

| 文件                     |  字节数 | SHA-256                                                            |
| ------------------------ | ------: | ------------------------------------------------------------------ |
| locode2-skills-2.0.1.tgz |  504158 | `626af774f4a10dfaa494b9c23a6ca706f977857452a77227c4f3b38de73d4218` |
| locode2-mcp-2.0.1.tgz    | 2048135 | `f902233c9dc54ffd80a4d26b3d8b97c56c76fdb3a8758e33299d23219fa62e01` |

Skills integrity：`sha512-OFURLORy2T39X4d6aKoQlzpcPxUIypnAea3rK0+6BIk/tCUmhTq//7uKSc3iEylMfolwO0NKBZbn3LgPjnto4w==`

MCP integrity：`sha512-V6FZAHnKuc5GiUCKq93Q8KUWKJuKYdlMzqZuFvD5CONNk49w2g7UBow9iqJrkLSrEsZiO+2bxZGMZ7CGjL+7rw==`

tarball 和机器可读摘要保存在 `release/locode-mcp-2.0.1-20260923/`，验收日志保存在 `.cloud-release/mcp-2.0.1-20260923/`（均 Git-ignored）。

## 部署边界

本次 npm 发布不包含 Cloud 后台、编辑器及 Agent 宿主部署，不代表线上浏览器存量队列已经恢复。现有外部客户端需更新固定版本、安装配套 Skills 并重新启动 MCP。应用 `P5r46zx8` 的线上 MCP 上下文仍因应用目录刷新 `fetch failed` 未能验证；未清空浏览器数据库、删除用户草稿或自动发布业务页面。
