# S01 冻结契约：归档、选择与接口

2026-10-02 用户确认按计划推进，本文件冻结一期合同。它与 [数据与引用矩阵](s01-domain-and-reference-matrix.md)、[持久化与操作合同](s01-persistence-and-operation-contract.md)、[活动调用与写入门禁](s01-active-callers-and-write-gates.md) 共同构成 S01 交付。后续实现以这四份合同为准；发现真实领域规则与假设不符时修订相应合同和 fixtures，不另起第二套归档或导入算法。

S01 不执行数据库迁移，不切换现有 API，不设置 Git/Token，不创建 TestDB 对象。领域正文继续由已有 codecs 维护；本步的 schema 与规范化 fixtures 用于冻结新格式，不能宣称现有 formatVersion 1 读取器已经支持它们。

## 固定业务边界

| 操作 | 来源 | 范围 | 写入与成功标准 |
| --- | --- | --- | --- |
| Git 保存 | 当前服务器开发态 | FULL | 冻结全项目 1～4；区分本地 commit 与远端同步，不改正式定义 |
| Git 恢复 | 同来源项目固定完整 SHA | FULL | 预览全量增改删、保护快照、事务恢复开发态；不执行 DDL/改正式事实 |
| 应用发布 | 已发布页面/API、可运行正式流程、真实 metadata | FULL | 不发布草稿；远端 commit/tag 验证完成且版本记录完成才 RELEASED |
| CURRENT 导出 | 已保存开发内容 | ALL/FULL 或 SELECTED/PARTIAL | 无需 Git/应用版本；冻结包只读下载，不产生 commit/tag |
| RELEASE 导出 | 当前项目 RELEASED 记录的固定 commit | ALL/FULL 或 SELECTED/PARTIAL | 不用当前 IDE 树或 DB 补正文；裁剪重算索引/摘要，不改原全量 tag |
| 包导入 | 当前目标上传的合法开发包/发布包 | ALL 或 SELECTED | 始终追加合并；不替换 ApplicationInfo、不删除未选内容、不自动操作 Git |

同一个包分别导入 B/C 是一期必需能力。每个目标分别上传、分别规划，项目主键独立，资源按各自授权绑定；不提供批量多目标调度。相同来源再导入同一目标复用可信映射，同内容复用，差异默认冲突，确认仅更新本次所选的已导入对象。不得凭名称认身份、自动创建副本、自动删除升级缺项或覆盖共享资源。

## 包与身份

包根只包含 `project-manifest.json`、IDE 对应的 `workspace/` 以及 `.locode/` 系统文件。正文路径按真实 parentId/name/fileType 计算，不按类型重排；必要祖先保留结构而不带未选兄弟正文。空目录保留，React 模块源码单独受控。无节点对象放固定补充位置并报告，不能据此新增在线“未分类”目录。

机器格式见 [manifest schema](contracts/project-manifest-v2.schema.json)。`formatVersion` 固定 2，不设 format 1 自动兼容。schema 只检查封套结构；文件 SHA、领域正文、引用闭合、真实归属和选择语义必须由读取器另行检查。

| 字段 | 冻结规则 |
| --- | --- |
| sourceProjectIdentity | 独立持久 UUID22，不是 applicationId、名称、路径或 Git URL；来源 A/D 相同原主键不混同 |
| sourceApplicationId / sourceTopUnit | 来源说明，不能产生目标授权；应用 ID 支持当前真实合同的自定义值 |
| snapshotType / packageScope | DRAFT 或 RELEASE；FULL 或 PARTIAL。Git 保存/恢复/发布只接受 FULL |
| selection | mode=ALL/SELECTED；requestedNodeIds、requestedObjectKeys、requiredObjectKeys、contextNodeIds。ALL 不接受选择列表；SELECTED 至少有一个节点或对象 |
| captureRevision | 一致性读的项目修订号，非负十进制字符串；与已有 workspace revision/baseRevision 字符串独立 |
| files | 每文件 path、bytes、mediaType、sha256；manifest 本身不进入文件 SHA 循环 |
| objects | 每个稳定 typed objectKey 仅一项，附 scope、sourceKey 和 definitions |
| definitions | 同对象可有 DRAFT/PUBLISHED/CURRENT/FORMAL_BASELINE，以及必要精确 version；locations 用 path、可选 pointer、role 定位正文/metadata/源码 |
| dependencies | fromObjectKey、toObjectKey、referencePath、dependencyType、required、可选 version；流程的精确历史版本必须命中相应定义；表 ER 摘要、API 发布时间等非流程 native receipt 原样保留，由目标适配器证明，不能当作 definitions.version |
| coverage | included/excluded/diagnostics；遗漏必须有原因。PARTIAL 排除是范围事实，不是目标删除指令 |
| contentDigest | 规范化业务封套 SHA256；不覆盖 createdAt/createdBy/captureRevision/contentDigest，自身不自引用 |

`objectKey={kind,portableKey}` 在一个包内唯一；持久映射再加真实目标租户/项目及 sourceProjectIdentity。kind 区分 page/api/module/role/table 等，禁止把同名字段的值放入无类型字典。portableKey 最长 128 个 Unicode 码点，这是索引容器上界而不是领域原键限制：不超过该上界且不占用保留 sha256: 前缀的标量稳定主键保留原值；复合键、合法长标量键和占用保留前缀的原键统一取 `sha256:` 加紧凑规范 JSON `{kind,sourceKey}` 的 SHA256 小写摘要，sourceKey 保留领域主键全部字段及原值，持久映射存 sourceKeyJson/targetKeyJson。Workspace 的合法节点 ID 最长 160，不能因索引上界缩短。实际 Flow 定义与 i18n 的复合键可能超过 128，不能直接拼接或截断。读取器重算复合键摘要，映射命中仍比对完整来源 tuple；摘要不能充当目标原生业务主键，目标复合字段保存在 targetKeyJson。不得将路径、显示名称或定义版本作为身份。业务局部代码、字典条目代码、msgKey 和普通正文不作任意子串替换。

同对象的草稿/正式定义不建立两个可变身份。表只有在真实 draft↔metadata 对应关系可证明时配对；否则独立身份并报告未配对，不按物理表名称猜测。正式定义或 metadata 作为导入来源说明，不伪造目标正式索引/物理数据库事实。

按对象 kind/portableKey、文件路径、定义 state/version 和引用键排序；JSON 对象键固定排序，业务数组顺序保持。正文使用 UTF-8；生成的规范 JSON 使用 LF，原始源码、Markdown 和原生正文按原字节保留 CRLF；捕获时间/审计值不写入业务正文。摘要封套采用紧凑规范 JSON（无多余空格、UTF-8、键排序）计算；实际文件 SHA 与 bytes 取保存字节，换行变化属于内容变化。FULL 与 PARTIAL 的范围/selection 纳入摘要，不复用原全包摘要。

路径拒绝绝对地址、盘符、反斜杠、空段、`.`/`..`、符号链接、重复 entry、Windows 大小写折叠碰撞及保留名称冲突。只允许清单里的文件；全部侧文件必须校验。未知 kind/版本/codec、领域非法内容和未解析必需引用阻断，不跳过对象后报告成功。

## 选择、依赖与追加

导出先取可信来源树与补充对象清单。SELECTED 节点属于来源项目，目录按 parentId 递归收全部后代；引用闭包只向必要目标扩展，不因其他对象反向调用所选接口而把它们一并导出。预览分别显示用户所选、自动依赖、结构祖先、相关配置和外部绑定；越权依赖阻断，不能隐式扩成 FULL。

导入先验证整个包，再规划实际子集。必需依赖要么在包内明确补选，要么绑定目标兼容对象；包外依赖只能绑定授权对象。聚合模块/角色/权限/上下文侧文件按所选对象和条目裁剪，不能借合并侧文件清空目标上下文或全部 RolePower。COMMON 模块固定绑定目标 `applicationId+'_common'`，目录不产生 moduleId。

目标目录固定为已有目录或根；落点、所选 key、闭合依赖、模块/资源绑定及确认更新都进入 fingerprint。来源路径仅创建所需层次，既有目录/文件和未选 tombstone/映射保留；同名碰撞要求改落点/明确改名，不按名字合并或自动加后缀。已映射节点不自动搬移。既有 singleton 无可信同源映射时保留/略过，必需引用无法绑定则阻断。

全量研发恢复与追加导入共用身份/引用核心、不同写集合。恢复允许预览内的移除，但不能级联删除 UserRole、成员、实例；有保护冲突阻断整次。导入写集合只有新增/复用/确认更新，不生成目标删除操作，所有选中 ID 预分配后再转换引用。事务同写项目内容、映射、revision/generation 与回执。

## DTO 与计划生命周期

DTO 使用专用字段白名单；不接受 ApplicationVersion/ApplicationInfo PO，也不接受任意服务器路径、topUnit、创建人、成功状态或目标 applicationId。路径中的目标由服务端读取真实 ApplicationInfo 后授权；version/operation/upload/plan 再检查用户、真实租户和项目归属。下述新增 revision/generation 一律以非负十进制字符串传输。

| 命令 | 必需字段 | 约束 |
| --- | --- | --- |
| Selection | mode、nodeIds、objectKeys | ALL 两数组为空；SELECTED 非空，拒绝未知/重复 key |
| SnapshotPlan | 当前目标路径 | FULL，不提供 selection；返回 expectedRevision/generation/expectedHead/digest |
| SnapshotCommand | planId、fingerprint、expectedRevision、expectedGeneration、expectedHead、idempotencyKey、note | expectedHead 是完整 commit 或明确的空分支状态，不能省略后盲写 |
| RestorePlan | commitId | SHA 固定、同来源/FULL、完整新增修改移除、资源与运行引用冲突 |
| RestoreCommand | planId、fingerprint、expectedRevision、expectedGeneration、idempotencyKey | 原计划全量开发态，无局部 scope，无正式发布或 DDL 开关 |
| ReleasePlan | versionLabel、note | 全量正式来源，标签项目内唯一，Git ref 合法；不批量发布草稿 |
| ReleaseCommand | planId、fingerprint、expectedRevision、expectedGeneration、idempotencyKey | 版本标签来自原计划，不允许执行时换标签/commit |
| ExportSourceQuery | sourceType，RELEASE 时 versionId | CURRENT 从服务器，RELEASE 从固定合法版本；返回可信树、补充对象、来源 revision/commit |
| ExportPlanCommand | sourceType、selection；CURRENT 的 sourceRevision / RELEASE 的 versionId | 冻结来源、真实范围与摘要；不创建 ApplicationVersion |
| Upload | multipart ZIP | user/tenant/current target/digest/TTL 绑定；仅暂存，返回树与基础诊断 |
| ImportPlanCommand | uploadId、selection、targetDirectoryId（根用 null）、moduleBindings、resourceBindings、confirmedUpdateKeys、expectedRevision、expectedGeneration | APPEND 固定，no delete/replaceApplication/createResource/copyNamespace |
| ImportCommand | planId、fingerprint、expectedRevision、expectedGeneration、idempotencyKey | 不再接受正文/新选择/新绑定，只有固定计划 |
| RetryCommand | operationId、idempotencyKey | 先核对原操作，只补确切缺项；不能重采样、重复落库或复用键改输入 |

命令封套可机器校验的最小规则见 [command schema](contracts/version-command.schema.json)。plan/upload 默认有效期 30 分钟，来源/目标、权限、绑定或内容变化立即失效；本期不开发 TTL 配置面板。下载只读有效 ExportPlan 冻结产物，重复下载不重采样。未决写操作的冻结产物保留直到结果可核对，不能按普通 upload 到期清理。

客户端写请求前持久保存 idempotencyKey。同项目同键输入摘要必须一致；超时未收到 operationId 时按原键查询，不能盲目重发找到 ID。结果未知时保持编辑冻结，成功重载，确认未落库/完整回滚才解除；重回项目先核对未决操作。幂等记录与 DB_APPLIED 的事务边界详见持久化合同。

## API 固定路径与返回

保留 `GitVersionController` 与 `ApplicationVersionController`，没有第三套交换控制器。详细路径采用主方案 API 表；本文件固定如下不可变规则，后续 DTO 命名可依仓库习惯调整。

用户已确认旧公开接口未实际使用且无其他调用。以上仅保留控制器分工，不承诺保留旧 endpoint、DTO 或方法；不符合本合同的直接改造或删除，内部依赖、测试、文档同步替换，不增加兼容别名。可满足新目标的 codecs、Git 操作和领域转换能力优先复用。

- `/app/git/{applicationId}/config` GET/PUT、`connection-tests` POST：仅 HTTP/HTTPS Token；读取只给 hasCredential/脱敏配置，秘密仅受保护写入。
- Git 的 `snapshot-plans/snapshots/restore-plans/restores/syncs` POST；`status/commits/commits/{commitId}/diffs` GET：全量项目合同，读取不 checkout 共享分支。
- `/app/version/{applicationId}/release-plans/releases` POST，`releases`/`releases/{versionId}`/`releases/{versionId}/archive` GET：最后一项为固定版本整体 ZIP。
- `export-sources` GET、`export-plans` POST、`exports/{planId}/archive` GET：CURRENT/RELEASE 共用，开发交换无 Git 配置门禁。
- `uploads/import-plans/imports` POST：可整包/子集，固定当前目标追加。
- `operations?idempotencyKey=...` 和 `operations/{operationId}` GET，`operations/{operationId}/retries` POST：所有版本/Git/导入操作共用状态查询，仍授权原用户/目标。

JSON 沿用 `{code,message,data}`；分页沿用 PageQueryResult，不设计另一种游标协议。预检 data 至少有 planId、fingerprint、expiresAt、来源/目标修订、范围、diagnostics、canExecute、changeCounts；诊断包含 code、objectKey/路径、severity 和可处理原因。计划有 ERROR 不可执行。操作结果包含 operationId、operationType、state、phase、dbApplied、commit/tag（适用时）、counts、error、canRetry；发布 state 与 operation state 分开。

文件下载直接返回授权 ZIP 与安全文件名/内容摘要，不包装服务器路径，不含 Token，也不需要新短期凭证系统。失败沿用 ObjectException 与 zh_CN/en i18n，S02 起按领域添加具体键，不把新中文硬编码到控制器。

## 验证向量与后续接入

[测试资源](../../../locode-platform-core/src/test/resources/project-version-v2/README.md) 包含规范化全包、类别子集包、同来源/跨来源身份、草稿/正式、无节点、表、角色 A/M、scope、字典树、本体与精确版本依赖、普通正文保留及 5/6 排除案例。它们是合成契约 fixtures，不是已创建的 TestDB OA，也不是实际运行的页面/API/流程。

执行 [契约校验脚本](../process/scripts/validate-s01-contracts.mjs) 检查 schema、全部文件 SHA/bytes、封套 digest、typed keys/引用闭合、选择语义、反向依赖不扩张、A/M 类型、普通正文以及 B/C 映射独立的预期向量。schema/fixture 校验通过只证明 S01 合同自洽；S03/S04/S07/S11 要用实际采集器/codec/读取器/映射事务实现同一向量，不能沿用 S01 脚本结果冒充功能测试通过。
