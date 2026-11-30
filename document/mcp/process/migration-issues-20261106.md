# 迁移问题 001–004 修复与 5.0.1 候选验收

日期：2026-11-06（Asia/Shanghai）。修复基线：`9dda7751aa93f2374ce8b7cd6552a8b45caad958`。
本记录随修复代码一同提交；提交号与推送结果登记到原问题目录 README。
用户指定 MCP 与 Skills 统一使用 `5.0.1`，后续修复递增补丁号。

## 交付状态

001–004 的源码、技能指引、候选包隔离安装验收和本地真实 Codex 升级已完成。
用户随后明确不公开发布；本轮采用固定用户目录本地分发，不再等待 npm 登录或 registry 发布。
`release.json` 保持 `candidate / 5.0.1 / 5.0.1`，只表示未完成公开 registry 分发，不阻止本机 CLI。
当前聊天仍持有旧 MCP 连接，须重连 Locode 或重新打开聊天后核对实际版本。
服务部署、公开 npm 发布和 registry 下载验收均未执行；不重复本记录已验证的修复。

问题原始证据保留在 `D:/projects/centit/migrate/issues/`，该目录 README 已逐项登记解决状态。
原问题目录不属于 Git 仓库；本文件是与代码一起推送的修复及验收记录。

## 本地真实客户端升级

- 固定安装：`C:/Users/codef/.locode2/local-releases/5.0.1/`，由冻结 tarball 离线安装，两包版本均为
  5.0.1，MCP 精确依赖 Skills 5.0.1，无仓库软链接或 junction。
- 仅 Codex 已有 Locode 连接；配置仅改变 command/args，指向固定 Node 与已安装 CLI。独立复核
  确认 8/8 连接环境及所有无关设置完全一致。Claude Code/OpenCode 没有 Locode 连接，未新增。
- `.agents/skills` 的 11 个受管理技能已原子更新；原生 doctor 和 11/11 目录摘要通过。
- 新进程 initialize、skill_list 均为 5.0.1，docType schema 和 define-data input:any/output:any 正确。
  使用原凭据的 currentUser、租户和工作区 v2/revision 9 检查通过。
- 真实应用原计划和 ER 文档各按 ID、路径读取，正文哈希一致；目录 8 节点完整读取。
  该应用没有 requirement 文档，未宣称该类型现场通过；没有为测试新增文档或执行业务写入。
- 配置与原技能的私密备份：`C:/Users/codef/.locode2/backups/local-5.0.1-20261106-155014/`。
  同目录只读验证记录不包含凭据。收据见固定安装目录和候选目录中的 `local-upgrade-receipt.json`。
- 初次 npm 命令把空子目录解析到已有用户根项目；随后改用独立 package.json 与显式 prefix，
  清除本次误加的依赖声明，将六个误放包及其启动 shim 归档到私密备份，未永久删除这些文件。
- 本机磁盘和后续连接均已升级；当前聊天的旧进程仍需客户端重连，不把新进程验证等同于旧会话已热更新。

## 修复范围

- 001：保留当前统一 docType 实现；模拟后台按 `(remoteId, docType)` 匹配并拒绝 fileType。
  源码和安装后的真实 stdio CLI 覆盖 plan/requirement/tableDesign 按 ID/路径读取、混合目录分页、
  身份不匹配以及读回失败后按原身份恢复；断言不重新创建或提交。
- 002：从当前 canonical Skills 分发 define-data 的 input:any/output:any；新增生成参考、手写
  Usage、临时原生安装和实际引擎执行回归，保留对象、真实 String[] 和标量输出及显式顺序。
  Skills build/prepack 强制执行合同漂移检查，检查失败不会删除已有输出。
- 003：在共享 schema 校验中限定实际 pageNo 绑定和可能生效的后备映射，识别完整 current 引用；
  currentPhase/currentStatus、字符串常量及无关说明不误报。
- 004：通用 metadata get 接受请求体、前序数据集及 URL 显式映射；同步合同、双语展示及技能配方。
  诊断错误参数形态和明显不完整模板；离线缺来源仅提醒，不猜主键名称。
- 新词法检查保守处理原生 Unicode、点分下标/作用域、引号、转义和模板递归，不使用 JS parser
  或执行表达式；空数组按原生空 Map 语义处理。完整公式及真实表主键仍需原生/元数据上下文核验。
- 候选验收脚本同步当前渐进技能路由与默认草稿运行合同，显式 published 才执行正式版本；
  发布副作用按实际写请求检查，不把发布相关读取认作发布。

## Gateway 原四项失败

两项为 jsdom/Vitest 中的 import.meta.url 不再是 file URL，已直接导入同一份原生 JSON 夹具。
一项为归档合同资源中的 call-module/工作流端口滞后，已从 canonical 合同重新生成生产资源；
另一项为拖拽测试保留旧 SQL 描述，改为验证实际拖拽载荷携带当前合同描述。
没有跳过测试或回退当前端口。最终 Gateway 整包 244/244 通过，原生归档相关 42/42 通过。

## 最终验证

| 范围                                               | 结果                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Schema 全量                                        | 42 个文件，3709/3709；最后测试字符串转义清理后定向 88/88                                      |
| Gateway 整包                                       | 30 个文件，244/244                                                                            |
| Skills 全量（5.0.1）                               | 112/112                                                                                       |
| 公开 MCP（5.0.1）                                  | 14/14                                                                                         |
| shared MCP 三文件                                  | 49/49，含新增 8 项协议用例                                                                    |
| BizOptFlowBasicTest                                | 6/6                                                                                           |
| ProjectSnapshotManagerTest / DynamicReferencesTest | 33/33 + 9/9                                                                                   |
| 配置向导单测                                       | 35/35                                                                                         |
| 配置向导隔离 E2E                                   | 系统 Edge，1/1；MCP/Skills 均为 5.0.1 候选，三客户端标签页通过                                |
| 最终 tarball 安装后的 stdio/PDF                    | 5/5，含新增 docType 协议用例                                                                  |
| 最终 tarball 综合隔离验收                          | 1/1；11 份 canonical/native 摘要一致，含安装后校验正负例                                      |
| 类型检查                                           | Schema、Gateway、公开 MCP 通过；shared MCP 构建通过                                           |
| 合同及质量                                         | DDE 算子一致性、Skills 完整性/生成参考漂移、双语资源 60 组、定向 TS ESLint、diff 空白检查通过 |

综合验收使用仓库外 npm 安装的两个 tarball，无工作区软链接；真实 stdio 连接隔离 HTTP 模拟后台。
覆盖 160000 字节 API、原子提交及幂等回执、菜单批次、默认/显式草稿与显式正式运行、布局零后台 IO、
显式发布和未知提交不重放。模拟后台的保存/发布不代表真实应用写入或业务验收。
E2E 使用 mock 配置页面，未访问真实应用、创建令牌或修改用户配置。

全局 `check-ui-i18n` 仍报告已有未分类文本，本轮未扩展修复该历史清单；双语资源和受改动源码的新增
可见文本检查单独验证。该全局检查不记为通过。没有执行全仓库测试或真实数据库业务验收。

## 冻结候选与后续步骤

本机候选目录：`D:/projects/centit/migrate/releases/locode-5.0.1-20261106-152113/`。

| 文件                     | 字节    | SHA-1                                    |
| ------------------------ | ------- | ---------------------------------------- |
| locode2-skills-5.0.1.tgz | 914714  | a8913c6b1a57916caf65fd7e6aef667be6aa7a05 |
| locode2-mcp-5.0.1.tgz    | 3278119 | 4d72a6fc2df78c3e30668504c46c741929725b8c |

SHA-512 integrity 见同目录 `candidate-integrity.json`；MCP 精确依赖 `@locode2/skills: 5.0.1`，
两包均无 workspace 运行时依赖。最终安装目录为 `installed-final/`；
日志为 `candidate-regression.log`、`installed-stdio.log`，E2E 日志/结果/截图在 `e2e/`。

用户决定本轮不公开发布，上述成品已用于本地真实客户端，不再把 npm 登录列为本轮阻塞。
若未来另行安排公开分发，再按发布清单验收 registry 成品并切换 published；当前仅需重连已有旧会话。
