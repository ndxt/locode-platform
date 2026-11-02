# 商务厅国产迁移证据（2026-11-02）

已按用户后续要求接入完整历史库 `jsswtsp_oracle_mig` / `jsswtsp`，新库五环节审批、历史只读及附件校验、AI 生成保存发布运行通过；最终五库恢复、整机重启与本轮五用户 30 分钟只读测试通过，具体边界见回执。下述第一阶段合成库证据保留其当时范围。

本目录保存脱敏证据；原导出 ZIP、凭据、请求全文与协调运行备份存于受限目录，不进入 Git。

## 第一阶段合成库结果

- 原导入会话 `UIIBZhchTqWyBV0aHcx44w` 已完成，230 项页面/API/流程原生发布成功。
- 用户允许排除两个无定义字典和缺失角色的 41 条遗留授权；16 个有定义角色保留映射。
- 初始 29 表之外，按实际运行依赖补充 49 表及 1 个真实来源视图；ER 共 79 成员，不迁移真实办件记录。
- Windows 正式应用通过登记、附件、草稿重开、三名岗位人员的五环节审批、办结查询与办理记录。五条表单均为 SUBMITTED，流程 C、无活动节点。
- 第一阶段当时未覆盖最终完整业务恢复和 AI 工件；本轮最终结果见后续证据。早期四库恢复只证明当时阶段，不替代最终应用恢复。

## 完整历史库阶段

- [资源及阶段边界](realdb-resource-binding.json)：currentSchema 与元数据 schema 一致；平台库、内置库和旧阶段合成库保留。
- [新合成办件独立读回](realdb-business-completion-evidence.json)及[五环节办理截图](windows-realdb-approval-completed.png)：新库办件已办结，5 条 SUBMITTED、0 活动任务、1 附件关系。
- [历史只读样本](real-history-readonly-evidence.json)及[历史附件摘要/鉴权](historical-material-download-evidence.json)：不含真实标识、正文或个人信息。过期会话的 401 不计跨租户拒绝证据。
- [AI 工件闭环](ai-generated-artifact-evidence.json)及[正式运行页](windows-ai-published-realdb.png)：真实工具生成、校验、保存、发布、读取新库及刷新。AI 本地附件上传仍受 Chrome 扩展权限限制。
- [72 工件只读核对](final-application-adaptations-readback.log)：876 处精确转换，无差异；执行材料在 `locode-www/deploy/loongarch/swt-20261102/`。

- [最终五库备份恢复](final-five-database-backup-restore.json)、[恢复九项业务](isolated-final-realdb-acceptance.log)与[192 表逐表行数](restore-realdb-table-counts.json)：754,534 行一致；未重新散列所有 BLOB。
+- [本轮整机重启](reboot-current-round-evidence.json)及[重启后正式 AI 页面](windows-ai-after-reboot.png)。
+- [当前程序旧示例九项](old-example-f283-regression.log)、[当前 PDF 六项](attachment-f283-live-probe.log)、[新库事务/精度临时表](realdb-transaction-batch-precision-live.json)与[自动化结果索引](test-results-index.log)。
+- [当前角色入口范围](realdb-current-role-capabilities.json)：共用提交入口不能等同任意节点办理权；另含新鲜认证会话的跨租户 403。
+
+## 索引（注明各自阶段）

| 证据 | 范围 |
| --- | --- |
| [business-completion-evidence.json](business-completion-evidence.json) | 核心办件、流程、五条表单和附件关系独立读回 |
| [windows-swt-approval-completed.png](windows-swt-approval-completed.png) | 正式查询页已办结及五环节办理记录 |
| [windows-swt-registration-saved.png](windows-swt-registration-saved.png) | 实际登记保存 |
| [windows-swt-registration-submitted.png](windows-swt-registration-submitted.png) | 附件及登记提交 |
| [approval-A-role-isolation.json](approval-A-role-isolation.json) | 当前主体与伪造 userCode 隔离 |
| [vastbase-text-precision-rollback-live.json](vastbase-text-precision-rollback-live.json) | 海量 JDBC 临时表内中文/表情、精度、null、回滚 |
| [tests-summary.json](tests-summary.json) | 去重的针对性测试，未声明全仓全绿 |
| [role-mapping.json](role-mapping.json) | 16 个合法角色映射 |
| [orphan-role-grants.json](orphan-role-grants.json) | 用户明确同意排除的 41 条授权 |
| [migration-evidence.json](migration-evidence.json) | 冻结来源及早期结构阶段；历史记录不替代最新状态 |
| [runtime-manifest.json](runtime-manifest.json) | 程序包摘要；最终打包时更新 |
| [isolated-final-acceptance.log](isolated-final-acceptance.log) | 内容导入前的四库隔离恢复范围 |
| [old-example-final-regression.log](old-example-final-regression.log) | 当时新版程序上的既有示例回归 |
| [attachment-live-probe.log](attachment-live-probe.log) | 两条 PDF 接口正常/错误/恢复 |
| [task-dedup-acceptance.log](task-dedup-acceptance.log) | 同键任务去重 |
| [windows-browser-locks.json](windows-browser-locks.json) | Windows 可信 HTTPS 和 Web Locks |

当前事实、未核验部分及问题以[验证报告](../../process/swt-native-validation-20261102.md)、[兼容记录](../../process/swt-native-compatibility-20261102.md)和 [OPS-09](../../backlog.md)为准。

最终稳定性：[30 分钟回执](stability-realdb-20261102-summary.json)及[资源与分接口统计](stability-realdb-resources-summary.json)。原始逐次请求与资源记录保存在受限目录，其摘要载于资源统计；没有业务响应正文。

[服务 journal 分类](stability-realdb-service-journal-summary.json)明确区分预期权限拒绝的 ERROR 记录与未分类异常；[证据文件摘要](EVIDENCE_SHA256SUMS)用于核对本目录。

公开文本证据统一为 LF 并去除行末空白；原始回执另存受限目录。摘要覆盖本目录提交的实际字节，二进制截图保持原样。

[主分支归并及版本边界](master-integration-evidence.json)、[合并后专项检查](master-integration-tests-index.log)。
