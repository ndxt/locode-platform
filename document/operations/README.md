# 部署与运维

维护本地环境先读服务启停；处理某次客户安装、升级或回退，先确定客户、平台制品、操作系统和日期，再进入对应手册。应用工件的导入、发布与版本恢复见[应用与工作区](../application/README.md)。

## 日常操作

| 任务 | 阅读入口 |
| --- | --- |
| 识别 Java 主 API、定时任务服务、编辑器、门户和 Node Agent 进程 | [服务职责与依赖](Description/architecture.md) |
| 准备本地环境，拉取代码后重建、重启、恢复登录并验证代理 | [环境与启停](Description/operations.md) |
| 确认平台库、会话、认证与存储配置由哪个服务读取 | [配置来源](Description/configuration.md) |
| 发布后台镜像、cloud 前端或 Agent Skills | [发布步骤与恢复条件](Description/deployment.md) |
| 排查业务日志、API 调用统计、Redis、ES 或数据库日志 | [日志与故障定位](Description/monitoring.md) |
| 选择脚本测试、隔离环境验证或部署后的实际检查 | [验证入口与范围](Description/testing.md) |

## 按环境查找交付记录

| 环境 | 已记录的操作与证据 |
| --- | --- |
| Windows 公司开发环境 | [一键启动与领域中心验证，2026-11-26](process/company-startup-validation-20261126.md)，记录 `bcd2a2bd9` 的构建、四服务重启、工作流定时器关闭、独立定时任务停用和知识分类检索结果。 |
| 公司 cloud | [后台镜像 55 发布，2026-10-27](process/backend-55-20261027.md)；[cloud-v0.1.70 与后台镜像 56 发布，2026-11-02](process/cloud-20261102.md)。按各次记录核对版本、探针、登录与业务检查范围。 |
| 济拓 Ubuntu 22.04 离线交付 | [10-26 版本范围](Description/jituo-brand-footer-20261026.md)及[该版安装、更新、回退与验证手册](deliveries/jituo-0.1.67-20261026/README.md)。10-21 建立离线首装基线，10-23 修复改密，10-26 更改该交付的 Web 品牌栏。 |
| 龙芯麒麟与 Vastbase 实验环境 | [10-22 原生部署手册](Description/loongarch-vastbase-deployment.md)、[兼容改动](Description/loongarch-vastbase-compatibility-20261022.md)和[实际验证范围](Description/loongarch-vastbase-validation-20261022.md)。 |
| 商务厅应用迁移至上述国产环境 | [11-02 操作与恢复](Description/swt-native-upgrade-20261102.md)、[兼容改动](process/swt-native-compatibility-20261102.md)与[验证报告](process/swt-native-validation-20261102.md)。[11-03 ER 修复](process/swt-native-er-cleanup-20261103.md)单独记录剩余结构差异。 |

更多版本手册、SQL 审核、实测截图、哈希清单和受限材料的位置见[交付归档索引](deliveries/README.md)。排查某次版本的源码与前端问题，可追到[10-20 资源与参数修复](Description/resource-generation-regression-20261020.md)及[10-27 源码和交付核对](Description/source-consolidation-20261027.md)。

## 下一步工作

[运维事项](backlog.md)区分候选建设、验收缺口和现场维护。全平台开发选题见[未实现事项](../unimplemented.md)。Prometheus/Grafana 指标告警、跨服务链路追踪和统一配置分层均有候选方案，实际部署范围需按环境取证。
