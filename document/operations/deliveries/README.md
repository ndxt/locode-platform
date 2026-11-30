# 交付归档索引

按制品身份和日期选材料。相同版本号的不同批次也可能有不同镜像、安装条件和校验值。归档保存可分享的手册或证据，镜像、私密配置、原始业务材料及备份的位置以各批次说明为准。

## 济拓离线版 0.1.67

Ubuntu 22.04 客户资料与 24.04、26.04 历史试验分别归档。查已安装环境的更新或回退时，先核对该环境的 release 标识与镜像摘要。

| 制品日期 | 适用范围 | 阅读入口 |
| --- | --- | --- |
| 2026-10-26 | 22.04，指定 Web 构建隐藏品牌栏，沿用改密修复。 | [交付清单](jituo-0.1.67-20261026/README.md) · [更新与回退](jituo-0.1.67-20261026/docs/upgrade.md) · [变更记录](../Description/jituo-brand-footer-20261026.md) |
| 2026-10-23 | 22.04，个人设置改密与重新登录修复。 | [交付清单](jituo-0.1.67-20261023/README.md) · [验证与现场边界](../Description/jituo-password-fix-20261023.md) |
| 2026-10-21 | 22.04、Docker 28.3.2、Compose 2.24.7 首装基线。 | [交付清单](jituo-0.1.67-20261021/README.md) · [安装手册](../Description/jituo-ubuntu22-existing-docker.md) · [重建与验证](../Description/jituo-offline-validation-20261021.md) · [初始化 SQL 审核](jituo-0.1.67-20261021/sql-audit-20261020.md) |
| 2026-10-20 | 收录当时三个 Ubuntu 版本的手册及验证文档。 | [归档说明](jituo-0.1.67-20261020/README.md) · [当时的交付目录说明](jituo-0.1.67-20261020/目录说明.md) |

### 10-20 三种环境

| 环境 | 当时的安装条件与记录 |
| --- | --- |
| 22.04 已有 Docker 的安装验证版 | [交付前说明](jituo-0.1.67-20261020/Ubuntu22.04_已有Docker_安装验证版/00-交付前请先阅读.md) · [包内容与环境](jituo-0.1.67-20261020/Ubuntu22.04_已有Docker_安装验证版/包内容与运行环境.md) · [HTTPS 切换](jituo-0.1.67-20261020/Ubuntu22.04_已有Docker_安装验证版/03-切换HTTPS简要说明.md) · [验证记录](jituo-0.1.67-20261020/Ubuntu22.04_已有Docker_安装验证版/验证记录.md) |
| 24.04 历史首装包 | [交付前说明](jituo-0.1.67-20261020/Ubuntu24.04_历史包_待更新勿交付/00-交付前请先阅读.md) · [包内容与环境](jituo-0.1.67-20261020/Ubuntu24.04_历史包_待更新勿交付/包内容与运行环境.md) · [原安装手册](../Description/jituo-offline-installation.md) · [验证记录](jituo-0.1.67-20261020/Ubuntu24.04_历史包_待更新勿交付/验证记录.md) |
| 26.04 已有 Docker 的测试机版 | [交付前说明](jituo-0.1.67-20261020/Ubuntu26.04_已有Docker_安装测试版/00-交付前请先阅读.md) · [包内容与环境](jituo-0.1.67-20261020/Ubuntu26.04_已有Docker_安装测试版/包内容与运行环境.md) · [原安装手册](../Description/jituo-ubuntu26-existing-docker.md) · [实机验证记录](jituo-0.1.67-20261020/Ubuntu26.04_已有Docker_安装测试版/验证记录.md) |

部分“包内容与运行环境”中的链接按安装包解压后的目录书写。在仓库中查 24.04 的两份 PDF，请读[安装手册](jituo-0.1.67-20261020/Ubuntu24.04_历史包_待更新勿交付/01-安装手册.pdf)和[验证记录](jituo-0.1.67-20261020/Ubuntu24.04_历史包_待更新勿交付/02-验证记录.pdf)；26.04 的安装与实机验证可从上表进入。

10-20 SQL 审核原文还引用了审计机器上的绝对路径。复查当次结果用 10-21 批次内的[数据库审计回执](jituo-0.1.67-20261021/bootstrap-sql-audit-20261020/mysql-audit.json)。维护当前首装代码时读[MySQL 8 首装清单](../../../locode-background-apis/src/main/resources/db/bootstrap/mysql8-first-install.json)，它已采用 10-21 的 v2 基线。

## 国产环境

| 日期与环境 | 证据归档 | 适用范围 |
| --- | --- | --- |
| 2026-10-22 龙芯麒麟/Vastbase | [批次说明](loongarch-vastbase-20261022/README.md) · [文件与摘要清单](loongarch-vastbase-20261022/evidence-index.json) | 当时的程序、运行、恢复及 5 用户 30 分钟实测，覆盖的业务和外部条件查[验证报告](../Description/loongarch-vastbase-validation-20261022.md)。 |
| 2026-11-02 商务厅迁移 | [分阶段证据](swt-native-20261102/README.md) · [文件摘要](swt-native-20261102/EVIDENCE_SHA256SUMS) | 合成库阶段与完整历史库阶段分别记录，新库办件、历史只读、备份恢复和稳定性见[验证报告](../process/swt-native-validation-20261102.md)。 |
| 2026-11-03 商务厅 ER 补丁 | [补丁说明与证据](swt-native-20261103/README.md) · [文件摘要](swt-native-20261103/EVIDENCE_SHA256SUMS) | 当天处理两个空设计文档与大小写误报，27 项剩余差异及验收条件见[修复记录](../process/swt-native-er-cleanup-20261103.md)。 |

程序读取归档时应以文件内容识别格式。两个商务厅批次中扩展名为 `.png` 的十张截图保存的是 JPEG 字节，按原文件名校验摘要。龙芯批次的 `evidence/sqlite-results.json` 使用 GB18030 编码。
