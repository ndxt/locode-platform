# Git、导出与导入的紧凑归档目录

日期：2026-11-04。代码基线：`5725b7da5`。现行合同见[项目归档格式](../Description/archive-format.md)。

本轮根据用户要求，进一步简化此前按对象 ID 分散保存的 `.locode/` 内容。角色改为每角色两个固定文件；列表配置按类型或模块聚合；资源描述合并为固定文件；表设计保留草稿与正式结构目录，文件名直接使用表 ID。无旧路径别名、自动转换或历史格式回退。

## 1. 最终目录约定

```text
.locode/
  application.json
  workspace.json
  workspace-nodes.json
  config/
    modules.json
    data-scope.json
    i18n.json
    resource-binding.json
    role/<roleCode>/
      roleinfo.json
      rolepower.json
    flow-role/<moduleId>.json
    flow-organize/<moduleId>.json
    flow-stage/<moduleId>.json
    flow-variable/<moduleId>.json
  resources/
    services.json
    dictionaries/<catalogCode>.json
    rules.json
    formulas.json
  design/
    tables/draft/<tableId>.json
    tables/metadata/<tableId>.json
    relations.json
  ontology/<ontologyId>/<state>/<version>.json
  orphans/<kind>/<id>.json
```

本体及业务备用定义仍区分真实状态和版本；无版本时将状态直接用作文件名，不用可与真实版本冲突的占位值。业务工作区的真实目录结构保持。路径编码沿用必要的跨平台非法字符转义，原生 ID 不变。

分类按后台真实字段和原生结构固定：数据服务实体虽有 `extProps` 长文本，实际归档白名单不包含它；规则公式字段为 `varchar(1000)`、参数说明 `varchar(2000)`，角色公式为 `varchar(500)`，关系明细为 `varchar(2000)`，故这些实际小记录保留列表。字典 BODY 含全部 `dataDictionaries` 子表行，改为每 `catalogCode` 一个文件；表设计、metadata、本体及业务定义继续单对象文件。依据见当前[归档格式](../Description/archive-format.md)中的采集器、实体和建表定义链接，不按某一条记录当时长度动态改变目录。

`roleinfo.json` 是原生角色对象，`rolepower.json` 是权限数组。没有权限时写 `[]`；原生基本信息缺失时只写 `null` 标记，不造角色对象。两个特殊空文件分别需要同角色的真实基本信息或权限 BODY 证明。其他空类型列表不生成文件。

## 2. 读取、选择与边界

聚合只调整物理文件布局。manifest 仍为每条配置和权限保留独立原生主键、对象身份和定义，通过 `/0` 等 JSON Pointer 定位完整行；每行只能有一个 BODY 归属，不允许藏入未声明记录。按完整原生主键稳定排列聚合行，对象内部业务数组不重排。

选择性导出先做对象选择，再重新组成列表和指针；导入与恢复仍通过统一读取器逐条解码，不能因一个对象被选中而复制整份共享列表。单文档 Git 提交仍只作用于独立 page/api/flow/document 正文。发布恢复中的内部 `.locode/restore/` 证据包不是对外目录；实际恢复后的 Git 快照由正式采集器重新生成。

FULL/PARTIAL 夹具同步调整文件、locations/pointers、文件长度、SHA256 和包摘要。原生 BODY、对象键、依赖及业务状态保持。FULL 中的模块和权限从分散文件合并为列表；PARTIAL 的模块数组只含实际选中的 `business`，指针重建为 `/0`。

## 3. 验证记录

| 验证层 | 当前有效结果 |
| --- | --- |
| `validate-s01-contracts.mjs` | 77 项正向、108 项拒绝断言通过 |
| Maven 定向测试 | 合并各类最后一次有效结果：14 类、242 项，239 项通过、3 项跳过，0 失败、0 错误 |
| 前端定向测试 | `project-version-diagnostics` 12 项，加 `project-import-session`、`project-version-tab-lifecycle` 两文件最终 47 项，合计 59 项通过 |
| 部署构建 | 首轮 core 安装、后台 API 打包及 ER 自动文件名修复后的两项构建均成功；最终本体 typed-source 引用修复已部署，当前后台 PID 为 16604。构建不计入测试通过数 |

合同脚本新增检查覆盖紧凑列表、模块裁剪、字典大结构单文件、角色两个固定文件、空权限与缺角色标记、未声明数组行、重复行归属、行内字段错误指针及无真实角色的孤立空文件。该脚本仅证明 schema、夹具和合同向量，不代替 Java 或实际运行结果。

首次 Maven 执行共 205 项，其中 `ProjectSnapshotManagerTest.compactSystemLayoutRoundTripsDraftAndReleaseBodiesThroughManifestPointers` 与 `reorderedSourceRowsProduceIdenticalSystemFilesAndPreserveNestedBusinessArrayOrder` 两处测试仍以字典聚合列表路径读取，产生 `NullPointerException`。纠正为最终字典单对象路径后，仅重跑 `ProjectSnapshotManagerTest`，30 项全部通过。该阶段 12 类有效结果为 202 通过、3 跳过，采用其他 11 类首次有效结果与该类最后一次结果合并，不把首次错误算作通过，也不把重跑的 30 项重复累计。

实际模块导入补充发现 ER 自动文件名需要转义后，新增执行 `ProjectImportErPreparationManagerTest`，4 项全部通过。该类未包含在原 12 类中，该阶段有效结果为 13 类、209 项：206 通过、3 跳过。日志为 `import-er-name-tests.log`；检查同时覆盖含冒号的资源 ID 与字面百分号编码形式，自动文件名区分二者，正文 `resourceId` 保持原值。

本体 typed source 引用提取修复后，另执行 `ProjectImportReferenceManagerTest`，33 项全部通过，最终有效合计为 14 类、242 项：239 通过、3 跳过。`ProjectSnapshotManagerTest` 因本体依赖合同调整相应断言后重跑 30 项全部通过，只替换该类有效结果，不重复累计。日志分别为 `import-ontology-final-tests.log` 与 `import-ontology-snapshot-tests.log`。前端导入会话与版本页签生命周期两个测试文件先有 46 项通过；随后补充重新预检后的 CAS 修订号回归，最终重跑 47 项全部通过，替换此前 46 项结果，加诊断展示 12 项为 59 项，不重复累计。最终前端日志为 `import-session-replan-final.log`。

三个跳过分别是 `ProjectArchiveIOTest.rootItselfBeingASymbolicLinkIsStillRejected`、`ProjectVersionArtifactManagerTest.symlinkInsideStorageTreeIsRejected`、`ProjectVersionArtifactManagerTest.repoDirReachedThroughSymbolicLinkIsAccepted`，原因均为 Windows 当前环境缺少创建符号链接的权限，不计为通过。日志为本机 `D:/projects/RunData/locodeHome/temp/compact-archive-20261104/tests.log`、`snapshot-tests.log`，有效 XML 位于该目录的 `target/surefire-reports`；首轮构建日志为 `core-build.log` 与 `backend-build.log`，ER 文件名修复后的日志为 `core-import-fix-build.log`、`backend-import-fix-build.log`，两者均为 `BUILD SUCCESS`。

## 4. 四项界面验收

用户指定 `TestOnt02` 及新远程仓库作为本轮验收目标。该项目已有考勤应用内容，本轮开始时 Git 仓库为空；界面已完成远程配置并检测可读。跨项目导入使用 `TestOnt01` 导出的选定模块作为来源，目标为 `TestOnt02`，不将两个项目的身份、Git 记录或导入映射混同。

| 用户要求的验收项 | 当前状态与范围 |
| --- | --- |
| Git 保存 | 通过；115 份定义、45 个正文文件，首次开发提交 `8ffff87f3206f37936c1f2cd96308f6fceef28f0`，`REMOTE_VERIFIED`，保存前后工作区一致 |
| 版本与发布 | 通过；真实已发布内容生成 `Vqa-compact-20261104`，112 份定义、42 个正文文件，正式提交 `241f5c82e0e9b8d014cd8f8e88af160c8c0e6b3d`，`REMOTE_VERIFIED` |
| 导出应用 | 通过；CURRENT 与 RELEASE 下载包均为 112 份定义、42 个正文文件，清单、文件摘要、BODY 定位及当前布局均校验通过 |
| 导入模块 | 通过；首轮 34 份定义的全模块导入与 12 项领域发布完成，本体专项更新后 11 处数据库和 11 处表引用均转换正确，其他 13 个业务文件及来源工作区保持 |

Git 保存操作 `aodLbtb6RFqhFrSA-VCI-A` 已独立读取为 `SUCCEEDED/COMPLETED`，`remoteVerified=true`；这是目标空仓库的首次提交，父提交为 null，不能将其当作与旧基线正文相等的证明。`TestOnt02/verify-git.json` 记录布局校验和 `workspaceUnchanged=true`：6 个配置文件包含两套角色 `roleinfo.json`／`rolepower.json`，资源描述使用单一 `services.json`。

发布操作 `BwPJIP_fRJewqtpKFZYPaA` 为 `SUCCEEDED/COMPLETED`，版本 ID 为 `F1H5p7dRSl6K3LremrtKAA`，`remoteVerified=true`。`TestOnt02/verify-release.json` 与独立版本/操作回执记录 tag、commit、112 份定义和当前布局。保存草稿的 115 份定义与正式版本的 112 份定义分别按 DRAFT 与 RELEASE 合同核验，不要求两个不同来源的计数相等。

导出应用的 `TestOnt02/current-export.zip` 为 FULL DRAFT，`release-export.zip` 为 FULL RELEASE；后者 contentDigest 与已发布版本一致。独立核验文件分别是 `inspect-zip-363e5601d078.json`、`inspect-zip-54135c91d7e6.json`。CURRENT 交换内容按现行结构来源合同输出，不把 Git DRAFT 的原始表设计采集数量套用于 CURRENT 导出。界面证据包括 `git-config.jpg`、`git-save-completed.jpg`、`release-completed.jpg` 和 `current-export.jpg`。

模块来源包 `TestOnt01/module-export.zip` 是 PARTIAL DRAFT，34 份定义、21 个正文文件；`TestOnt01/inspect-zip-ba9734e91f18.json` 已确认 `config/flow-role/9608a7606877b2452a1cdc.json` 为按模块聚合的流程角色文件，模块及资源绑定分别使用固定列表文件。

本次模块包没有源 ER 文档，目标系统准备为表结构自动补建 ER 文件时，将数据库资源 ID `TestOnt02:H2` 原样作为文件名，因冒号触发合法文件名校验而失败。这是自动文件名生成的实际缺陷，不是历史归档兼容或旧数据格式问题。最小修复为自动 `docName` 复用 `ProjectArchiveLayout.idPath`；`TestOnt02:H2` 与字面 `TestOnt02%3AH2` 分别形成不同的合法名称，BODY 中的 `resourceId` 不转换。4 项定向测试及修复后的构建通过，实际会话已能继续完成设计与内容阶段。

首轮目标会话 `k1GeGZu7QuWADSvf3_E5ZA` 已为 `COMPLETED`，内容操作为 `sYSyklU6TD-LG9N2_QwRlw`，31 新增、1 复用、0 跳过。独立读回的 14 个业务文件均可读取，页面、API 与流程的 12 项领域发布全部成功；来源 `TestOnt01` 工作区保持不变。原有 `LEAVE_APPROVAL_RECORD`、`LEAVE_REQUEST`、`LEAVE_FLOW_OPERATION` 三表的已核对结构保持，新增 `VE_20260928_REQUEST` 的 11 列与来源、目标 metadata 和真实物理列一致。会话结构核验仍标为 `PARTIALLY_VERIFIED`，未验证 check constraints、触发器和业务运行行为，因此不扩张为这些范围均已通过。证据为 `TestOnt02/verify-import.json`，截图为 `module-import-completed.jpg`、`module-import-publication-completed.jpg`。

首轮 `COMPLETED` 后的逐条检查发现，导入的 ontology 草稿有 11 处 `serviceId` 仍指向来源库。最终修复定位到 `ProjectSnapshotReferences` 未识别本体的 typed source 路径，只补足这些真实身份引用的提取；`ProjectImportReferenceManagerImpl` 无最终差异，保留未绑定辅助文档原有的 WARN 语义，不把普通正文变成强制绑定门禁。同一 ZIP 的专项新会话 `JSByIVjpQqW-GX2FjVA8xA` 只选择“器材领用本体”，临时修改目标说明后走正常 UPDATE 路径，最终为 `COMPLETED`，内容操作 `iVpTuu6NS2OLiiBvMjZ8xA` 返回 0 新增、2 更新、3 复用、0 跳过。独立读回确认 14 个业务文件均可读取，11 处数据库引用均为目标 `TestOnt02:H2`、11 处表引用均为目标表 ID，说明恢复为来源内容，其他 13 个业务文件及来源工作区保持不变。证据为 `TestOnt02/ontology-JSByIVjpQqW-GX2FjVA8xA/verify-ontology.json`，截图为 `ontology-import-completed.jpg`。该复验是首轮全模块导入之后的本体引用专项更新，没有重复 API/page/flow 整包导入，不称作第二轮全包导入。

界面同时发现“打开表结构文件”仍调用旧 `file.openSchema` 入口，未打开页签。已改为 `tab.open`，真实界面复验可打开 ER 文件，证据为 `TestOnt02/import-er-navigation-fixed.jpg`。专项更新又复现重新预检后的 CAS stale：`importPlan` 即使返回阻塞结果也会增加 `sessionRevision`，前端随后保存确认项却仍用旧修订号。修复为每次重新预检后读取当前会话，再进行后续确认，没有放宽工作区 generation/revision 校验；真实界面“全选→重新预检→执行内容导入”通过，47 项前端回归也通过。

过程中有两次写入完成后弹窗仍停留，刷新并读回持久完成状态后继续。现有回归未复现取消按钮无效，因此没有添加猜测性生产修复；上述可复现的 CAS stale 单独修复。最后一次专项内容导入和 Git 保存的弹窗均自动正常关闭，不能将这两次成功扩大为早先弹窗现象的确定根因已经消除。

全部修正完成后再次从界面保存当前草稿，操作 `OJCmpN3uQQ2PUQ8Phyorvw` 为 `SUCCEEDED/COMPLETED`，`remoteVerified=true`，生成开发提交 `c221b8a971cd3e9bdac3e8c2ab329a62a6399910`。最终 FULL DRAFT 归档包含 152 份定义、63 个正文文件，7 个配置文件及 45 项布局定义检查通过，包含按目标模块 ID 聚合的 `flow-role` 文件。证据为 `TestOnt02/verify-final-git.json`。

## 5. 补充 Git 与正式版本恢复验收

导入模块及领域发布后，曾选最初开发提交 `8ffff87f` 预览全量恢复；该版本不含新增模块，恢复会删除已存在正式定义的模块，因此被正常的 `MODULE_HAS_FORMAL_DEFINITION` 保护拒绝，未执行写入。随后改用包含导入模块的有效基线 `0015193257ce7a37398034e0fc5bd3f784e633aa`，不绕过正式定义保护。

Git 开发恢复已通过：临时修改角色 `R40cv1d7c5` 名称后，操作 `dEbUAUb2SvePkUPBTmy_2w` 从上述基线恢复，返回 `SUCCEEDED/COMPLETED`，生成开发提交 `9159562dbb44fa39bba82a265546b952faa07b33`，`REMOTE_VERIFIED`。回执为 0 新增、1 更新、0 删除、142 复用；正常 GET 独立读回角色名为“考勤角色”。完整独立核对确认配置与来源一致、148 份定义的 GET 可见字段无差异、58 个工作区节点一致，正式分支和 tag refs 不变。页面需刷新配置缓存后读取数据库原值，不能把旧界面缓存当作恢复失败。证据为 `TestOnt02/verify-restore-git.json`、`restore-git-operation.json`、`restore-git-role.json`、`restore-git-readback.log`，截图为 `restore-role-modified.jpg`、`git-restore-completed.jpg`。

正式版本恢复已完成在线核对：来源为包含导入模块的 tag `Vqa-compact-import-20261104`（发布操作 `G5ixIbZnTcO9N9Z7fWGLXQ`），固定来源 commit 为 `31f578425667b3ef8a99a3f3fb90b68d665a6cfe`。恢复操作 `vOA59cBqQVaUGwpG0RNugg` 返回 `SUCCEEDED/COMPLETED`，在开发 HEAD `9159562dbb44fa39bba82a265546b952faa07b33` 后新增提交 `6c945eb5b5cee76082e76e6dfbcfdbac88caebcb`，`REMOTE_VERIFIED`；回执为 2 新增、41 更新、0 删除、102 复用。

独立读回确认角色原名恢复，38 项配置在排除审计字段后均与来源一致，正式分支和 tag refs 完全不变，59 个工作区节点与恢复归档一致。恢复归档共 148 份定义，正常 GET 可见字段均无差异；未提供直接 GET 的两类记录及视图不返回的字段另由 Git／工作区证据核对，不能将可见字段检查扩大为所有字段的直接 GET 证明。正式定义到草稿的离线精确投影也已通过：17 份 API、12 份页面、4 份流程定义符合预期，4 份 metadata 派生表设计的 53 个列定义无差异；流程节点与流转按保留图位置对齐，草稿状态及原生图引用一致。证据为 `TestOnt02/verify-restore-release.json`、`restore-release-projection.json`，截图为 `release-restore-completed.jpg`。

以上本机证据根目录为 `D:/projects/RunData/locodeHome/temp/compact-archive-20261104`。四项界面验收及开发、正式版本两种恢复均已在上述范围通过，保留物理库核验、GET 可见字段和弹窗现象的明确限制。自动化测试与构建不能替代这些实际操作和独立读回；此前的[原生 ID 命名验收](git-config-id-paths-2026-11-04.md)不作为本轮聚合布局或 `TestOnt02` 操作的成功证据。

## 6. 器材领用模块复用业务验收（2026-11-12）

11 月 12 日在同一部署的“测试与演示”租户（`Toftxj8v`）验收了 11 月 4 日已导入的模块。源为 `TestOnt01` 的“VE_20260928器材领用评测”（`9608a7606877b2452a1cdc`），目标为 `TestOnt02` 的 `rIAE9ZwyRiexp_qeP5TOXA`。对照原导入回执和现行正式定义后，直接使用目标应用的“创建领用申请”和“我的领用申请列表”两个已发布 Gateway。每个 API 的草稿摘要均与其正式摘要一致。

| 核对项 | 独立证据 |
| --- | --- |
| 目标业务授权 | 普通申请人 UserA（`Urlk7ejo`）原来只能访问 TestOnt01 和 TestDB，调用目标列表返回业务码 403。通过设计器新建目标项目业务角色 `Rp2reuse11`，只授权下述两个 API，并通过正常用户角色管理将其指派给 UserA。重新登录后应用列表包含 TestOnt02，按标记查本人的申请为 0 条。 |
| 办一张草稿 | 15:20:32 经 `POST /dde/run/qZzams5mRI-prRaFtTMAQA` 提交 1 次，物品标记为 `P2-20261112-复用验收`，数量 1。返回业务码 0、主键 `b08416c440c540aea1dcb20f4d8fc143`、单号 `AI_TEST_a3d9c9bdfbdd4ca59a618b3226c9ea1e`、申请人 `Urlk7ejo`、状态 `draft`。 |
| 本人与两端读回 | 使用同一申请人调用 `GET /dde/run/p-bOT6mwQWqx1fi_ro9htQ`，按物品标记检得同主键、同单号的 1 张草稿。另经独立表数据入口查两个项目的 `VE_20260928_REQUEST`，目标表 `4M1-9s4HY3vsWxRVP9eQRw` 同标记从 0 到 1 条，源表 `4_yRNFbJQGeJWUrkck-lrw` 两次均为 0 条。目标测试单保留。 |
| 权限收尾 | 撤销两项授权、解除 UserA 绑定后删除临时角色。独立读回确认项目恢复原有 3 个角色，匿名、公共、考勤角色的授权指纹分别与验收前相同。UserA 重新登录后恢复原应用与角色清单，目标列表再次返回业务码 403。再次按标记查源表为 0 条、目标表为同一条。 |

本次通过范围为同环境跨项目复用后，普通申请人通过正式业务接口建草稿并查回。实际复用需要在目标项目配置申请人的业务授权。本次没有重新导入、重新发布或变更库表。页面交互、提交审批、跨环境部署、APP-08 未选内容与正式/运行态保护全矩阵、APP-11 导入工作台全交互仍按各自的验收范围跟踪。
