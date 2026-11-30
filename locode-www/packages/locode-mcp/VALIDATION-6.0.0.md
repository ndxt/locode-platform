# Locode MCP / Skills 6.0.0 验证记录

日期：2026-11-17。用户明确授权配套公开发布 6.0.0、本机升级及提交 push。包源码提交为 `4d73ad2f4e3566a56548219627123a65e6ef6f7a`，版本基线为 5.0.6 本地候选；原工作区未提交资料保持原样。

## 当前发布状态

两个 6.0.0 包已在 npm 官方源正式公开发布，latest / next 均为 6.0.0，回读核对通过。Skills 的 registry 时间为 2026-11-17T06:59:52.737Z，MCP 为 2026-11-17T07:01:20.847Z。用户完成正常安全密钥验证后，发布服务先返回 HTTP 202；等待官方扫描及安装包可用后继续验收，未重复上传。

官方源下载的两个 tarball 与冻结成品逐字节一致，SHA-1、SHA-256、npm SHA-512 integrity 均匹配。另在仓库外空目录、空 npm 缓存中安装官方精确版本，安装 lockfile 来源与 integrity 一致；综合 stdio 1/1、成品 stdio/PDF 等 5/5 再次通过。release.json 已更新为 published，未重新打包同版本。

## 成品

| 包              |  字节数 | SHA-256                                                          |
| --------------- | ------: | ---------------------------------------------------------------- |
| @locode2/skills |  919397 | 6067905479864dc7cd054bb373f0ef3c9948e09b8ce1a7b47d2211bacfe26fc1 |
| @locode2/mcp    | 3282920 | 0097c01a35dd103c42bd24d6496d1a2511e84a23d5a483c1a412432d1a61e00d |

- @locode2/skills: `sha512-ISfa7Z5ma+uzosrhyyx9QuDCdgnv6Vgd7PAij50XNZyfDv1GQa7oFCgZXiTu7mwOd+Tqz4dWizwaOz88scGyEw==`
- @locode2/mcp: `sha512-6FPBkD10IkZG4VTpIEbir80cFPq/e7DFCWgHpXL+VqSovdQWe8v+KloG6ZqwTBq5lHmJRw44BU1LkZu1PahdIg==`

MCP 精确依赖 @locode2/skills 6.0.0，无 workspace 运行依赖。Claude 插件版本同步为 6.0.0。两个包仅包含白名单文件，未包含 release.json、凭据、配置秘密、工作区链接或 node_modules；Skills 共 740 个文件，MCP 共 9 个文件。

## 验证结果

- Schema、布局引擎、Skills、共享 MCP 及公开 CLI 依赖构建通过；Skills 检查与生成契约漂移检查通过。
- Skills 113/113、公开 MCP 14/14、共享 MCP 1181 通过及 1 项 Windows 符号链接权限跳过、Bridge 52/52。
- 公开 MCP、共享 MCP 与 Preview 类型检查通过。Preview 配置向导 35/35，覆盖候选门禁、配套版本及配置生成。
- 两个最终 tarball 在仓库之外同时真实安装，综合 stdio 验收 1/1，成品 stdio/PDF/角色分离等 5/5。验证 initialize 6.0.0、Skills 6.0.0、全部技能内容摘要、docType 协议、大工件传输、布局、二进制附件和原生写入回执边界；后端为隔离测试服务。

  6.0.0 正式说明 5.0.0 到当前 docType 输入的破坏性变更，并汇总两阶段版本发布、React 页面发布、Gateway 附件、工作流编码保留与参数依赖校验。旧协议不增加兼容别名；历史 5.0.x 说明保留。

## 本机升级

Codex 使用 node 直接运行用户私密目录中的已安装 6.0.0 CLI；Claude Code 保留 cmd 启动器，调用相同 CLI。两者保留全部既有认证环境、地址、超时及其他设置。11 个 Skills 分别更新到 .agents/skills 和 .claude/skills；Codex/OpenCode 共享目标与 Claude Code 均通过 doctor，内容摘要与成品一致，无冲突。

启动新 CLI 进程后，initialize 与 skill_list.bundleVersion 均为 6.0.0，11 个摘要一致；使用原 Codex 认证环境执行 application_list 只读查询成功，未修改业务数据。当前既有聊天仍持有旧进程的工具和 Skill 缓存，需重新连接或开启新会话才能切换。

## 官方验收与证据

用户私密目录 .locode2/releases/locode-6.0.0-20261117 保存 tarball、完整性清单、仓库外安装和本机升级收据；.locode2/backups/locode-6.0.0-20261117 保存原配置及 Skills。隔离工作树中的 .cloud-release/locode-6.0.0-20261117 保存构建、测试和发布日志，均不入库。

官方安装与核验收据保存在同一私密发布目录的 official/、official-artifacts/、registry-verification.json；隔离日志 official-stdio.log 与 official-built.log 分别记录综合及成品测试。本机继续使用同一冻结 tarball 安装的 CLI，其内容与官方包完全一致，保留认证与配置备份。两包 latest / next 提升至 6.0.0 后已从官方 registry 独立回读。

本次未重新部署 cloud，线上仍为 cloud-v0.1.71、后台镜像 57 和内置 Skills 5.0.6。本机协议只读检查与隔离 stdio 验证不等于所有真实业务流程验收。
