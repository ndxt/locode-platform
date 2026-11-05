# 应用与版本验证

> 过程记录：本文件按日期保留测试、部署与验收窗口，包含当时的规则、计划状态和现场证据，不作为当前规范或其他窗口的验收结论。现行验证方法见 [应用与版本验证指南](../Description/testing.md)，业务边界见 [工作区与模块交换](../Description/workspace-exchange.md)。以下记录按原时间语境保留。

## 2026-11-05 提交备注与共享 Git 操作

在 TestOnt02 的控制台打开单文件“创建版本”，确认默认备注使用文档的原生 ID。修改后取消，再次打开时恢复默认值；确认自定义备注后，开发分支产生提交 `6338d97a55`（“界面验收：单文件自定义提交备注”）。

将测试文档还原至验收前的正文，核对内容摘要一致。通过项目“预览并保存到 Git”填写另一条说明并确认，开发分支产生提交 `540f34b049`（“界面验收：确认保存说明并还原测试草稿”）。取消预览没有新增提交。两个页面都能从卡片标题打开 Git 配置和手动同步预览；预览显示本地、远程开发分支一致。本轮未创建新的发布或标签。

工作台、单文件面板、Git 配置和宿主绑定的 5 个测试文件共 164 项通过，覆盖未启用远程时禁止同步、修改配置后两个按钮更新、取消后迟到的预览不会替换新计划，以及未知回执重试沿用原备注。应用设置插件和编辑器宿主通过类型检查。

## 2026-11-05 Git保存与版本发布成功提示

无异常的成功 SNAPSHOT/RELEASE 按操作类型显示“保存成功”或“版本发布成功”，只保留完成动作，操作 ID 及已有统计放入默认折叠的详情。Git 保存与版本发布页面正常顶部显示刷新及默认折叠的异常处理，展开可核对/重载，保留其他编辑页上下文异常的处理出口；本页出错或存在待处理原操作时直接显示按钮。导出、导入页面顶部入口及恢复、导入和异常状态的原保护保持。本轮仅调整前端呈现，未改后端操作合同。

TestOnt02 的 Computer-use 成功卡验证已完成：载入已有 `qa-notes-20261105` 发布回执 `Wbi9Ca6OS4CXfTAeQVdztA`，确认显示版本发布成功，默认不显示 ID、核对或重载，展开详情可读 ID，完成后关闭。随后新 Git 保存操作 `XS2J28sGQEWCLq9SAWlY3w` 成功，152 对象、61 文件；成功卡符合相同简化规则，展开详情及完成关闭均正常。截图位于 `D:/projects/RunData/locodeHome/temp/ontology-import-20261105/compact-release-success.jpg`、同目录 `compact-release-details.jpg`、`compact-save-success.jpg`。本轮现场验证范围为成功卡展示与交互，没有重新发布，也不计恢复或远端独立核验。

随后用 Computer-use 展开正常页面的“异常处理”，确认核对服务器原操作、重新加载工作区两个按钮可见；仅展开，未调用这两个操作。截图为同目录 `compact-recovery-expanded.jpg`。

最终验证：`pnpm --filter @shenbi/preview test src/project-version-workbench.test.tsx` 64/64 通过（10:58:43 开始，80.07 秒）；`pnpm --filter @shenbi/editor-plugin-app-settings type-check`、相关前端文件 Prettier 检查均通过。回归中已更新折叠展示断言，并修正弹窗动画及异常状态切换后按钮引用的等待，保留原业务保护断言。

## 2026-11-05 发布预览填写版本号与说明

版本号和发布说明统一放入发布预览对话框：先填写，再在同窗预览内容，确认后使用冻结计划发布。修改任一字段清除旧预览，需重新预览；忙时禁止编辑/取消，作用域切换丢弃迟到结果。成功列表显示后端记录的说明。复用已有 releasePlan.note、发布和列表接口，未改后端或增加兼容逻辑。

`pnpm --filter @shenbi/preview test src/project-version-workbench.test.tsx` 最终57项全部通过，10:32:59开始、92.82秒完成；app-settings type-check、4个前端文件的Prettier检查及diff检查通过。ESLint现有配置只覆盖js/ts，两份tsx被ignored，不计lint通过，本轮未扩改配置。本轮仅前端表单变化，未重新执行历史全量或后端测试，不重复累计旧回归数量。

TestOnt02 已通过 Computer-use 创建 `qa-notes-20261105`：先填一行说明并预览，再改为两行，旧计数和确认发布入口随即消失；重新预览后发布成功，版本列表显示最终说明。操作 `Wbi9Ca6OS4CXfTAeQVdztA`，发布时间10:33:38，148对象、61文件。截图位于 `D:/projects/RunData/locodeHome/temp/ontology-import-20261105/release-notes-preview.jpg` 和同目录 `release-notes-success.jpg`。

独立只读核对确认版本 `JfSfaBvYTiSD55gPk-VuQw` 为 RELEASED，操作为 SUCCEEDED/COMPLETED。数据库 NOTE_INFO 与冻结输入 note 逐字保留最终两行说明；Git注释Tag包含相同两行及标准 `Locode-Operation` footer，Tag对象和commit与checkpoint一致；`remoteVerified=true`、`syncStatus=REMOTE_VERIFIED`。证据为上述目录中的 `release-notes-readback.json`。发布预览输入、修改后重新预览、持久说明和Tag注释的本轮验收通过。

## 2026-11-05 TestOnt02 远程Git验收

本轮远程自动推送验收已通过：平台 Git 保存推动 development，版本发布推动 release 并创建新 Tag，均有 UI 回执、持久操作记录及独立 refs 回读。本节补充远程开关启用后的验证，不改变下方已完成的本地验收结论。

通过 UI 保留原远程 URL 和 Token，仅启用远程开关，配置为 `enabled=true`、`configRevision=3`；连接检查成功读取3条远端分支。首次保存操作 `0DkP8JV9TgOoI68xniTHOw` 因远端旧独立历史无法快进，停在 `NEEDS_REVIEW / LOCAL_COMMITTED`。已在 UI 停止续办为 `ABANDONED`，本地提交保留；此次拒绝不计推送成功，也未重放原操作。

用户明确批准仅重置远端两条测试分支，保留 main 和旧 Tag。测试准备使用原 hash 的 `force-with-lease` 与单次 atomic 推送，将 development 定位到 `db374c86f23b6a620491c043da7be74b5516c705`、release 定位到 `783226ff5cbc61b227a972b2e9e316594c067f67`；exit 0，回读正确，其他 refs 未变。这一步仅为测试环境准备，不计平台普通推送验收，不改变平台只允许同分支快进的规则。

| 平台普通操作 | UI 与独立回读结果 |
| --- | --- |
| Git 保存自动推送 development | 操作 `Nt9fHmZORIS9DaZoLaZ5OQ` 成功。草稿 `noChange=true`，未创建新提交；远端从准备基线 db374c86 快进至 `e8c3dc25f296aff2518f063c1c47a9a58b2df31f`，与本地一致，其他 refs 保持 |
| 版本发布自动推送 release | 操作 `JU4g-FxtQeCqUsYNSHe8dQ` 于10:19:56发布 `qa-remote-20261105`，148对象、61文件。远端 release 为 `d97d428f8472303e4b00ebf0e1432f3b60e39209`，直接父提交为准备基线783226ff，确认为正常快进；development 保持e8c3dc25 |
| 新 Tag 与保护范围 | `Vqa-remote-20261105` 的 Tag 对象为 `d2c53ba421bb4ea2ca3f985621d850ac245ec371`，peeled commit 为上述d97d428f；二者均与本地一致。main及旧 `Vqa-compact-20261104`、`Vqa-compact-import-20261104` 的原始和peeled refs全部不变 |

两次新操作的持久状态均为 `SUCCEEDED / COMPLETED`、`remoteVerified=true`、`syncStatus=REMOTE_VERIFIED`，无错误。发布归档仅含两组正式本体 `info_1/dependency_1`、`info_2/dependency_2`，依赖分别1行、33行，身份及版本匹配；definitionJson为对象，没有info_0或info顶层内嵌依赖。

证据目录为 `D:/projects/RunData/locodeHome/temp/ontology-import-20261105/remote-readback/`：`authorized-baseline-reset.json`、`after-reset.json` 记录测试准备；`after-save-success.json`、`save-success-operation.json`、`save-success-comparison.json` 与对应的三个 `release-success` 文件记录普通推送结果。截图为上级目录的 `remote-save-success.jpg`、`remote-release-success.jpg`。本轮没有修改平台代码或仓库保护配置；凭据未写入本记录。

## 2026-11-05 本体按来源归档与正式导入同步草稿

本轮按用户确认区分来源：Git DRAFT/CURRENT 仅保存原生本体根文档与分组的 `<docId>/info_0.json`，不查询正式本体或依赖；RELEASE 仅保存 `<ontologyId>/info_N.json` 和 `dependency_N.json`（N>0）。正式正文保持 JSONObject，info 顶层不嵌入依赖数组，没有旧布局兼容。

版本0导入只写文档草稿。正版本每本体选择来源最高N，转换目标身份和已声明外部引用，同事务覆盖目标模块根草稿、软删旧分组并同步工作区节点、删除目标同一本体≥N版本后写入N、全量替换当前依赖；目标低版本保留。复用已有根文档身份/名称，无根文档新建UUID32；受影响草稿纳入预检、覆盖确认与CAS。不调用本体发布、不自动递增版本；Git开发/发布版本恢复始终只写草稿。正版本导入要求正文对象、ontologyId/scope及已验证外部ID映射，不执行评审或业务发布检查；版本0辅助草稿继续允许业务未完成。现行规则见[本体操作说明](../../ontology/Description/operations.md)及[版本操作合同](../Description/operation-contract.md)。

| 验证 | 最终结果与范围 |
| --- | --- |
| JDK 17 后端定向回归 | 26类、424项：421通过，0失败/错误，3跳过。覆盖DRAFT/CURRENT与RELEASE采集隔离、原生JSON/配对文件/Git与ZIP往返、正式导入身份和引用映射、来源最高N与目标历史替换、根草稿及分组/节点同步、手工修改确认/CAS、事务失败回滚和重复导入，以及Git保存、版本、导出与恢复既有保护 |
| Node合同与夹具 | `node locode-platform-core/src/test/scripts/project-version/validate-s01-contracts.mjs`：81项正向、124项拒绝断言通过。FULL/PARTIAL使用info_0原生文档，新增RELEASE配对文件夹具；验证来源、路径、manifest角色、正文身份及摘要，不替代实际数据库和服务验收 |
| 前端面板 | 3 文件去重 105 项全部通过：最终 `project-version-workbench.test.tsx` 51 项，加未变更且此前通过的 `project-import-session.test.tsx` 46 项、`project-import-retention.test.tsx` 8 项。覆盖导入会话/预览/保留分类及新提示，以及原恢复跟踪、提交结果和计划/输入不一致保护；明确正式本体同时同步根草稿和正式内容 |
| 工作区缓存与版本绑定 | `workspace-project-generation` 和 `project-version-bindings` 两文件 85 项全部通过。覆盖完整工作区替换时移除已缓存的干净文件、真实 recovery 仍阻止替换、保留原恢复操作跟踪及错误本地化 |
| 前端类型检查 | `app-settings`、`locode-shell` 两包 type-check 均 exit 0；`git diff --check` 通过 |

后端完整轮次初有6个同源错误：读取原生Boolean删除标记时，字符串过滤遗漏目标草稿。修正过滤逻辑后定向重跑5类63项全部通过，未改测试绕过问题。按最终Surefire XML替换这5类旧报告，其他21类保留已有结果，合计上述424项，不累加复跑次数。最终独立核对XML为26类、424 tests、0 failures、0 errors、3 skipped。跳过均因当前Windows缺少创建符号链接权限：`ProjectArchiveIOTest.rootItselfBeingASymbolicLinkIsStillRejected`，以及 `ProjectVersionArtifactManagerTest.symlinkInsideStorageTreeIsRejected`、`repoDirReachedThroughSymbolicLinkIsAccepted`；不计通过。

后端日志位于 `D:/projects/RunData/locodeHome/temp/ontology-import-20261105/final-tests.log`、同目录 `draft-sync-tests.log`，最终报告为该目录 `target/surefire-reports/`。前端初轮三文件 100 项通过；缓存修复后最终工作台 51 项于 09:52:04 开始、155.20 秒完成，替换此前工作台 46 项结果，保留未变更会话 46 项和保留分类 8 项，得到面板 105 项。工作区/绑定 85 项于 09:45:56 开始、42.91 秒完成，另列统计；上述前端去重共 190 项，不累计复跑次数。

本轮现场已完成隔离 core 重建安装、API 打包及 `pnpm install --frozen-lockfile`，8080 正在运行新包。用户手动删除了 `TestOnt02` 旧本地裸仓库；远程开关关闭，远程配置保留。本次以下 Git 操作验证本地仓库，不计远程推送验收。跳过测试的打包构建不作为测试通过证据。

| 现场操作 | 已核对证据 |
| --- | --- |
| 导出当前内容 | `project-package (13).zip`：147 对象、58 文件。本体仅两份 `<docId>/info_0.json`，没有 dependency 文件 |
| Git 保存新基线 | development commit `db374c86f23b6a620491c043da7be74b5516c705`：151 对象、62 文件 |
| 版本发布 | tag `Vqa-ontology-20261105`，commit `783226ff5cbc61b227a972b2e9e316594c067f67`：144 对象、58 文件。本体保存正式 `info_2.json` 与 `dependency_2.json`，`definitionJson` 为 JSON 对象 |
| 导出已发布版本 | `project-release (1).zip` 已验证，来源为上述已发布内容 |
| 从已发布版本恢复 | 操作 `AiyoE_3mSX-dr0NwzpWtRw` 成功，UI 已核对成功回执。development 前进到 `dfc16ec58565d9f46e6bd0dfe32de2cdec5a788b`；新增 2、更新 10、删除 4、复用 133。恢复后归档仅一份本体 `info_0.json` |
| 导入正式本体版本 3 | 会话 `rOzoD8qiTHyDq0RyoDtNVw`、内容操作 `nijs4XHiT8q4NO7bT41J2w` 在 UI 成功：新增 2、复用 0、保留目标配置 1。真实数据库只读核对正式历史与依赖均仅版本 3；同步生成一个根草稿，无分组 |
| 用正式版本 1 覆盖版本 3 | 会话 `TZw6prJfTJ62iMxYUDarRA`、内容操作 `55bqF7UUSiKKFp8qjjNp2g` 在 UI 成功：新增 0、更新 1、复用 1、保留目标配置 1。只读核对正式历史与依赖均仅版本 1，版本 3 已移除；复用原根文档并覆盖正文，没有自动发布或递增版本 |
| 保存并恢复开发快照 | Git 保存操作 `2nUuJ_wOSMar0y2HBrSJEQ` 生成基线 `6d2de9da92dee6da419c3d8a329658860832e397`：152 对象、61 文件。随后在 UI 修改本体说明并保存，数据库确认草稿已变化。恢复操作 `adf5YwSIQZmtWNKB_el56g` 成功：新增 0、更新 3、删除 0、复用 145，development 前进到 `0a83699fd20cfca909dd84ac8df5d2541771508e`；草稿正文完整摘要回到保存基线，正式正文与依赖保持不变，本次未出现缓存错误 |
| 恢复时删除已缓存文件 | UI 新建需求文档 `qa-cache-restore-20261105`，写入正文、保存并同步到后台，正文已进入本地缓存。恢复同一开发基线的操作 `wWOXcMPlSfKfyyCw5RY2IA` 成功：新增 0、更新 1、删除 2、复用 147，development 前进到 `e8c3dc25f296aff2518f063c1c47a9a58b2df31f`。文档和节点移除、文件 tab 自动关闭；待同步/同步中/失败/冲突/需处理均为 0，VFS/Manifest 差异为 0，完成跟踪成功 |

正式导入使用真实 `ProjectSnapshotManagerImpl.assemble` 和 `ProjectArchiveIO.writeZip` 生成的两个 RELEASE 小包，每包 3 个对象、5 份文件，来源应用为 `OntologyImportQA20261105`，目标为 `TestOnt02`。来源存储本体 ID `X5sNrbmDNmiXqsbk7BWbLQ` 转换为目标 `W56FwZIqONm0IQS1qq0loA`；正文语义 ID `archive-acceptance`、内部 action `approve` → object `request` 依赖保持原值，scope 已转换为目标应用、租户与模块。两次正式正文均解析为 JSON 对象；根文档 `8ab0f6bd257d44b99728faa52463d1bf` 的 ID/名称保持不变，正文除根标记 `x-ontology-group` 外与相应正式正文摘要一致。版本 1 导入后根节点的 nodeRevision/contentRevision 与工作区 revision 均为 1330。

两次核对在运行服务期间使用只读数据库事务，仅读取目标应用中该语义本体、所属模块、依赖及关联草稿/工作区节点；没有写数据库或停止服务。私有精简证据为 `D:/projects/RunData/locodeHome/temp/ontology-import-20261105/ui-readback/after-v3.json` 和同目录 `after-v1.json`；生成包位于同一验收目录的 `ui-fixtures/`。该场景实际覆盖新建正式版本与较低版本覆盖较高版本，不扩称已验证所有历史版本组合或所有外部依赖映射。

开发快照恢复前，UI 已把根本体说明改为 `QA temporary draft edit before Git restore` 并保存；只读数据库确认说明实际变更、草稿正文为 version 2 / draft / baseVersion 1，工作区及节点 revision 为 1331，正式版本和依赖仍为 1。恢复后同一根文档的说明回到 `QA released version 1`，正文完整摘要与保存前版本 1 草稿一致；正式正文完整摘要、已采集的正式身份/版本/scope/sourceDraftId 以及全部依赖行字段均与恢复前一致。工作区及根节点 revision/contentRevision 为 1332，项目 revision 为 1419、generation 为 8。证据为上述 `ui-readback/` 中的 `before-draft-restore.json` 和 `after-draft-restore.json`。正文自身的 version 字段按冻结内容恢复，归档仍属于 `<docId>/info_0.json` 草稿，不代表恢复过程发布了本体。

发布版本恢复后曾暴露本地缓存问题：完整工作区替换移除文件时，干净缓存残留被误隔离为 recovery。现场先通过“采用当前远端重新载入”和“结束跟踪并重载干净工作区”恢复页面；随后修复完整替换中的干净缓存清理，同时继续阻止真实 recovery 丢失，并保留原恢复操作跟踪。修复后的开发快照恢复和上述已缓存文件删除专项均成功，未再出现缓存错误。最终只读证据 `ui-readback/after-cache-restore.json` 确认本体正式历史/依赖仍为版本 1；与上一轮恢复后比较，正式正文完整摘要及已采集正式字段、全部依赖字段和草稿字段均未变。截图为验收临时目录中的 `restore-cache-success.jpg`、`import-v1-success.jpg`。最初的页面恢复操作不计后台重新执行，后续成功以各自操作回执和现场复验记录为准。

本轮本体主流程及缓存删除专项现场验证已通过：当前内容导出、本地 Git 草稿保存、版本发布及已发布导出、正式本体新建/覆盖导入、开发/发布版本恢复均有上述证据。导入现场范围限于两个正式本体小包；本轮远程开关关闭，未验收远程推送，不扩称所有导入组合或全功能验收通过。此前拆文件阶段的323项属于下方独立窗口，不累计为本轮通过数。

## 2026-11-05 本体 JSON 对象与归档拆分

本轮将 `OntologyDefine.definitionJson` 改为 `JSONObject`，现有数据库文本列不变；新归档在 `.locode/ontology/<ontologyId>/` 下使用 `info_<version>.json` 和 `dependency_<version>.json`，由同一 definition 的 BODY/DEPENDENCIES 成对定位。info 顶层不含 `dependencyEvidence`，`definitionJson` 内未知字段仍保留。依赖数组继续从 `F_ONTOLOGY_DEPENDENCY` 读取，空数组也保留文件。没有旧单文件或字符串正文兼容。

Git 采集范围没有改变，当前仍附带正式本体快照及依赖作为辅助资料。应用/模块导入和版本恢复的本体部分仍只写文档草稿，正式 info/dependency 保留为来源上下文；不回写正式表或索引、不自动发布、不递增本体 version。完整应用导入仍处理其他领域对象，具体读写范围见[本体操作说明](../../ontology/Description/operations.md)。

| 验证 | 最终结果与范围 |
| --- | --- |
| JDK 17 后端定向回归 | 22 类、323 项：322 通过，0 失败/错误，1 跳过。覆盖真实 DAO 对隔离 LONGTEXT/CLOB 列的写读、默认 JSON 序列化及嵌套 null、正常发布依赖重建、成对文件的 Git/ZIP/选择性导出往返、发布恢复投影与多版本，以及原有导入/恢复草稿边界 |
| Node 合同与夹具 | `node locode-platform-core/src/test/scripts/project-version/validate-s01-contracts.mjs`：79 项正向、119 项拒绝断言通过；覆盖 FULL/PARTIAL 配对文件、空依赖、摘要、location 角色、正文对象类型及依赖身份/版本/复合键拒绝，不替代运行服务验收 |

首轮后端有 4 个失败，修复后只重跑 `ProjectSnapshotManagerTest` 与 `OntologyJsonJdbcRoundTripTest`，34 项全部通过；按最新 Surefire XML 替换这两类旧报告后汇总上述 323 项，不把重跑次数重复累加。唯一跳过为 `ProjectArchiveIOTest.rootItselfBeingASymbolicLinkIsStillRejected`，当前 Windows 缺创建符号链接权限，不计通过。日志位于 `D:/projects/RunData/locodeHome/temp/ontology-split-20261105/ontology-split-tests.log` 和同目录 `ontology-final-fixes.log`，最终报告位于该目录的 `target/surefire-reports/`。

对本机旧 Git 归档做只读测量：原单文件为 2,631,839 字节；将正文展开为对象、按两空格缩进拆分估算，info 为 1,579,028 字节，dependency 为 1,670,694 字节。该数字只说明此样本单文件大小可下降，排版展开后两文件总量可能增加；不是运行中新版导出的实际测量。本轮没有重启服务或浏览器验收，不将此前已撤回方案的自动发布/前端测试计入当前证据。


## 2026-10-28 版本表标识列扩容

按用户要求，仅将 `f_application_version`、`f_application_version_operation` 的 `PROJECT_IDENTITY` 和 `OPERATION_ID` 四列从 `CHAR(22)` 扩为 `CHAR(32)`，同步实体注解和建表定义，UUID22 生成及业务校验不变。公司默认数据库已执行 `20261028_application_version_identity_length.sql`；回读四列长度均为32，版本表1行、操作表10行的数据摘要与执行前一致。其他列、索引、空值约束和校验含义未改变；MySQL 重建操作表时将操作类型 CHECK 的字符串字符集标注归一为列原有的 ascii，不改变允许值。

调整后 `ApplicationVersionOperationH2Test`、`ProjectReleaseManagerH2Test` 合计17项通过，版本结构核验脚本44项断言通过。此定向回归与下方整改验收分别记录，不重复累计。

历史验收分为workspace组织P0–P7与原生版本S01–S15，分母和时间窗口分开。workspace组织的开发库切换、真实MySQL附件/来源/引用/回收往返已有证据，不能扩成所有角色和所有生产环境已验收。

## 2026-10-28 已批准阻塞整改与全量验收

用户已确认[65项评审清单](import-blockers-review.md)，授权继续整改和 TestOnt02 → TestImport01 全量验收。旧规则的拒绝断言和仅验证旧规则的测试已移除；有效场景改为验证来源覆盖、原值保留与非阻断报告、明确跳过、真实身份及并发保护。ER设计目标选择器和自动重名后缀已删除，文件按可信来源身份处理。本轮不新增表或迁移；以后新增表须先讨论。

本轮前端专项结果：导入/工作台55项、宿主/登录69项、Web Locks11项通过；WorkspaceHost定向31项通过（52项未选，不计通过）；applications登录核验2项通过（74项未选）。editor-core/editor-ui/app-settings/preview/locode-shell五包类型检查通过，机器命令合同70正向与94拒绝断言通过。frozen依赖安装及schema、Node core/runtime/web-api、preview、applications构建完成；首次applications遗漏新登录状态的活动调用方，修复后重跑两UI构建成功。

后台定向回归最终414项中411通过、3跳过、0失败/错误。整组首次最后一轮发现新测试复制JSON丢失必需的null字段，修正夹具后仅重跑受影响ProjectImportPlanManagerTest（13项通过）；其余组的成功报告保留，不重复累加。3个跳过仍为Windows符号链接特权不足，不计通过。新增真实多连接H2测试验证service→association统一锁序及过期共享资源写入明确退出；DDL独立executionId阻止迟到事务回调覆盖核实结果或新执行。归档测试临时根为`D:/projects/RunData/locodeHome/temp/import-review-20261028`。

后台复现：`mvn -pl locode-platform-core -am test -DskipTests=false -Dtest=ApplicationVersionOperation*Test,ProjectVersionArtifactManagerTest,ProjectArchiveIOTest,MetadataPublishReceiptTest,MetadataLayersH2Test,TableDesignDocumentWriteGuardTest,WorkspaceDocumentModuleH2Test,ProjectImport*Test,ProjectGitManagerTest,ProjectGitSyncManagerTest,ProjectReleaseManagerH2Test,ProjectRestoreManagerTest -Dsurefire.failIfNoSpecifiedTests=false -B`。部署和全量业务结果另记，打包跳过测试不作为测试证据。

部署前已在后台停止时取得独立只读基线：源revision=1390/generation=0，目标revision=16/generation=3；两端实际业务库各3表42列，源6行、目标0行。正式/运行态及workspace摘要分别留存，最终导入后使用相同探针比较。基线不等于导入成功。

本轮真实FULL验收已通过：

- 新导出ZIP为112对象、71文件、1来源数据库；源revision=1390，scope=FULL。ZIP CRC及71份文件长度/SHA256均通过，ZIP SHA256=`957dab54aa3c18ade2b2ea3e290a5b97459631d8cb11800c92a9f2abbd7bb34e`。
- 会话`BDgvf6pFSE6HGbg75VG0Fg`按`TestOnt02:H2 → TestImport01:H2`映射。设计操作`WeyIb70ATTucDdRSyawdpA`成功；已有共享草稿按源覆盖，回收ER在原映射docId `8u8bz7zST2aX9X4f8vnjxw`恢复替换，未重新选择ER目标、未合并无关文档、未执行DDL。
- 三表字段与元数据核验通过，现有比较能力以外的检查约束、触发器及运行行为明确记为PARTIALLY_VERIFIED。该提示不冒充全部能力通过，也不阻断内容导入。
- 内容操作`d3wDdbGnQPiBe6gN9vU2Mg`持久状态为IMPORT/SUCCEEDED/COMPLETED、dbApplied=true、scope=FULL、skippedObjects=0、warningCount=2。结果为新增95、更新0、复用10、保留目标7；会话界面由成功操作派生“导入完成”。原回执核对及干净工作区重载完成，没有重放导入。
- 源项目revision/generation仍1390/0，全部开发态、正式九组、运行态十组及补充摘要未变。目标revision16→17（设计）→18（内容）、generation3→4；页面草稿1→9、接口草稿3→12、流程0为2→4。实际来源映射核对8页面、10接口、3流程；9接口/2流程新增，其余按已有身份复用。目标正式九组、运行态十组摘要全部不变。
- 两个接口的原生与编辑器镜像`optParams.flowVersion`均实际保留为1，只产生两条非阻断运行提示；没有改成latest或伪造正式流程版本。
- 完成后短暂停止已核实的后台进程取得独立H2只读after，再恢复同一制品。两端物理before/after逐项完全相同：各3表42列，源6业务行/15索引，目标0业务行/3索引；表、列、主外键、索引和业务行SHA256均未变化。本轮已补齐早期因90020占用而缺失的物理证明。
- 公司默认后台及5173、8890、3100正常启动；后台与两个前端`/apis/locode`代理loginConfig为HTTP200/code0，Node health为HTTP200，浏览器自动恢复登录。未启动timed-task-agent/8081或IM/5180。首次真实启动发现新增校验器的循环装配，采用既有延迟注入模式修正并重打包；没有开启全局循环依赖许可。
- 现场补齐ER独立文件预览、表草稿处理说明和“继续导入”文案；最新面板17项及app-settings/preview类型检查通过（包含已有场景，不与前述55项累加）。随后仅重新构建preview，20,424模块、2分6秒成功，生产dist已含这些最终展示修复。最终健康复核8080/5173/8890登录配置均code0、3100 health为HTTP200。

私有验收证据位于`C:/Users/codef/AppData/Local/Temp/locode-full-import-readonly-20261028/approved-review-acceptance/`，以`before-index.json`列出的六份文件为before权威；`full-export.json`、`session-final-readback.json`、`platform-comparison.json`、`physical-comparison.json`及`import-success.jpg`记录本轮结果。目录中未被索引的早期失败/错误范围探针不计证据。真实验收不扩称所有角色、多库组合或所有方言已覆盖；这些组合分别由专项测试或后续验收说明。

## 2026-10-28 辅助需求边界与旧实现验证记录

以下是评审前的独立验证窗口，不是现行整改的通过证明。当时 FULL 会话 `R40g1ZYOSYSG13CoRyOvvg` 已准备设计并核验三表/42列，目标revision 15→16、generation仍3，内容未执行。用户随后确认ER按来源文件身份导入、仅内部数据库映射；旧文档/节点重绑定方案及相应测试已被替换，不再作为现行合同。

本轮来源固定为 `TestOnt02`，目标固定为 `TestImport01`。流程启动运行合同保持不变：`optParams.flowVersion` 省略/null 时使用最新，显式值用于启动该版本。交换不匹配该运行版本，不自动清空或改为 latest；导入预检仅作非阻断提示。流程实体仍导入 0，目标缺少指定运行版本时由开发人员在导入后处理。

本体是 ShenBi Agent 结构化需求和辅助记账输入。移除其正文完整性、策略角色/实现引用、评审/候选接受状态对交换或工件生成的强制门禁；移除 RELEASE 本体 shadow 及正文清洗。本体文档按冻结 JSON 保留。应用真实身份、模块/资源权限、JSON/归档完整性、项目 generation/revision 和输入防漂移核对继续生效。可选评审和候选决策记录仍保留，不把未评审资料伪装成已审核。

后端使用 JDK 17 执行 `core -am clean test`，对失败项修正后只重跑受影响类。初始回归各类 Surefire 报告合计 534 项：529 通过、0 失败/错误、5 跳过。跳过包括 3 项 Windows 符号链接特权测试和 2 项未配置专用 MySQL 测试库的可选参数；不计通过。归档临时目录使用 `D:/projects/RunData/locodeHome/temp/version-import-20261028-regression`。已独立复核真实项目/模块/资源授权、动态未知引用拒绝、流程版本原值、缺失旧会话归档的失败隔离和原操作未知状态保护。

core/reactor install 与 API package 已成功，制品确认包含新 core，且无已删除的 `OntologyContextPolicy` / `ProjectImportNativeReceiptVerifier` 类。公司默认 8080 后台已启动，8080 与 5173/8890 两代理的 `loginConfig` 均 HTTP 200/code 0，浏览器刷新后自动恢复登录。打包跳过测试不重复计为测试通过；未启动 `locode-timed-task-agent`、8081 或 IM/5180。

真实验收进行中：已通过受保护 workspace commit 软删除用户确认废弃的 `testStats` 文档，源 revision 1389→1390、generation 仍 0；42 个活动节点不变。新后台全量读取为 112 对象/71 文件/1 数据库。目标最新 before 为 revision 15/generation 3，其正式、开发态及运行态行数/摘要与当日本轮开始一致；源正式与运行态也未变。完整导入完成回执及 after 核验尚待记录，不能以此前 13 对象子集成功替代。

废弃测试统计类型复核：`21ba80f63`（2026-10-22）已删除其类型常量、单例分支、专属统计接口、测试中心前端、Agent 工具和导出排除逻辑。本轮检查活动源码、测试/SQL、当前 Java/前端构建产物和已安装技能均无专属实现残留，并清除 3 份被 Git 忽略的旧 Node 源码草稿。存量数据库记录由用户清理；平台不增加按旧类型忽略、过滤或迁移的特殊规则。

现场还发现旧成功导入映射指向后来回收的 ER 文档及工作区节点，导致新会话无法使用已选设计文档继续。现已补显式重新绑定预览、独立确认、旧/新实际状态与完整映射 CAS 复核；重绑定为 `REUSE`，不覆盖新目标正文。定向 8 类后台回归共 85 项通过、零跳过；前端工作台/会话 43 项通过，两包类型检查及 preview 生产构建通过。此为后续独立验证窗口，不与初始回归直接累加。后台再次 install/package 成功，API 内嵌 core 与本次制品逐字节一致。

## 2026-10-27 版本与模块导入整改验证

本轮代码与现行合同已按 [整改方案](version-exchange-remediation-plan.md) 更新，采用保留底层能力的定向重构。下表为本地代码验证；公司环境部署及真实业务验收另列，不能混算。

| 检查 | 实际结果 | 范围和限制 |
| --- | --- | --- |
| core/adaptor 定向 Maven 测试 | 545 项，542 通过、3 跳过，0 失败/错误；BUILD SUCCESS | 使用 `-DskipTests=false`；含来源、冻结包、typed绑定、真实 H2 导入阶段/CAS/重试并发、正式 tag→草稿恢复、临时 bare Git、固定分支与项目目录、手动同步重试/漂移/容量、三类自动推送显式停止 |
| 版本宿主与实际 VFS 代数 | 60 项通过 | 原幂等键、同代数表设计回执、新代数导入、原恢复回执、显式停止后允许干净重载 |
| preview 版本工作台与导入会话 UI | 32 项通过 | 全 N 库多对一映射、DDL待办与核验、发布tag恢复、放弃会话/停止Git确认；单worker、testTimeout=15000避免并行编译竞争，不访问公司后台 |
| TypeScript | locode-shell 与 app-settings type-check 均通过 | 不代表生产 bundle 或浏览器/真实后台联调验收 |
| 命令/fixture 合同脚本 | 63 正向 + 83 拒绝断言通过 | 严格session阶段、恢复来源二选一、手动同步及操作终止；只做机器合同验证 |
| 状态/数据库Schema脚本 | 44 断言通过 | Java enum、bootstrap、后台测试 SQL及显式 CHECK迁移一致性；真实部署另列 |
| 最终 Git 设置及版本工作台 UI | 42 项通过 | 最新中英文文案及控件；两语言 JSON 有效，preview 生产资源含最新文案 |
| 定向 ESLint | 已匹配TS文件0错误 | 4个TSX文件被现有配置忽略，未计入lint通过；其类型与行为分别由上项检查 |
| H2 物理分类与会话核验后续回归 | 136 项后台测试通过；6 项前端测试及相关 type-check 通过 | 覆盖真实 H2 回读、正常结构及漂移拒绝、精确差异回执；为后续独立窗口，不与上述 545 项简单累加。最终构建、部署重验和真实会话结果另列 |

Maven复现：仓库根运行 `mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=Project*Test,ReleasedDraftProjectionTest,Git*Test,ApplicationImportSessionH2Test,ApplicationVersionOperation*Test' '-Dsurefire.failIfNoSpecifiedTests=false' -B`。

符号链接三项分别验证：归档根自身为链接时拒绝、存储树内部链接越界时拒绝、配置根的祖先链接合法时允许。普通可写目录无法代替 Windows 的创建符号链接特权。按用户要求，已在 `D:\projects\RunData\locodeHome\temp` 下的独立 `locode-version-tests-*` 子目录重跑两组归档测试：63项中60通过、3项仍因“客户端没有所需的特权。”跳过。跳过仅识别 Windows 明确的特权不足错误；其他文件系统错误继续失败。

指定该测试目录必须在测试 JVM 启动前设置 `JAVA_TOOL_OPTIONS=-Djava.io.tmpdir=<独立测试子目录>`，测试命令结束后恢复原环境变量。不只向已启动 JVM 的 Surefire 系统属性传 `java.io.tmpdir`，因为 Java 可能已缓存旧临时路径。回执中的真实链接路径已确认位于指定目录。三个跳过项保留待具备特权的环境验证，不计通过；未修改本机账户策略或要求生产服务提升权限。

部署准备见 [运行操作](../Description/operations.md)：新增会话控制表和操作状态 CHECK 扩展是显式迁移，均不等同导入过程自动执行业务 DDL。没有重放任何历史未知操作，没有启动 locode-timed-task-agent。

## 2026-10-27 公司默认环境部署与实测

- 已在公司默认 MySQL `locodetest` 执行 `20261027_application_import_session.sql` 与 `20261027_restore_git_abandonment.sql`。会话表 16 列及索引核验通过，`ck_operation_state` 包含 `ABANDONED` 且 `ENFORCED=YES`。原有 10 条操作记录迁移前后摘要均为 `d8c2ffefd382cd67a1b6975ed080debbcd6ead2d73452eec8d99af4c3cf041db`，没有改写历史操作。
- 私有部署备份与结构回执位于 `D:/projects/RunData/locodeHome/temp/version-control-migration-20261027-1424/`，不作为仓库测试输入。迁移只修改平台控制表，不执行应用 DDL。
- 停止原后台后，core/reactor install、API package（均 `skipTests`、`forceCreation=true`）、前端 `pnpm install --frozen-lockfile` 及 applications/preview 定向编译完成；打包结果不计为测试通过。8080、5173、8890、3100 已启动，后台与两个前端代理的 loginConfig 均 code 0，刷新后已有登录态自动恢复。未启动 timed-task-agent/8081 或已删除的 IM/5180。
- 在真实 UI 中由 `TestOnt02` 导出当前开发内容：113 对象、72 payload 文件、1 数据库。原生 `ProjectArchiveIO.readZip`、ZIP CRC、72 项长度/SHA256 校验通过；8 页面、10 接口、3 流程均为 DRAFT/0，3 表均为 FORMAL_BASELINE，ER 的 3 个成员只有 metadata 来源；未发现连接凭据。ZIP SHA256 为 `fdaadefa0b9c7534a2150d832e28122586804b3ba92d6736ab76f2d11ec7e9cd`。
- `TestImport01` 原导入会话 `cAO7arNCT8SHTxcxRqFDVA` 曾冻结来源并预检 `TestOnt02:H2 → TestImport01:H2` 的 3 张表设计；该测试会话随后按用户授权清理，重新验收必须创建新会话，不能重放原操作。
- 现场发现旧前端操作跟踪查询不可用时没有结束跟踪出口，导致重载及新写被阻止；按明确结果与未知结果分流修复，不清浏览器存储或改后台操作状态绕过。
- 本轮用户明确不保留旧测试版本后，停后台清理 1 条导入会话、2 条版本、10 条操作测试记录，并执行 `20261027_project_local_git.sql` 与 `20261027_git_conventions.sql`。旧配置三键残留 0，操作类型 CHECK 包含 GIT_SYNC，tag 唯一索引为 PROJECT_IDENTITY/TAG_NAME；业务定义、正式元数据和物理库未删除。repo-dir 旧文件删除被自动审批策略拒绝，文件仍在旧目录；新实现使用项目代码目录，不读取旧目录，未删除远程 refs。
- 新版 core/reactor install、API package 均成功；前端 frozen install、Node 依赖构建及 preview/applications 最终构建成功。真实 TestOnt01 保存操作 `_ySSjXrOQNWIoQbvvsd63A` 为 SUCCEEDED/COMPLETED、remoteVerified=true，development commit 为 `bbcaa466abf7dd6290a1554dc519cb6f363cf547`；发布操作 `wBYS9Sp1TXugpjGQkldYRA` 同样远端核验成功，版本 `Vqa-20261027-1` 为 RELEASED，release commit 为 `6ba3b86a56f1d44f25b925ab31a072c9c735ebad`。本地 Git 位于 repo-dir/TestOnt01。
- `Vqa-20261027-1` 恢复操作 `zgWRtNCyQbSPnhRaZ9PqAQ` 已完成。现场发现完成回执把原 RELEASE 摘要写入已保存投影摘要的同名字段，触发不可变证据校验；修复保留 `sourceContentDigest` 的实际投影含义，并新增 `releaseSourceContentDigest`。新增相关 45 项定向回归通过后重新部署，通过原操作续办为 SUCCEEDED，未重放数据库恢复。最终 development commit 为 `c8c8dfa5d5375f37035e4802478cdc03806d8d3c`，release 和原 tag 不变。
- 恢复前后正式内容九组、运行态十组摘要均一致：包括 43 正式页面、67 正式接口、8 正版本流程、28 实例、43 节点/任务。绑定库 22 张实际表、11,785 条业务记录及物理结构摘要不变；24 元数据表名中原先就有 2 个缺少物理表，未将该既有差异计为恢复变化。开发态代数 1→2，页面/API 草稿为 43/67，流程 0 为 9。
- 手动同步操作 `_mV7diYhTXGVVIEUoxH9hg` 为 SUCCEEDED/COMPLETED、remoteVerified=true；development、release、Vqa-20261027-1 三项均为 NONE（两端对象一致），跳过 0。续办和手动同步后，开发态九组摘要与恢复后首次基线一致，revision=151、generation=2，证明未二次写平台内容。
- 新导入会话 `6f74cbV7RcKpbGuEniJ6pw` 的设计操作 `8MwhlH4IR5eE3F2tOTD7gA` 在 ARTIFACT_READY 明确失败：新 ER 文档名与目标同级文件重名，整个设计事务回滚，目标 revision 仍 9。现已修复预检分配可用 `(2)` 等文件名，并在确认前显示名称；新增真实资源写门禁/DAO/Workspace/ER guard 路径、并发占名及重放回归，12 项后台及 5 项前端测试通过。真实旧失败会话经显式结束跟踪、放弃后保留记录，不篡改原冻结计划。
- 后续新会话 `m1W3c56bTrWsqIV_4jOg8A` 已生成目标 ER 文档 `8u8bz7zST2aX9X4f8vnjxw`。`LEAVE_APPROVAL_RECORD`、`LEAVE_REQUEST`、`LEAVE_FLOW_OPERATION` 三表经正常原生发布入口执行 DDL 并成功读回；42 列与来源元数据的逐项结构核验通过。目标真实 metadata ID 分别为 `0vDHnxcslH4fWi4Zlz8rbg`、`8GQnc9ThJM1m7HnXhRLcjg`、`AA_2SJ89fmujVlR5yA32sA`。私有 `native-three-table-publication.json` 保存发布回执、SQL 指纹与分层摘要，不输出业务正文或凭据。
- 会话核验随后暴露 H2 `BASE TABLE` 分类缺口：JDBC 的真实表类型为 `BASE TABLE`，比较侧仅将 `TABLE` 归一为 `T`，导致三张已正常发布的表误报 `metadata_stale`。已修复共同物理分类归一化，并完成上述 136 项后台、6 项前端及 type-check 回归；没有用改写物理证据、重做 DDL 或放松漂移检查绕过。重新部署后，原会话 `m1W3c56bTrWsqIV_4jOg8A` 核验已进入 `METADATA_VERIFIED`，展示三张真实目标 metadata ID。
- H2 核验及精确诊断修复的 core/reactor 与 API 构建、applications/preview 两个前端生产构建均成功；后台 PID 为 3356，8080 及 5173/8890 代理 loginConfig 均 HTTP 200、code 0，浏览器刷新后自动恢复登录。打包不计测试通过，timed-task-agent 仍未启动。
- 最后修正会话下拉显示滞后：选中项使用当前已读会话状态，不新增读取或写入请求。7 项定向前端测试、app-settings/preview 两项 type-check 通过，5173/8890 Vite 模块均 HTTP 200，真实页面显示“导入完成”。此纯显示修复晚于上述生产构建，经 Vite 热更新验收，未重新打生产包；不得将先前构建算作含此修复的制品。Git 配置两处文案也已在页面确认：开关名为“Git 远程仓库”，帮助中删除历史 Tag 名称说明，保留固定分支/大写 V 及只读连接检测说明。
- 该会话按下节的三项闭合子集执行真实 `IMPORT_CONTENT`，操作 `cZpeic8URXSk3oABYGlkyQ` 的持久回执为 `IMPORT/SUCCEEDED/COMPLETED`、`dbApplied=true`，会话显示导入完成，UI 已正常结束本地跟踪。最终预览与执行范围为 13 对象：新增 5、更新 0、复用 5、保留 3；没有开始 FULL 新会话或伪造缺失的角色、版本绑定。此次实际通过的内容代表为每日打卡 API、`111.flow.json` 和三张表的 ER/元数据链路，不包含八个受阻页面。
- 导入后只读 `target-after-final-import.json` 与紧邻 `target-before-final-import.json` 比较：正式九组与运行态十组的行数和 SHA256 全部不变；revision 13→14、generation 2→3，API 草稿 2→3、流程 0 数量 1→2。页面草稿仍为 1 且摘要不变；模块 3、角色 0、资源关联 1、i18n 0 的各自摘要不变。文档仍为 6，文档/工作区组摘要随文件目录写入变化；应用行摘要随计数更新变化。
- 最终内容导入前后的独立业务库 JDBC 探针均因 H2 文件被后台占用而返回 SQLState/错误码 90020，`physicalBaselineObtained=false`，不能计为最终物理结构或业务行不变的独立证明。原生工具已取得导入前六份 metadata/physical 完整快照；导入后 generation 2→3，原 MCP 会话及 `context_get` 均返回 `PROJECT_GENERATION_CHANGED`，未取得该渠道的 after 证据。未绕过保护；若继续此项，只能建立新的合法 MCP 项目会话后进行新的只读核验，不重放导入。此前三表正常 DDL、42 列原生核验及会话 `METADATA_VERIFIED` 是已完成的另一组证据；未修改 H2 连接参数或停服绕过占用。
- 当前已完成的真实范围为 TestOnt01 保存、发布、历史 tag 恢复原操作续办、手动同步，以及上述目标子集的设计→正常 DDL→元数据核验→内容导入及平台读回。该窗口尚未执行完整 TestOnt02 包的最终导入，也没有据此宣称 FULL 已真实预检拒绝；不将子集成功扩成全包或所有业务工件已验收。

### 2026-10-27 旧规则下的只读依赖核对

以下保留当时的观察记录，不能作为现行导入门禁。2026-10-28 用户明确：流程调用版本为空使用最新，显式版本原样保留并仅报告目标运行风险；本体是辅助需求/记账资料，其完整性、角色及实现引用不阻断导入导出。新的 FULL 验收应使用新部署生成的包和会话，不能以旧子集结果代替。

对 `D:/projects/RunData/temp/project-package (5).zip` 的 manifest、原生引用及公司库做只读核对，核对过程未改源项目、目标项目或包内容。以下保留当时的来源证据与选择依据，不表示 FULL 导入已在真实环境被拒绝；三项候选的后续真实子集成功及读回结果见上文。

| 必需引用 | 源库事实 | 目标库事实 |
| --- | --- | --- |
| API `d0561fc04e0ce709109a8a8e44a7b923` → flow `4dc3fec45e26e8669577577ff70c0fe8`，`optParams.flowVersion=1` | 该流程只有版本 0，没有版本 1；后台及编辑器两处声明一致 | 只读时 TestImport01 没有任何正式流程版本，不能用导入的 0 补成 1 |
| API `e16329a688cb73c2b0938d` → flow `27b897e0cd0898659d8259`，`optParams.flowVersion=1` | 该流程存在 0 和 1，版本 1 的状态为 B；包仍按 CURRENT 规则只带 0 | 源库存在版本 1 不等于目标已有对应版本；目标仍须真实正式版本绑定 |

本体及其文档 `68e1341555bb4d89b53e448c66cc6021` 的 policies 必需引用 `employee`、`hrManager`、`deptManager`。包中无这三个角色定义；源允许租户/内置角色的只读查询及目标合法候选均未命中它们。目标当时仅有租户 D 角色 `ROntAdmin001` 与内置 F 角色 `public`、`anonymous` 可选，不能为通过预检伪造角色、权限或摘要，也不自动把业务角色都改绑为公共角色。

必需闭包存在循环：flow `27b897e0cd0898659d8259` → 操作页面 → API `e16329a688cb73c2b0938d` → 同流程版本 1；flow `4dc3fec45e26e8669577577ff70c0fe8` → 页面 `405f06e4fb60a2ce0e0528c7d08e94e3` → API `d0561fc04e0ce709109a8a8e44a7b923` → 同流程版本 1。业务模块 `ec26343ccf0f08fc2b71c4` 的 pageCode 又连接“我的请假”及提交 API，八个页面均直接或间接落入该阻碍链。当前不能把“先只导这两个流程 0、再发布”当作已可执行的闭包方案；同一个 FULL 会话也没有先单独写流程的阶段。

允许的显式出口是：经业务确认，在源项目正常编辑入口修复实际引用后重新导出；或准备真正适用、授权的目标正式流程和角色，再显式绑定并重新预检。流程版本可将源 1 映射到目标真实正式版本 N，不能用 0 或任意数字充当证明；源目标同版本号也不证明业务等价。若本次只验证可满足范围，应显式放弃原会话并新选闭合子集，跳过调用方时也处理其 required 依赖者，不修改冻结包绕过校验。

下列三项候选先离线调用生产 `selectArchive` 与 `extractForImport`：形成 13 对象闭包，严格引用提取诊断为 0。离线检查本身只证明来源选择自洽；后续已在上文会话中完成逐库映射、正常 DDL 发布、目标元数据/绑定核验及真实子集导入。

| 选择文件 | 业务对象 key | file nodeId |
| --- | --- | --- |
| `每日打卡/打卡录入.api.json` | api `mu4rb3usd2t4wc` | `mu4rb3usd2t4wc` |
| `111.flow.json` | flow `mv0mqxuto6i3qj` | `mv0mqxuto6i3qj` |
| `考勤管理系统【内置文件数据库】.db.json` | document `9c4d235868712784a4921e766ae7949c` | `e22731d6b19c5af5b8ce458c0e324e5c` |

对应选择为 `{"mode":"SELECTED","nodeIds":["mu4rb3usd2t4wc","mv0mqxuto6i3qj","e22731d6b19c5af5b8ce458c0e324e5c"],"objectKeys":[]}`。ER 自动纳入 `LEAVE_REQUEST`（`EWEB4B4-YBF7LaWaB6MjVw`）、`LEAVE_APPROVAL_RECORD`（`AyrqEoL7ORL43bDdxRhP3g`）、`LEAVE_FLOW_OPERATION`（`X2aGIz5tzLaMKtxJfnqhqQ`）及 common 模块、来源数据库和授权描述；当前包没有无需额外业务准备即可纳入的页面代表。

## 原生版本历史范围

2026-10-03一期必要代表路径已完成：Restore明确null/LOB、草稿V1与正式V2、独立ZIP CREATE/REUSE/typed UPDATE、dirty拒绝/clean刷新、原receipt/Done、A/B四次只读允许/拒绝。S15仍PARTIAL，不称全一期交付。

历史Restore六类Java56项与前端61项为独立窗口；后续页面对象增强Java37类325项、MVC4项、Shell86项、MCP638通过/1 Windows跳过各自独立，不累计成全仓绿。页面对象追加增强已有本地测试，现场部署验证没有由代码检查自动补齐。

## 本轮资产归位检查

归档Schema原字节不变，原classpath位置不变；此前Java归档63项通过，另一个符号链接用例缺Windows权限。S01脚本89断言、DDL约束脚本23断言、请假prepare8项通过。准备夹具artifactDocumentsReady/runnable仍false，不能拿准备验证当业务可运行。

校验脚本位于 `core/src/test/scripts/project-version`，输入位于 `core/src/test/resources/project-version-v2`。运行真实Git/恢复/导入须使用独立目标与新授权，不重放 [backlog](../backlog.md) 中原成功/未知操作。

## 旧编译问题记录模块退役（2026-10-28）

旧实体、DAO、服务接口/实现与 REST Controller 全部删除；中英文专用错误键、bootstrap
和测试 schema 建表段、旧说明及产品 ER 示例中的表/节点/关联一并清理。示例 JSON
可解析，表数从 60 变为 59，其余表身份保留。显式控制库清理脚本见
[20261028_remove_compile_problems.sql](../../../locode-background-apis/deploy/sql/20261028_remove_compile_problems.sql)。

专门核查现代前端 apps/packages/vendor 的 3361 个非依赖/构建文件：旧路径、类型、
服务方法、URL 拼接、客户端封装和 Bridge/MCP 均未发现调用。控制库已保存页面、接口、
流程和文档的 100 个文本字段中也未检出旧接口/表名引用；此检查不代表仓库外脚本的
调用审计。现有文件诊断、AI 按路径读取和 `/pm/issues` 反馈继续使用独立链路。

标准 JDK 17 下完成 core/reactor **clean install** 及后台 **clean package**，两次均显式
`-DskipTests=false`：反馈 Controller/Manager/DAO/H2 五类共 28 项、完整 Spring 上下文
2 项通过，无失败或跳过。前端 reader/hook/AppShell 三文件共 28 项通过。干净构建后
检查 core JAR 和后台内嵌 core JAR，均没有五个旧类，打包的 bootstrap 也没有旧表定义。

实际数据库操作仅针对当前后台已核实连接的控制库 `locodetest`：旧表 0 行，未发现
外键、视图、触发器、存储程序或事件依赖。后台换用新 JAR 后执行清理脚本，回读该表
不存在；未删除业务记录或修改项目工件。新后台 OpenAPI 564 条路径中无旧编译问题
路由，现用反馈路由仍存在；后台及 5173 前端代理的 loginConfig 均 code 0。

本机证据位于 `%TEMP%/locode-retire-compile-20261028/`：`precheck.json`、
`drop-result.json`、`verification.json`（新连接回读）、`removed-table-definition.sql`（空表结构备份）及后台日志；测试日志为
同级 TEMP 的 `locode-retire-compile-core.log`、`locode-retire-compile-backend.log`、
`locode-retire-compile-frontend.log`。没有执行仓库外数据库清理。
