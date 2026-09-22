# MCP 2.0.0 / Skills 2.0.0 正式发布验证

日期：2026-09-22。npm 安装包对应源码提交：
`8d63b2493efb8842b1b3646670df8c4e41e448f9`。

两个包已发布到官方 npm registry，已从全新目录和空 npm 缓存安装精确版本并复验。
前端 `release.json` 切换为 `published`，仍要求 MCP、Skills 和发布记录的版本完全匹配。
没有移除候选版或版本不匹配时禁止创建令牌、复制配置的保护。

## 回归结果

| 检查                                              | 结果                                                        |
| ------------------------------------------------- | ----------------------------------------------------------- |
| 共享 MCP                                          | 219 通过，1 个 Windows 符号链接用例跳过                     |
| 公开 MCP 包                                       | 13/13                                                       |
| Skills 包                                         | 13/13                                                       |
| 内置 Bridge                                       | 12/12                                                       |
| 三客户端配置与连接向导                            | 35/35；发布状态切换后再次通过                               |
| MCP、Skills、共享 MCP、Bridge 与 Preview 类型检查 | 通过                                                        |
| Skills 内容与目录摘要                             | 通过，10 Skills                                             |
| PluginContext 边界检查及其测试                    | 通过，5/5                                                   |
| 后端 PAT、Workspace 同步与 API 编解码             | 51/51，显式 `-DskipTests=false`                             |
| 本地 tarball 安装后的完整 stdio / 大参数场景      | 各 1/1                                                      |
| 官方 registry 安装后的完整 stdio / 大参数场景     | 各 1/1                                                      |
| Codex / OpenCode / Claude Code 原生 Skills 安装   | 本地包和 registry 包各三个独立临时 home，均为 10 个且无冲突 |

stdio 验收使用真实打包 CLI 与模拟后端：160,000 字节的 API 工件分别通过 inline 和
localFiles 完成校验、差异、暂存与原子提交；暂存后更改磁盘内容不改变提交快照。
校验幂等重放、草稿与正式执行路由、菜单操作、不自动发布，并确认应用地图工具和技能不再导出。
这些测试没有写入真实业务数据，也不代替业务接口权限验收。

## 不可变安装包

MCP 仅依赖精确的 `@locode2/skills: 2.0.0`，tarball 中没有 `workspace:` 依赖或
前端 `release.json`。以下 SHA-256 与官方 registry 安装前验证的同一份 tarball 对应。
官方元数据的 SHA-1、SHA-512 integrity 和全新安装 lockfile 的 integrity 均逐项核对。

| 文件                     |  字节数 | SHA-256                                                          |
| ------------------------ | ------: | ---------------------------------------------------------------- |
| locode2-skills-2.0.0.tgz |  494711 | e053af671c82fd629e9ab9871074f6aef6846ef7db6273b8bcc80a6dc4e6feeb |
| locode2-mcp-2.0.0.tgz    | 2033880 | 83fa73f706536da9e55b1522e74ae6ea6850b0eff708141b9e6174ee31e0a4f9 |

Skills integrity：
`sha512-oiLcdjbX/AMSoqErjyl7zYINUEG8PqUjLxAFJPi7kNtd3hwqTbqv94RG12Y96IKWHHYphk3qztNi28eKzpw+9Q==`

MCP integrity：
`sha512-We0ffqOPYPt7GTvIIZEcr/TtHd9j5UdG2V6mlM0sReHNuCY4dz76YM62/gazu2ZUqhf60zrZUXk4EIcjskH2Nw==`

## 配套后端与上线边界

配套后端基于 `41426b8343281138667840ff382f9b924763b4eb` 构建，发布镜像
`hub.centit.com/locode/locode-background-apis:43`，摘要为
`sha256:99121c179444c4100dcd3ba32330b76909ae7de53f4939948180e70f9e5c60bd`。
KubeSphere `default/platform-prev/locode-backgound-apis` 完成滚动更新，1/1 就绪。
线上 OpenAPI 已包含 `/sys/auth/userTenants` 与 `/sys/auth/userApplications`，
不再包含旧 `/sys/user/listTenant`。

发布过程中远端新增的业务助手 P2 代码不在这两个不可变 npm 包中。本次前端也应从
上述验收快照构建，发布记录合并回主分支不意味着将后续业务变更一起部署。

本地 tarball 与摘要保存在 `release/locode-mcp-2.0.0-20260922/`，各项验收日志保存在
`.cloud-release/mcp-2.0.0-20260922/`（均 Git-ignored）。未覆盖真实用户的客户端配置或 Skills。
