# 运维事项与验证范围

制定平台开发计划时先看建设项和缺口。现场账号、证书、业务数据及环境相关的问题按交付批次跟踪。跨领域研发候选见[未实现事项](../unimplemented.md)。

## 开发与研究

| 项目 | 现有基础和缺口 | 决定投入或验收的依据 |
| --- | --- | --- |
| OPS-01 指标与告警 | 有业务日志、调用统计、事务与连接池观测。Prometheus/Grafana 全套采集、看板与告警是候选建设。 | 先确定环境和服务发现方式，验证 health/JVM/HTTP 与低基数标签，再接入事务、DDE 和任务服务，评估开销、鉴权和真实告警回执。[监控方案](Description/monitoring.md) |
| OPS-02 链路与容量 | 跨实例定位、主机或租户归因和 SLO 属条件研究。 | 有真实延迟、容量或故障定位问题时，先取样既有日志与指标，再判断链路追踪的投入。 |
| OPS-03 统一配置分层 | 现有应用使用 Spring 配置、profile 和环境变量；平台/租户/应用/用户统一配置服务仍待核定。 | 从实际配置消费者核对作用域、覆盖顺序、授权以及更新并发，再决定服务化范围。[配置来源](Description/configuration.md) |

### OPS-07 多客户端 Skills 共存诊断

2026-10-27 的 5.0.0 记录中，Codex 与 Claude Code 均装有 11 个官方 Skills，OpenCode 仍将 Claude 目录列为同名冲突。`doctor --client all` 的总状态失败。[5.0.0 验证](../../locode-www/packages/locode-mcp/VALIDATION-5.0.0.md)

**2026-11-12 已修复仓库 CLI 的共存诊断。** 基线 `4999d9d11` 的真实用户目录仅登记一份 5.0.4 安装，Codex 与 OpenCode 共用其中 11 个 Skill，另一个目标未安装。运行 `doctor --client all --json` 时，两者均为 0 个同名冲突，7 个 Skill 与当前工作树摘要一致。此次用隔离用户目录复现双目标误报。

| 隔离验证 | 结果 |
| --- | --- |
| 修复前，同一份内容安装两个官方目标，核查三个客户端 | Codex、Claude Code 各 11/11 匹配、0 冲突。OpenCode 也是 11/11 匹配，却把 Claude 的 11 个受管副本全部报告为冲突。 |
| 修复后安装两个官方目标，再运行全客户端诊断和 OpenCode 安装预检 | 三个客户端各 11/11 匹配、0 冲突，共用目标上的安装预检通过。仅当发现目录是记录所属客户端的正式目标、版本一致、该 Skill 的受管摘要和磁盘内容均与当前包清单相符时允许共存。 |
| 在受管目标改正文、加入包外文件、删去一份 Skill 的记录或让受管摘要跟随本地改动；给项目级副本复制一份安装记录 | 五处分别列为冲突，安装在写入前返回，用户文件和外来副本均得到保留。 |

本地构建的 CLI 在独立 Windows 用户目录执行 `install --client all` 安装两个目标，`doctor --client all --json` 退出码为 0。Skills 整包测试 113/113 通过。客户端已装制品的更新及分发按对应发布批次登记。[诊断与安装实现](../../locode-www/packages/locode-skills/src/index.mjs) · [共存与写保护回归](../../locode-www/packages/locode-skills/test/installation.test.mjs) · [本地交付记录](../mcp/process/migration-issues-012-013.md)

### 2026-11-13 本机受管 Skills 同步

本机 MCP 服务和配套 Skills 包版本均为 `5.0.4`。更新前，同版本已安装制品与工作树只有 7/11 个技能摘要相符，差异为 `locode`、`locode-api`、`locode-mobile`、`locode-page`。本次使用仓库打出的本地制品离线更新原安装前缀中的 `@locode2/skills`，并用配套 CLI 更新 Codex 与 OpenCode 共用的 `~/.agents/skills`。两个客户端分别执行诊断，均为 11/11 个官方技能匹配、零冲突。Claude Code 尚未安装这组技能。MCP 可执行文件、客户端配置和独立的 `locode-upgrade` 文件摘要保持原值。

通过现有配置新启动的 stdio 连接，`skill_list` 的 11 个摘要均匹配仓库，`skill_read` 读回的 API 取值指南全文 SHA-256 为 `c0cb083eae1c692adc236b2ef38c9eba0583f4524fb32ac2ff097e6bd2aef445`。更新前已打开的连接也能读取新正文，其 `skill_list` 仍保留进程启动时的清单，重连 Locode 后可刷新。[技能来源与安装约定](../../locode-www/packages/locode-skills/README.md)

## 等待验证与现场维护

| 项目 | 已记录的范围 | 下一步与判定条件 |
| --- | --- | --- |
| OPS-04 国际化范围 | 2026-10-06 的专项覆盖平台前端可见文字。后端和生成的业务应用有各自的语言与页面范围。 | 由实际需求选定语言、组件、模板和业务路径，分别验证。[验证说明](Description/testing.md) |
| OPS-05 济拓客户环境 | 2026-10-26 的 22.04 版保留 10-23 改密修复，仅 Web 隐藏品牌栏。两种浏览器的改密/页脚、独立断网新装和更新、备份恢复与嵌套 Docker 重启有对应记录。 | 客户实机的内核/systemd、整机重启、生产验证码、TLS、内网模型和完整业务仍需现场验收。10-27 源码核对中未通过的检查限于当时版本。[交付范围](Description/jituo-brand-footer-20261026.md) · [原批次手册](deliveries/jituo-0.1.67-20261026/README.md) · [源码核对](Description/source-consolidation-20261027.md) |
| OPS-06 龙芯麒麟/Vastbase 实验环境 | 2026-10-22 的页面/API/审批/文件/真实 AI、重启和隔离恢复有实机记录。5 用户 30 分钟的 8,790 次请求在该样本内零错误。 | 短信、邮件、SSO、外部 Git、离线模型、正式证书、生产许可和异机回切需外部条件。核对约 62.6 秒时差与 NTP 上游，跟踪神通驱动内历史 TLS 样本清理和 2027-01-20 试用许可到期日。更高并发及更多算子组合单列。[实际报告](Description/loongarch-vastbase-validation-20261022.md) |
| OPS-08 历史 Java Pod | 发布后台镜像 55 时，旧 `:29` Pod 自 2026-07-12 处于 Terminating；记录当时的 Ready endpoints 仅指向 55。 | 管理员需重新核对节点、卷、进程和现时资源状态后安排维护。[10-27 发布记录](process/backend-55-20261027.md) · [11-02 后续发布](process/cloud-20261102.md) |
| OPS-09 商务厅应用迁移 | 11-02 的新库合成办件五环节、历史详情与附件只读、AI 工件运行、五库恢复、192 表行数核对与整机重启均有记录。5 用户 30 分钟只读共 25,152 次请求，非预期错误为 0。 | 25 项源程序未编译、3 项仅编译、3 个触发器未启用，4 项调度及 DBLink 尚无运行验收。拍卖编号池与保护触发器待专测。经办人目录 403、详情电话/联系人映射、尾零显示和预期拒绝的 ERROR 日志需分别定位。AI 本地上传的浏览器权限、麒麟 GUI 与外部集成也有环境限制。[分阶段报告](process/swt-native-validation-20261102.md) |
| OPS-10 商务厅 ER 结构差异 | 11-03 清理两个空结构文档，修复表名大小写导致的元数据缺失误报；实机刷新后还有 27 项差异或待核验提示。 | 按表核对库、草稿和正式元数据的目标定义。如 `LOCODE_OPT_DJ_SEQ.next_value`，元数据为 BIGINT，实库为 DECIMAL(18,0)。分别查明真实差异与比较能力限制，记录业务回归结果。[修复记录](process/swt-native-er-cleanup-20261103.md) |

各次安装、升级及回退以[对应制品的归档](deliveries/README.md)为准。初期监控、配置与国际化设计的历史背景可从 Git `b9177d40d` 的原 platform 目录追溯。
