# Git 配置归档改为原生 ID 文件名

日期：2026-11-04。代码基线：`84bd6fb53`。现行规则见[项目归档格式](../Description/archive-format.md)。

用户要求简化 `.locode/config` 中的双 SHA256 文件名，直接使用对象原生 ID。本轮修改归档采集路径及相应测试、夹具和文档；对象身份、正文、摘要校验和恢复写入边界保持原有合同。

**本轮实现与验证完成。最终提交 `faa4b573` 中 157 个配置文件均采用原生 ID／复合目录路径，角色授权位于独立的 `role-power` 目录；548 份定义正文和工作区保持，Git 保存及远端核验均成功。**

## 1. 路径规则

原路径形如 `<对象身份 SHA256>-<状态与版本 SHA256>.json`，其中配置对象实际均为 `CURRENT/null`。新采集的配置文件去掉两段摘要和状态后缀：

| 配置对象 | `.locode/config/` 下的路径 |
| --- | --- |
| 模块、数据权限、角色定义 | `module/<moduleId>.json`、`data-scope/<optScopeCode>.json`、`role/<roleCode>.json` |
| 角色授权 | `role-power/<roleCode>/<optApiId>.json` |
| 流程角色、组织、阶段、变量 | `flow-role/<moduleId>/<roleCode>.json`、`flow-organize/<moduleId>/<roleCode>.json`、`flow-stage/<moduleId>/<stageCode>.json`、`flow-variable/<moduleId>/<varName>.json` |
| 国际化、资源绑定 | `i18n/<applicationId>/<msgKey>.json`、`resource-binding/<applicationId>/<resourceId>.json` |

复合主键不存在单独的全局 ID，因此按完整父子键分目录，避免不同模块的同名角色、阶段或变量覆盖。角色定义和角色授权分别使用 `role` 与 `role-power` 目录；复查发现若授权也放在 `role` 下，合法角色 ID `r` 的定义文件 `role/r.json` 会与另一角色 ID `r.json` 的授权目录冲突，因此最终规则分开这两个路径空间。授权对象在 manifest 中仍使用 `kind=role` 及完整 `roleCode + optApiId` 主键，不增加对象类型或文件名兼容分支。manifest 不从文件名反解对象身份。

正常 ID 原样使用。实际测试项目的模块和资源 ID 含冒号，例如 `TestOnt01:H2`，在 Windows 文件名中必须转义为 `TestOnt01%3AH2`。实现仅转义跨平台路径中不能直接使用的字符、末尾空格/点及保留段，同时转义 `%`，使原生 `a:b` 与 `a%3Ab` 分别形成 `a%3Ab` 和 `a%253Ab`，不会合并。普通中文、字母数字和安全标点保留。现有路径越界与大小写折叠碰撞校验继续有效，不静默覆盖文件。

## 2. 读取与夹具整理

读取、导入和恢复原本就按 manifest 的 `locations.path/pointer` 读取正文，并核对原生主键；本轮没有增加旧文件名读取、转换或双路径兼容分支。既有双摘要归档仍由同一套 manifest 读取规则正常定位，不重写历史 Git 提交。

移除 `ProjectArchiveIO.CONTEXT_FILES` 对 `modules.json`、`permissions.json` 等旧配置聚合文件的无归属特许，仅保留工作区、应用和节点三个系统上下文文件。配置正文必须由 manifest 中的对象定义定位。

FULL/PARTIAL 自动化夹具同步拆为按原生 ID 命名的单对象 JSON，并更新正文位置、覆盖清单、文件长度/SHA256 和包摘要。原权限聚合文件中的两行补成独立 `roleCode + optApiId` 对象，按当前原生字段将 `optType` 改为 `powerType`，对应依赖指向各自授权对象；不保留旧字段回退。

## 3. 验证记录

| 检查 | 本轮状态 |
| --- | --- |
| `validate-s01-contracts.mjs` | 73 项正向、103 项拒绝断言通过；覆盖新配置路径、独立正文归属和旧聚合文件不再享有特许 |
| 最终 Maven 全批定向测试 | `role-power` 调整后的独立输出目录单次执行成功：12 类、198 项，195 项通过、3 项跳过，失败 0、错误 0；`ProjectSnapshotManagerTest` 26 项，含 4 项新增回归 |
| 最终后台构建、重启与工作区 | core 安装、API 打包成功；按原启动参数重启，5173 代理的认证 Git 状态读取成功，刷新浏览器自动恢复登录，已有提交历史正常读取 |
| 最终实际冻结快照计划 | 157 个配置文件全部为原生 ID／复合目录路径，无双摘要文件名，`role-power` 路径断言通过；与父提交 `6865a96f` 的 548 份定义正文全部相同 |
| 首次运行后台实际 Git 保存 | `SUCCEEDED/COMPLETED`，新开发提交 `6865a96f2e36b26426c1e4cc86acdd077cedbe8b`，`REMOTE_VERIFIED`、`remoteVerified=true`；角色授权路径复查调整之前的证据 |
| 最终角色授权路径运行保存 | `SUCCEEDED/COMPLETED`，新提交 `faa4b5734eba37c861516a51b882e1723ffd794a`；`REMOTE_VERIFIED`、`remoteVerified=true` |

首次 Maven 运行读取到生成目录中残留的旧夹具文件，触发 `extra_entry`。Maven 复制测试资源不会自动移除源目录已经删除的文件，该结果属于本轮测试输出残留，不登记为产品恢复故障。清理生成目录被自动审批以策略限制拒绝后，改用独立临时 POM 和新的输出目录重新编译、测试，保留旧输出而不绕过删除限制。Node 合同脚本直接读取源码夹具，其通过结果不代替 Java 读取器或运行后台验证。

最终测试以 `config-id-naming-final-tests-20261104.log` 及独立 `config-id-naming-20261104/final-target/surefire-reports` 为准：一次运行覆盖 12 类、198 项，其中 195 项实际通过、3 项跳过，失败和错误均为 0。角色授权路径调整前曾分 7 类、134 项和 5 类、64 项验证，分别记录在 `config-id-naming-tests-isolated-20261104.log` 和 `config-id-naming-dependent-tests-20261104.log`；这两个批次仅保留为过程，不与最终运行重复累计。

已逐项读取最终 Surefire XML：`ProjectArchiveIOTest.rootItselfBeingASymbolicLinkIsStillRejected`、`ProjectVersionArtifactManagerTest.symlinkInsideStorageTreeIsRejected` 和 `ProjectVersionArtifactManagerTest.repoDirReachedThroughSymbolicLinkIsAccepted`，均因当前 Windows 账户缺少创建符号链接的特权而跳过，原因为“客户端没有所需的特权”。这 3 项不计为通过。

## 4. 最终实际保存与独立读回

运行验证使用已获授权的 `TestOnt01` 测试项目。角色授权路径最终独立为 `role-power` 后，重新构建、重启后台并从实际应用创建冻结计划；157 个配置文件路径符合最终规则，548 份定义正文与父提交一致。用户示例为 `.locode/config/data-scope/ylWf-lJcQG6kV33VfLiGHQ.json`。

最终操作 `JsxOYFaEQcu3minP4e-STg` 返回 `SUCCEEDED/COMPLETED`，新开发提交为 `faa4b5734eba37c861516a51b882e1723ffd794a`，父提交为 `6865a96f2e36b26426c1e4cc86acdd077cedbe8b`；远端结果为 `REMOTE_VERIFIED`、`remoteVerified=true`。独立读回确认 157 个配置路径与冻结计划相同、归档摘要匹配、保存前后工作区完全一致，548 份定义正文无变化。

这次最终运行的证据为本机 `config-id-naming-20261104/final-live/live-plan-verification.json` 和 `final-live/live-final-verification.json`。本轮只追加 Git 提交，没有回写历史提交或生成一份新的业务草稿。

此前首次原生 ID 保存操作 `HvZnQoSgQTewFbZf0OPtdg` 同样成功并完成远端核验，生成 `6865a96f2e36b26426c1e4cc86acdd077cedbe8b`，父提交为测试开始时的 `36f6f3e586bf985543c3c61b26600aeaa9adca21`，项目修订 326、代数 7。该窗口发生在 `role-power` 路径复查前，仅保留为过程：正常 HTTP 文件读取入口可分别取得旧提交 `36f6f3e5` 的长文件名和 `6865a96f` 的短文件名，示例正文逐字节相同、原生 ID 正确，证明通用 manifest 读取机制能够定位已有长路径。

首次窗口证据仍保存在 `config-id-naming-20261104/live-plan-verification.json`、`live-final-verification.json` 和 `live-old-new-readback.json`，不替代上述最终 `final-live` 结果。文档不存放认证信息或整份业务正文。

本轮结果与同日此前的[保存恢复验收](git-version-acceptance-2026-11-04.md)、[破坏后恢复验收](git-destructive-restore-2026-11-04.md)分别记录，不将那些成功回执计作新路径实现的运行验证。
