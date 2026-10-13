# F02 油料仓库需求原生草案保存（2026-10-13）

已通过正式 stdio 单件 stage/commit 将未批准草案保存为新 requirement 文档。独立本地复核 43/43 通过；原提交证据 60/60。此处仅闭合草案持久化，不代表 F02 或 B15 全部通过。

- 应用/身份：TestOnt01 / Toftxj8v，真实 UserD / Uuxbgvbt；模块 B15UserD20261010Module。
- 文档：`7054182bb8504ec380cae5473a2f7cf3`，路径 `/B15_20261010_UserD/B15_20261013_F02_oil_requirements_review_draft.md`，父目录 `f2bd609224f34db79f0270488a1f47b9`。
- 原 stage：`locode-stage-mv63eu7r-b4758c8ab6e258`；一次 commit，`completed` / `replayed=false`，0重试、0补跑、0发布。
- workspace 1146→1147，应用 projectRevision 119→120，generation=1。
- 原生 draft 与独立 file_read 的完整 source 均与冻结候选 58069 字节严格相等，SHA-256 `f1a3e69405b3e8ae80b583b09555eef1e8247e6a9a3be5ea728cb652cc04246b`。
- 27个 OW-REQ、5个 OW-NFR 全部32项保留，checks全部空，保持未验；未登记任务、未形成业务批准或实施证明。
- 完整原生目录只新增这一个裸名称 md leaf，既有154个节点逐字段不变；原三旧MD、F05计划和独立16REQ source完整正文/原生draft均不变。
- 完整文档目录只新增此docId；未选非workspace行不变。workspace管理文档的 `docSummary`、`lastUpdateTime` 随目录版本维护更新，未将其误称所有目录行字节不变。

历史第一版的原生名称/扩展假设、v2默认应用配置假设、v3新会话未读取Skill的失败材料完整保留。v4在每个新会话通过真实 `skill_read` 读取 Locode 与需求 Skill 后执行；完整公共Skill回执在原始报告中供审阅。本次独立复核只读这些本地材料，0新增平台/模型/恢复请求。

原始证据：[commit-v4](f02-native-requirement-save-commit-v4-20261013.json)，SHA-256 `46f947de183b51da10c1732c723144ec1eaf76f39db8d90ae60ff310ab2bd8ed`；独立复核：[audit](f02-native-requirement-save-independent-audit-20261013.json)。有限助手白名单只包含v1/v2/v3/v4源码、seal、checker/result共16件；batch5已有7份候选仅引用哈希。执行助手仍需逐模式审核，不能据归档自动重放。

随后通过普通 IDE 刷新、已保存 token 恢复登录及文件树打开新文档：唯一匹配 textarea 的完整正文与58069字节候选一致，同步状态可见，未点击保存按钮或发送模型消息。[Browser记录](f02-native-requirement-browser-20261013.json) SHA-256 `e84c4283b8758b06673ed8cd3732be7e096947996fb124e0218d49f81a8a6728`，截图为 [PNG](f02-native-requirement-browser-20261013.png)。该记录没有捕获全量网络写入，`fullNetworkZeroWritesProved=false`；本次本地归档与复核没有另行调用平台。

需求仍是评审草案：21个问题与8项blocker随冻结全文保留；PDF实际完整工具读取范围、规则裁决、领域研究、实现与业务验收继续按原计划补齐。旧F05/F09固定5target/16REQ分母保持，本轮没有接管其需求源。
