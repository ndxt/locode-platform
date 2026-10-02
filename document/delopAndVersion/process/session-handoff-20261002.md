# 项目版本与发布：会话交接（2026-10-02）

用户最新指示（2026-10-02）：已授权提交并推送本任务代码，排除无关 metadata/process/task-histories.md。继续在当前会话执行；不按小切片主动换会话，只有频繁上下文压缩使当前会话效率明显降低时才另起会话。以下“下一起点”是工作顺序，不是停止本会话。

本记录持续更新当前会话的实际状态。检查点 `12746d1af` 及恢复提交 `6c36664e4` 已推送；恢复持久编排、准确结果树/DB_APPLIED 同事务、前向 Git/原操作重试、公开路由与 Restore/diff UI 已接线。随后冷 Git 缓存、资源/精确版本导入 UI、在线旧同步清理、严格 no-op 及 MySQL 迁移表达式修复已定向验证，本轮统一提交以 Git log 为准。三类 DDL 已实际应用，新 API 已在本地部署，登录/5173 代理/实际拒绝检查通过。下一工作顺序是确认 TestDB 位置后实际验收；不同时间测试有重叠，不能相加当作一次全套通过。

## 先读及用户确认

先读根 AGENTS.md、本记录和[当前进度](project-version-and-release-progress.md)。修改现代前端前读 locode-www/AGENTS.md。按需读[实施计划](project-version-and-release-plan.md)的 S08/S11/S12～S15、[方案](../Description/project-version-and-release-design.md)、四份 S01 合同、[写入口审计](s08-write-gates-audit.md)及[架构背景](../../platform/Description/architecture.md)。不要重做全仓审计。

- 一期管理第1～4类；第5～6类运行/业务数据不进包、不在恢复/追加时改动。
- Git保存、同项目恢复始终FULL；正式发布以已发布页面/API/流程及表元数据为准。开发内容和固定发布包可整体/部分导出，包可部分追加到现有项目；同包分别导入B/C主键独立也是一期验收。
- 产品无SSH，只HTTP/HTTPS Token。用户最新已授权业务代码提交并推送配置的代码 origin；这不改变产品 Git 传输能力。真实测试Git写入按隔离方案。Git远端不可达可记录跳过，仅实际访问必要时才检查VPN。
- 未上线，不加历史兼容、别名路由、旧格式读取或双实现。不合目标的接口可直接改造/删除，合适的已有实现优先复用。
- Git保持数据库原生JSON对象，最多JSON↔文本，不用业务codec、不拆React源码、不转换正文字符串；只有导入按声明类型/路径换主键及引用。
- 所有文件JSON，包括workspace其他JSON、表结构、元数据和manifest，统一Fastjson2 PrettyFormat。Git/ZIP使用同一份美化后的字节及SHA；内层字符串不二次解析。内部紧凑摘要不属于文件出口。
- workspace保持IDE层级和名称；非JSON文件名的原生JSON BODY追加.json，例如sample.page.tsx.json。固定.locode目录放workspace本身、节点、配置等。
- 控制投入，不新增后台worker、租约/自动恢复、跨标签协调等二期框架。已授权工作持续推进，只有必须用户决策才询问。

## 工作树、环境与秘密

- 仓库 D:\projects\centit\locode-platform，分支 master，检查点 **12746d1af**（305 文件）及 **6c36664e4**（38 文件）已推送代码 origin/master。后续冷 Git/UI/no-op/迁移修复统一提交的最新 SHA 以 Git log 为准。不要 reset/clean/重新检出，勿漏未跟踪实现。
- document/metadata/process/task-histories.md 是无关用户修改，保持原样、提交排除。版本任务的task-histories原为GBK/GB18030，不为清空格整文件转码。
- 未pull/sync/切分支。已核实并备份、停止8080旧API PID13204；双阶段构建后启动新Java17 API PID1192，登录及版本接口直连/5173代理通过。每次停服务前仍须核实当前实际PID/命令。流程定时任务关闭，不启动已删除5180独立IM。
- Java17路径 C:/Program Files/Eclipse Adoptium/jdk-17.0.18.8-hotspot；Maven3.9.8，本地repo D:/appdata/maven3/repo。Maven由根代理统一执行，防止代理争用target。
- 前端依赖此前正规修复，当前部署前又执行 pnpm install --frozen-lockfile 成功，58workspace，锁文件未变。不手工删/重建junction。
- API打包前核实并停止现有后端，先core reactor install再API package。pull/sync/切分支后重启还必须按AGENTS安装前端依赖。skipTests打包不算测试通过。
- 秘密、DB备份、日志在受ACL保护的 C:/Users/codef/.locode/version-work/2026-10-02/，包括git-token-input.private、git-credentials-key.private、db_connection.py、local_api_client.py。安全读取即可，不输出、不进文档/提示词/Git，不再让用户重复提供Token。
- 测试HTTP clone URL为 http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo.git，曾只读验证项目703/main/读取权限；无远端commit/tag/push验收。
- 当前MySQL为192.168.134.250:30308/locodetest，89项目含隔离probe，无TestDB。有权5项目S02配置迁移已做，其他83保持不变；Git配置DDL已应用。
- **operation、import_mapping、release三个20261002新DDL已在真实库应用**。先只读预检/私有备份，克隆原结构的隔离演练中每脚本执行两次后才实际迁移；原89应用身份/计数和原版本0行保持，没有回填83项目。私有实际备份为 schema-applied-20261002-205454-009e49a8，隔离演练为 schema-20261002-205100-4bc106e1，均在上述private目录。MySQL8.0.30，max_allowed_packet50MiB；不能把256MiB包上限当实际DB传输容量证明。
- 隔离配置probe DVConfig_20261002真实HTTP配置验证通过，最终清凭据/禁用Git；不是TestDB/OA。测试扩展未知字段不可假定已分类可导出。
- TestDB位置已明确询问：在现locodetest新建隔离TestDB/B/C，或使用用户提供的已有TestDB后端；仍待答复。独立源码/迁移/部署已完成，不能擅自认定测试目标。T01只有离线准备，没有真实OA。
- 浏览器曾被协议安全策略拒绝读取本地页面，未绕过；不能换浏览器/CDP/raw UI绕过同一拒绝。DOM单元/API验证不等于实际UI验收。

## 实现及验证

### S03～S10 核心保持

ProjectSnapshotManagerImpl、DatabaseLoader、ProjectArchiveIO 和 manifest v2 保持原生 FULL/PARTIAL、typed 引用、依赖闭合及统一 PrettyFormat。旧 codec/artifact-index/源码拆分已删除。FULL 保存实际 workspace 文档原始 docContent 和原生节点，PARTIAL 不带全 workspace 覆盖体；恢复重建控制，不执行来源 outbox/archiveSources。

GitRepoManagerImpl 采用 identity/仓库地址定位 bare repo、物理锁、完整树内存提交、40 位 SHA、HEAD CAS、固定 tag、非 force 推送；无 checkout/reset/pull。冷仓库获取仅 HTTP/HTTPS Token 原远端对象，FULL原生身份/租户/类型验证后推进私有refs/locode-cache，刷新不改本地branch/HEAD；冷写从原远端head向前创建本地CAS。读/diff只返回manifest管理树，写保留非管理普通文件并拒绝碰撞。ProjectGitManager 有冻结快照/历史/原文/diff、持久 ZIP 及原产物重试；Release/Exchange 有正式包发布、CURRENT 独立 Git 交换和固定 RELEASE 部分选择。S03～S10 曾集中 159 项全通过，本轮未全量重跑；不代表当前全仓或实际环境验收。

新接口在 `/app/git/{applicationId}/...`、`/app/version/{applicationId}/...`。后者已有发布、导出/上传、导入计划/执行、恢复计划/执行及操作查询/重试；RESTORE 重试按原 operation 分派，执行严格七字段。

### S08 当前列明实际写入口已接线

- 共同 App 行锁、原 identity/generation/权限、同平台事务 scope：CONTENT 一次 revision+1，VERSION 一次 revision/generation+1，REUSE 不计数。嵌套不能扩展 App 或升级模式，并重新检查本次资源配置权限；BIGINT 按数值比较，已测大于 JS 安全整数的值。
- Workspace commit/reconcile、持久 outbox、页面/API/流程/ApplicationDocument 26 写入口、资源绑定与 migration 分块，均保留原代数。设置、Module 三写、FlowModule 十二写、OptScope/I18n 各三写及 ontology 六写已接。定位在 App 锁前 NOT_SUPPORTED，锁内重新核真实原键归属；H2 不是 MySQL read-view/gap/collation 证明。
- Role/RolePower 六组实际写使用 `X-Project-Generations`。租户全局角色锁实际租户全部 App，任一未迁移 App 拒绝，不自动迁移。只给真实受原生 A/M 权限、Flow RO 或 ontology policy/propertyRule role 引用影响的 App 计数；UserRole 为运行配置。新增真实角色/应用 writeState GET；前端授权读取时冻结 map。
- `ProjectResourceWriteManager` 覆盖 table/meta 增改删、批量列、回退、发布、结构同步及 relation 旧、新端点。按实际服务及绑定 App 集合锁 App→服务→表/meta/relation，重核原租户/权限/归属；只实际改变服务所关联 App 计数。基线 GET `/res/service/{serviceId}/write-state`，写入必需 `X-Project-Generations` 的 canonical string map，发送时不 GET。资源关联建立/移除也锁同一服务行；原生 LOB 参与摘要，成功或异常回滚后清缓存，防未提交内容泄漏。
- `updateViewSql`/`updateFromSql` 仅内存解析，不是 DAO 写。metadata 发布预览已删除 GET 自愈写；明确受门禁发布后才变 S。已有 DECIMAL precision 和缺失 PK 发布行为保留。正常发布仍有平台外 DDL 副作用，恢复/导入不调用它。
- 当前对应 Structural3、Ontology3、Resource5、Role5、Gate16 和 typed dynamic references4 均通过，详细集中轮见下表。Restore 编排/路由已接并有定向验证；S08 尚未完成真实环境跨入口验收，不称全部设计操作已上线安全。

### S11 导入收尾

- 原 Plan/DraftSource/DraftWriter/Apply/ImportManager 已接真实追加事务、typed 证明、原 mapping CAS、一次计数和 DB_APPLIED。计划八字段不变：uploadId、selection、targetDirectoryId、moduleBindings、resourceBindings、confirmedUpdateKeys、expectedRevision、expectedGeneration。执行五字段为 planId、fingerprint、idempotencyKey、expectedRevision、expectedGeneration。
- Apply 原七项已通过；fixture 补正常 tombstone 字段后，H2 DOC_CONTENT 改为真实 longtext 对应 CLOB，assert 对照捕获的完整原 tombstones，未削弱生产校验。真实 Configuration DAO 两项通过。
- 新增同一原生包分别真实规划并 apply B/C 的 H2 用例：模块/目录独立分配主键、真实 DAO/映射提交、各自一次计数、未选 sentinel 保留。资源授权证明仍是 fixture seam；仅是该范围的 H2 证据，不代替完整 1～4 类 MySQL/UI B/C 验收。Apply 现八项最终全通过。
- ImportManager 编排仍 NOT_SUPPORTED：相同幂等键先返回原操作，DB_APPLIED 重试只补回执，不重落库。APPEND 不删除未选内容、不扩大源包 W 授权、已有共享表/关系绑定只能 REUSE。

### Restore 原键事务、准确结果冻结与持久编排已接

`ProjectRestoreApplyManager/Impl`、`ProjectRestoreDraftWriter` 已编译。最新 H2 16 项全通过：同项目原键 CREATE/UPDATE/REMOVE/REUSE、普通草稿与 workspace 控制重建、一次 revision/generation、真实 DB_APPLIED 日记同事务、日记后异常完整回滚及原计划重试；保护包/目标漂移拒绝、真实 UserRole/正式模块/共享表阻断、来源新增绑定不能证明已有未授权表、先证明旧表再移除资源关联；仅 archive workspace 控制变化不制造业务变更，锁内配置 revision 严格复核。

`ProjectSnapshotManager.captureInVersionTransaction(appId,user)` 是内部 FULL DRAFT 采集入口：MANDATORY、要求已有 VERSION scope、复用真实 loader/assemble；markChanged 后按 gate.projectState 预计计数采集，读取自己的未提交原生正文。已在实际 Apply callback 内使用，并把准确 UTF-8 tree/树摘要/捕获计数与 DB_APPLIED 同事务存原 operation CLOB。普通 metadata/result 限额保留，大树不可变并受统一包限制；公开回执隐藏树/路径。原 capture 继续 REQUIRES_NEW 一致性只读，不能用它采未提交恢复结果。

`ProjectRestoreManager/Impl` 已固定历史 SHA、源/保护两包及配置/仓库 key/HEAD，先持久两包再实际 TX；DB_APPLIED 后以确切恢复结果创建 ZIP 和前向 commit。Git 失败派生 DB_APPLIED_GIT_PENDING，重试只补原产物/原 Git 阶段，不再次恢复或采后来编辑。已有树损坏、已登记 ZIP 缺失/损坏及配置/generation/HEAD 漂移拒绝测试；数据库事务没有 ZIP/Git/文件 IO。合同、公开路由、恢复预览/显式确认、基础双 SHA diff 与真实 clean replacement 已同步。未知回执仍保留原身份和冻结；恢复 DB 已应用与 Git 待补分开呈现。

### 前端与 MCP

- 版本工作台入口95和 Git/发布/导出/导入四页签保持；新增明确更新确认→用原 revision/generation 重新预检、逐对象动作及原操作状态核对。只有确认 FAILED 且未应用才允许结束本地 pending。已修 Git 状态读取与快速切换原文竞态。
- 真实 `withProjectReplacement` 已接 shell/VFS/editor/preview：POST 前 clean tabs、maintenance wildcard、持久 outbox.recover/冲突校验；DB_APPLIED 原回执 generation 校验后 snapshot 读取、IndexedDB CAS 原子替换正文/节点/代数，关闭 clean 文件 tab，保留工作台。原回执重试不重复替换；unknown/刷新失败冻结并保留原幂等信息。
- 成功 replacement 后轮换 native DB client/context epoch，旧异步任务保持原 client/map；新宿主读取建立新基线。资源读取响应跨 replacement 拒绝；缺实际服务/App 基线或旧、新端点证明，发送前拒绝且不发 GET 补值。Role、ontology 活动前端也已接原冻结 header。
- 前端 App.tsx 已确认完整并通过 Prettier；未恢复旧文件。API 过期 tracked context.js/index.js 保持删除，TS 为实际入口。
- MCP 剩余 stage fixture 按当前合同修复，generation/共享 map/receipt 保护、意义测试、README 与活动 skills 已同步。最终 **627：626 通过、1 既有跳过、0 失败**；typecheck、目标 Prettier、diff 检查通过。首轮 Windows stage lock EPERM 单独重跑通过，最终全套无该失败，没有放宽锁。
- 包外文件、资源/关系typed原键、精确版本及明确更新确认已接并测试；RolePower tuple明确区分roleCode和roleCode+optApiId。在线Locode旧gitlab-sync注册和可写删VFS adapter已移除，独立OAuth工程用途保留。实际浏览器/完整联调仍缺，不将源码/DOM测试当页面验收。

## 本次实际验证

Java 均 JDK17/UTF-8，Maven 显式 `-DskipTests=false` 与 `-Dsurefire.failIfNoSpecifiedTests=false`。root 统一运行；各轮有重叠，不汇总为最终全仓总数。除 MCP 外日志均在上述受保护 private 目录。

| 日志/切片 | 实际结果 |
| --- | --- |
| s08-s11-current-compile.log | core reactor 全源码 compile SUCCESS；随后测试编译覆盖本轮新增源码 |
| s11-apply-config-current-retest.log | Apply7 + ConfigurationDAO2，9/9、0 跳过 |
| s08-c-gates-final-tests.log | Gate14、Role4、Structural3、Resource5、资源绑定/原 Manager12，38/38、0 跳过；Gate/Role 后续新增以最新轮为准 |
| s08-metadata-current-retest.log | MetadataLayersH2 42 + Receipt1 + Index9，52/52、0 跳过 |
| s11-bc-s08-ontology-current-tests.log | Apply8 + Ontology3，11/11、0 跳过 |
| s11-restore-gates-final-tests.log | 当时35项中 Restore10/typed references4通过；Gate1 assertion、Role5 schema fixture失败，已修并重跑，不称该轮成功 |
| s08-gates-snapshot-final-tests.log | Gate16 + Role5 + SnapshotManager14 + DatabaseLoader7，42/42、0 跳过 |
| s11-apply-restore-config-final-tests.log | Apply8 + Restore13 + ConfigurationDAO2，23/23、0 跳过 |
| core/target/mcp-generation-final-tests.log | 627：626通过/1既有跳过/0失败；typecheck通过 |
| 前端定向 | shell7文件192通过；最后 native client/shared gates34再通过；editor-ui55、preview45、core/IndexedDB11通过；API18、permission88、授权binding24/host1、本体123通过（部分重叠） |
| 前端静态检查 | shell/preview、API/admin/permission/ontology等相关typecheck，23个replacement相关文件及11个授权相关文件Prettier通过；范围diff检查通过 |

此前三项 dev origin 失败已修复：本地 VITE_APPLICATIONS_ORIGIN 泄漏与非直接 import.meta.env 读取绕过测试变换；直接读取、显式隔离及两项优先级回归共 23/23。之后正确整包发现缺 FILE_TYPE_EXTENSIONS 的 mock suite 和漏 captureDatabaseGeneration 的参数断言，已补完整真实导出和原请求合同。恢复提交时 shell **43 文件/726 测试全部通过**（maxWorkers=4）；日志 `C:/Users/codef/AppData/Local/Temp/locode-s12-full-shell-20261002.log`。无需用户改环境或本地配置。恢复两轮 Maven 各 31/31，日志为 `restore-durable-tree-current-tests.log` 与 `restore-orchestration-current-tests.log`。后续最新修改仅补相应定向测试，未再声称shell整包或全仓Java通过；fixture没有通过削弱门禁解决。

### 最新连续收尾及实际部署验证

严格 no-op 已贯通后台和真实VFS：已知IMPORT/RESTORE DB_APPLIED、changed=false Boolean及原 expected/applied revision/generation全部吻合才释放clean guard，不重新读snapshot/adopt代数/关闭tab/轮换client。未知、缺字段、错类型或矛盾证据继续冻结；Git待补保留原operation marker。所有有变化的replacement继续要求原代数推进。

| 最新证据 | 范围/结果 |
| --- | --- |
| git-cold-restore-current-retest.log | Cold9、Git原生5、Restore编排12，共26/26、零跳过 |
| git-release-exchange-noop-retest.log | GitManager4、Release H2 7、Exchange5通过；本轮新no-op fixture错误已在下行纠正重跑 |
| operation-noop-current-final.log | Operation Manager10/10、零跳过，包括显式Boolean与原计数公开投影 |
| S14定向 | shell binding/VFS42/42，preview导入UI/registry/hook/adapter35/35，最后RolePower复合键DOM计划7/7；相关typecheck/Prettier通过，计数有重叠 |
| 应用构建 | shell/preview production build成功，仅已有chunk警告；在最后RolePower tuple小修前，之后已做7项定向及preview typecheck/格式检查 |
| SQL表达式回归/真实演练 | 23断言通过；保留精确CHECK语义，只规范实际MySQL反斜杠引号呈现。三脚本隔离执行各两次通过，7临时对象0残留 |
| 实际DDL/部署 | 三脚本已实际应用；core install/API package成功（skipTests非测试证据）；pnpm frozen install成功，新API PID1192 |
| 实际HTTP | 原授权登录，probe直连及5173代理12 GET通过；原键NOT_FOUND不算真实回执。Restore分支名/残缺执行、设置写缺generation拒绝且计数/名称保持 |

没有执行真实项目恢复/导入/发布、产品远端commit/tag或OA/B/C操作。上述本地probe与H2不替代这些验收。

## 当前会话继续执行顺序

1. 读取本记录/当前进度/AGENTS，保留工作树及未跟踪文件；核实实际服务。Apply/配置 DAO、MCP、真实 replacement 已通过，不重做原切片或全仓审计。
2. 冷缓存、Restore准确持久结果、no-op、导入UI和旧在线同步清理已完成当前定向验证，不重做。源码/迁移修复按用户授权统一提交推送；两个既有task-histories始终排除。
3. 等用户确定现locodetest新建隔离TestDB/B/C或已有TestDB后端后，按既定T01建立真实内容/运行基线和同包部分追加；无需用户手工修测试或重建。
4. 验收真实MySQL同项目恢复/故障阶段重试、跨入口旧任务拒绝以及第5/6类运行数据保持。没有可用测试目标时不擅自改已有业务内容。
5. 执行真实HTTP Token冷历史/前向保存/正式tag/下载及浏览器验收。T01需三个页面、六组接口、两表、一步审批、B0/D1和B/C未选sentinel；运行行另备不归档，不能用配置probe或当前H2代替。

代码检查点 `12746d1af`、`6c36664e4`已推送，最新后续提交以Git log为准；没有pull/sync/分支切换。三类DDL和新API已本地部署并完成登录/代理/拒绝smoke；未执行产品远端Git写入、真实OA/B/C或浏览器验收，不能称S08整步或一期交付。继续当前会话，只有频繁压缩明显降低效率时使用[备用首条提示词](next-session-prompt.md)。
