# Locode MCP / Skills 5.0.0 发布验证

日期：2026-10-27。发布候选源码提交 `07f7d46de`，浏览器回归提交 `07b6a5dac`。

## 范围

配套发布两个公开 npm 包，删除测试中心旧工具及指引，更新本机 MCP/Skills 和 cloud 页面提示。不重新制作济拓离线包，不部署 Java 后端。

## 最终候选包

由标准 `pnpm pack` 生成，MCP 精确依赖 Skills 5.0.0。验收后发布原 tarball，不重建同版本产物。

| 包                      |  字节数 | SHA-1                                      | npm integrity                                                                                     |
| ----------------------- | ------: | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `@locode2/skills@5.0.0` |  685905 | `fc1a7480752873816c9c4b56346364aab1aa8bf6` | `sha512-2v6BBHz/KdLJluWwiXgwu6Hwwy4RGesCkSXcKT93NqXzwHwfzXQ74neb1I+jjEMVQZda8UNazOj0gDBlb0jkKQ==` |
| `@locode2/mcp@5.0.0`    | 3270035 | `d4fee2ad691bad4a9e924e990ee1ad7eedca3686` | `sha512-DemFEmcqJZto5InOb6DXb8AVCHvooFmGjLxy/Puqa4H7PyzFBRti1l36vzzhE35+5/X//AUgK3tMy03pCHM58Q==` |

## 已完成的源码和候选验证

- Skills：129 项通过。MCP 公共包装层：14 项通过。共享 MCP：1054 项通过、1 项跳过。
- 配置向导：35 项定向测试通过。Skills、MCP、preview 类型检查通过。
- 仓库外空目录按标准 npm 安装候选包，无工作区软链接。真实 stdio initialize 与 Skills bundleVersion 均为 5.0.0，全部 11 个 canonical 摘要、原生安装摘要与 MCP 资源读取一致。
- 工具列表不含旧 `mcp__locode_test__*`；包内没有 `saved-test-workflow.md` 和 `api-test-workflow.md`。现有工件校验和明确授权的 API/页面运行检查保留。
- 160000 字节工件经 Validate/Diff/Stage/Commit 回读保持一致；4 次 Workspace 提交，重复请求不增加写入。
- 菜单采用原生 GET/PUT 快照及原子批次，绑定项目 generation 与菜单 fingerprint；两次显式写入，重试不增加写入。
- 文件树与差异分页、显式发布、未知回执恢复、5 种布局调用和真实 PDF 解析均通过；布局零后端写入，草稿提交零自动发布。
- 综合 stdio 使用模拟后端，不表示客户实机验收。首次失败的旧菜单模拟路由和循环初始化断言已按当前合同修正，随后通过。
- cloud 配套后端只读核对：原生菜单快照 HTTP 200、业务码 0，fingerprint 与 modules 均存在；未执行云端业务写入。

## 发布与本机、cloud 状态

- 两包均发布到官方 registry；`latest` / `next` 均为 5.0.0，回读核对通过。Skills 发布时间 2026-10-27 15:43:38（北京时间），MCP 15:51:03。
- 官方源下载的两个 tarball 与最终候选逐字节相同，SHA-1 和 npm SHA-512 integrity 一致。MCP 运行时精确依赖 `@locode2/skills: 5.0.0`。
- 在另一个仓库外空目录仅从官方源安装两个精确版本，重新通过综合 stdio 和 3 项成品 PDF/大工件/角色分离测试。没有拿候选目录替代 registry 验收。
- Codex 和 Claude Code 的 Locode MCP 固定版本已更新为 5.0.0，其他设置及凭据保持；私密备份存于用户目录 `.locode2/backups/20261027-mcp5/`，不入库。OpenCode 原配置没有 Locode MCP，未新增连接。
- 本机 `npx --yes @locode2/mcp@5.0.0 --version` 返回 5.0.0。使用本机连接环境启动官方包真实新进程：initialize/bundleVersion=5.0.0，69 个工具，无测试中心旧工具，11 份 Skill 摘要和 MCP 资源读取通过。
- `.agents/skills` 与 `.claude/skills` 的 11 个 Locode 技能均与官方 5.0.0 摘要完全一致；两份旧用例工作流文件均不存在。
- 原生安装 doctor：Codex、Claude Code 通过。OpenCode 虽然目标目录 11 个技能均为最新版，但现有 doctor 将 Claude 目录的同名技能列为 11 个重复副本，因此其总状态为失败；已逐份确认重复项也是官方 5.0.0，没有旧指导。此为共存目录告警，未删除任一客户端的有效安装，也未篡改已发布包来隐藏结果。
- 真实 Ant Design 配置弹框分别通过候选门禁与已发布状态的 Playwright 检查；推荐版本、5.0.0 删除项说明、重连说明及三个客户端页签正常，未访问真实令牌服务。
- 当前聊天调用到的既有 MCP 进程仍返回 4.1.0；磁盘安装和新进程验收不等于当前聊天工具缓存热更新。需重连客户端或新开会话后重读 Skill。
- cloud 已完成 `publish:cloud`，发布标签 `cloud-v0.1.69`、构建提交 `2f36803ce`，发布分支与标签已推送。没有部署 Java 后端，也没有改动济拓离线交付产物。
- 线上 preview/applications 的 HTML 和主脚本与该次最终构建逐字节一致，Agent API 健康检查 HTTP 200。preview 主脚本 SHA-256 为 `a6e853491009ec2ea6c3c5c465657e2fd40b353e24c814dcfa4486ebe1336408`，applications 主脚本为 `ee4114617183caea8c9d290ff317674152ea08f489ba62ef05c34e32e1d854b3`。
- 实际 Chrome 登录会话打开 cloud 现有“企业演示”项目：刷新前配置向导为 4.1.0，发布后为 MCP/Skills 5.0.0；升级及删除项提示显示，令牌按钮可用，测试中心侧边栏入口消失。未点击创建令牌或保存操作。截图 `cloud-mcp-5.png`，页面留给用户核对。

## 实机发布中发现并修复的旧文件残留

原 `pscp` 覆盖上传不会清理已删文件：页面更新后，云端仍发现 12 个 Skills、725 项资源，包含废弃 `locode-application-map` 和两份旧测试工作流。没有把这次覆盖上传直接标记为验收完成。

新增 `sync-cloud-agent-skills`，在上传前检查私密连接配置，重启前生成 canonical 文件集、校验全部摘要，再整体切换受管 Skills 目录。保留当前 `AGENTS.md`；旧目录和历史产品 ZIP 移到活动发现目录之外。未知自定义目录拒绝切换，损坏包先拒绝，切换后校验异常则恢复原目录。5 项回归测试与脚本语法检查通过；远端实际运行环境为 Node 22.16.0、GNU tar 1.26。

第一次暂存预检发现历史产品 ZIP，校验阻止切换；只读确认活动目录未移动后，补齐对这些已知产品归档的备份规则并重新验收。最终同步收据为 `synchronized / 5.0.0 / 11 skills`，备份目录为：

`/nfsdata/pvc-27cefccb-6a40-42a8-ac16-811e20e301af/shenbi-api/.skills-backups/.skills-sync-1793089892694-76768`

Agent API 重启后完成以下独立检查：

- 真实浏览器访问公开 Skills/资源接口：11 个 Skills、703 项资源；没有旧指引和废弃技能 URI。
- 通过 SSH 在已部署 Agent API 的 loopback HTTP 接口核对：全部 11 个完整目录摘要与从 npm 下载的官方 5.0.0 manifest 一致，11 份入口文档响应与活动文件一致。
- `saved-test-workflow.md`、`api-test-workflow.md` 和 `locode-application-map/SKILL.md` 的资源读取均返回 HTTP 404。备份保留用于恢复，不参与活动资源发现。
- 部分本机命令行对 cloud 的 HTTPS 检查遇到 TLS EOF；未绕过证书验证。公开列表由实际 Chrome 核对，完整内容和旧 URI 状态由服务器 loopback 接口核对，二者分开记录。
- 发布同步修复提交 `4e2cc5db0`。它是发布后的运维流程修复，没有覆盖重发已验收的同版本 npm tarball。

## 仍需客户端动作

当前聊天保持旧进程，需用户重连 MCP 或新开会话才会加载新版工具。OpenCode 的双目录同名副本告警记录在唯一运维 backlog 的 `OPS-07`；两处内容都是 5.0.0，未通过删除有效客户端副本或篡改已发布包来掩盖告警。

## 证据位置

完整日志、registry 回读和截图在忽略目录 `output/mcp-skill-audit-20261027/`。最终 tarball 和独立安装目录在仓库外 `C:/Users/zhang/AppData/Local/Temp/locode-release-5.0.0-20261027/`，均不提交到 Git。
