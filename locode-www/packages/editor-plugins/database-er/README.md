数据库设计文件统一通过 Files 面板创建、打开和维护。数据库插件仅提供 ER 画布、分组上下文和资源连接编辑命令；连接编辑模态框由共享应用的工作区对话框区域挂载，不依赖某个侧栏被选中。切换工作区会取消未完成的模态请求，迟到响应不会打开旧工作区的草稿。

字段详情使用公共 `@shenbi/editor-ui/editor-drawer` 框架，与本体论共用标题、标签、关闭与调高操作及高度计算。`TableManager` 独立维护字段草稿、元数据配置及保存/发布逻辑。抽屉实体背景使用现有 ER 主题变量，避免画布网格透入标签区。

字段类型来自 `@shenbi/schema` 的 18 种通用类型，单列、批量、管理属性及 ShenBi 共用合同，不提供 `list`、SQL 类型名或旧版本别名。自动增长选择 `identity`，自增和非空状态由类型派生；主键独立选择，目标数据库的 identity 限制由现有 DDL 校验。`fieldType` 保留逻辑语义，`columnType` 表示物理类型；当前 JDBC 数据经现有方言规则投影后参与比较，H2 的 SQL 类型 DATETIME 按其 TIMESTAMP 同义类型比较，不影响其他方言。长度与精度只在有意义的类型上编辑；金额为 (24,4)，fileId/enum 长度为 64。

DDL 标签通过只读宿主命令 `locode.database.readTableDdl` 读取已保存设计的完整建表 SQL 和设计对比正式元数据的发布 SQL，使用子标签切换查看；有发布 SQL 时默认显示发布 SQL，否则显示建表 SQL。两者分别复用后端 `/res/table/sql/{draftTableId}` 与 `/res/table/publish/sql/{draftTableId}`，建表语句使用目标表所属数据库的实际方言，已发布的表和已保存的新表草稿都可读取。发布 SQL 返回空数组时显示无需执行 DDL；读取失败单独显示错误，不当作无差异。未保存的结构或属性须先保存再读取 SQL，切表、刷新或草稿基线变化会清除旧结果，迟到响应不覆盖当前表。该页不执行 SQL，实际发布仍须独立预览和确认指纹。

底部详情首个标签为“属性”。新建且未发布的表可修改表代码与所属数据库，草稿 ID 保持不变；已有正式元数据的表即使物理表缺失，也禁止变更这两个身份字段。表代码输入自动大写。逻辑删除、更新版本、全文检索、操作日志使用 `MetaTable` 配置：未发布时保存在既有 `TableStruct.metadataJson.orm`，首次发布转入元数据；正式表保存属性直接修补 `MetaTable`，同时更新既有草稿 ORM，避免下次结构发布覆盖业务配置。

选中连线打开同一底部属性抽屉，关联名称和 `relationDetail` 字段映射仅保存到设计文档。根据两端表的数据库身份，同库关系画实线，跨库关系画虚线。“发布关联信息”只列出同库关系，要求两端正式元数据已存在。发布按父表、子表、关联名称复用已有记录，后端在父表锁内去重并拒绝跨库关系；发布关系不会创建或替换其他设计文档，反向工程和表结构发布不会覆盖已发布关联，关联快照差异不影响表结构发布状态或撤销差异。

顶部提供新建、反向工程、撤销变更、发布，以及表属性、字段属性、草稿增删字段四项批量操作。操作范围冻结为指定数据库、当前数据库/分组/搜索筛选的视图或所选节点；范围不取决于缩放与可视区域。

反向工程只更新正式元数据，保留草稿正文及业务配置；物理表缺失时将元数据标记 W、草稿标记 N，供后续发布重建。撤销经预览从正式元数据恢复字段、ORM，并实时读取索引与视图定义，不执行 DDL；物理表缺失或新建草稿返回跳过原因。发布预览返回 SQL、元数据前后值和指纹，执行只接受确认过的指纹，并要求正式元数据与当前物理列结构一致。DDL 失败停止批次，结果未知不重放。成功写入后的刷新失败显示警告，不改成写入失败。

Shell 扫描与 ER 页面共用 `compare.ts` 的物理结构比较。默认值按后端 `TableDdlDefaults` 的规则区分无默认值、SQL 字面量和表达式；空字符串 `''` 与无默认值不同，`'CURRENT_TIMESTAMP'` 与表达式也不同。H2 Unicode 与 SQL 转义引号按字面量解码；只有已知 MySQL 物理字符字段的 JDBC 裸值按字面量处理。MySQL 设计默认值中未加引号的 `TRUE`/`FALSE` 按原生数值常量 `1`/`0` 比较，带引号的同名字面量保持独立；保留原始 SQL 供编辑和发布使用。物理比较不涉及中文名、说明或字段业务配置。

索引 Diff 沿用后端已有的新增/变更索引范围，以实时物理索引作为比较依据；草稿未声明的物理索引不会因此被删除。视图 SQL 与实时定义比较，仅统一首尾空白和末尾分号，不推断不同 SQL 等价。发布确认指纹包含预览时的物理索引、视图及 SQL，确认后再发生变化会拒绝执行；正式元数据未保存这些结构的历史基线，因此不宣称完整索引历史漂移检测。

草稿与正式元数据的状态比较包含表中文名、说明及四项业务属性，复用属性编辑器的值转换；分组和位置不影响结构状态。正式表说明不由自动生成的 `tableSummary` 替代，空说明保持为空；正式字段的 `fieldType=identity` 派生自增状态，即使物理类型显示为 BIGINT。文档加载和结构回读将这些值投影到节点，配置仍以来源快照与 API 为准。元数据字段配置保存将实际改变的业务属性同步到既有草稿对应列，保留草稿结构及未改配置，后续结构发布或缺表重建不会撤销这些修改。表和字段代码在输入、节点加载、单表保存、批量操作以及从元数据恢复草稿时统一为大写，中文名、默认值和业务属性文本保持原值。画布优先显示字段属性名，属性名保留原大小写；详情与提示中的字段代码使用大写。

V2 `tableDesign` 以 `resources[]` 和每表 `resourceId` 支持多库同屏。画布节点 ID、草稿 ID、元数据 ID 独立；只在明确来源下转换。文档 `docId` 标识布局及成员集合，共享数据库不共享布局。打开仅加载所引用的表；保存通过 VFS 版本校验写入该文件，不按数据库挑选文件。旧格式由独立迁移器保留布局、来源与扩展字段。跨库关系仅展示，不生成物理外键。

单文件导入、导出及历史恢复统一使用控制台“版本管理”。ER renderer 通过现有 `registerWorkingDocumentHandlers` 读取最新设计正文，复用保存时的节点位置合并和 V2 序列化，读取本身不写后台。导入和恢复保留目标文档身份与本地修订，进入编辑器撤销历史并标记未保存，不隐式保存草稿、元数据或发布到物理库。只读、工作区维护、设计文件保存中及表编辑器存在未保存修改时拒绝替换；宿主正文回显保持导入历史，切换标签后从宿主快照恢复，真正的外部正文更新重置历史。

页面新建/字段保存和 Agent 保存均写入唯一 `F_TABLE_STRUCT`，保存文件不会替代共享草稿保存。字段及未发布表属性编辑开始时保留回读的 `draftFingerprint`，保存提交 `expectedFingerprint`；后端在表锁内核对，不接受缺少或过期的基线。冲突保留未保存输入，须刷新并核对最新定义，不自动重放。重新打开/激活设计文件强制读取共享草稿并 Diff，受保护的编辑内容不会被扫描覆盖。异步扫描在读取和上下文写入的等待边界核对版本，过期结果不能覆盖新缓存。

字段抽屉和工作区保护集合共同记录未保存、保存中、生成中状态。结构操作使用工作区锁，跳过受保护目标；工作区切换时释放缓存，迟到读取不得重新填入已失效缓存。

测试入口：包内 Vitest 覆盖执行器、面板、画布与抽屉；`apps/preview/e2e/er-batch.spec.ts` 使用真实 ER 组件和隔离 HTTP 数据验证顶部操作，无真实业务库写入。该测试页面不是生产构建入口。

资源画布首开先绘制 `ErCanvasLoadStatus`，再读取与初始化图形；缓存命中也保留首帧反馈。读取失败可重试，刷新时保留原画布，空库与失败分别展示。

`TableDataPanel` 负责正式表数据的分页、字段筛选、中文列头及行增删改查。表格正文独立滚动，实测可用高度与表头高度生成 `scroll.y`，横向滚动条、保存栏和分页留在面板视口内。操作列固定在右侧，预览、编辑、删除三等分显示。右侧详情栏提供整行记录和完整字段值视图，支持拖动宽度；窄面板上下排列。

双击或 Enter/F2 编辑单元格，Enter 确认输入，Tab/Shift+Tab 移动，Esc 取消当前输入；长文本和 JSON 在详情栏编辑。`useTableDataEditing` 以完整主键和新增行临时 ID 管理多行暂存，保留类型感知输入、NULL/默认值及大数精度。新增、修改、删除均由“保存修改”统一触发，删除标记可撤销。保存先校验，再按首次修改顺序逐条提交；成功项立即出队，明确失败项和未提交项保留，结果未知项先刷新核对且禁止自动重放。新增回调透传后台生成主键，提交后统一回读数据库默认值。后端逐条 CRUD 不具备整批原子性。

数据页首次打开后保留挂载，切换表结构/DDL 不丢查询和暂存状态，元数据暂不可用也保留修改并禁用提交。分页、筛选、刷新、换表和关闭抽屉共用内部 `TableDataLeaveGuard`，提供保存后离开、放弃修改、继续编辑；保存失败不离开。业务记录保存与 ER 结构保存/发布相互独立。`ErCanvas` 通过 Shell 的 `resolveTableDataSource` 只读刷新目标表元数据身份，避免旧表设计缓存或表名大小写导致蓝色表没有数据入口；翻页复用解析结果，显式刷新重新查询。所有数据请求仅使用正式元数据 ID，不自动同步结构或发布草稿。

插件经回调和宿主命令访问数据，不直接请求后端。Shell 写前重新校验应用资源、正式表 ID、只读标记和完整主键；修改仅提交变动字段。无主键或不能精确表示的主键禁止改删；二进制字段仅查看。超时不重放写请求，保留表单并要求刷新核对。现有后端不返回可靠影响行数或并发版本，因此不宣称行级乐观锁。`apps/preview/er-data-e2e.html` 为内存隔离验收入口，不进入生产构建。

`apps/preview/e2e/er-data.spec.ts` 覆盖真实 ER 面板的滚动尺寸、三等分操作列、行内多行保存、详情栏/深色主题/窄面板、换表关闭保护与部分失败重试；仅操作内存数据。

## Platform display locale

The `pluginDatabaseEr` namespace covers fixed editor controls, connection forms, groups, table and relation properties, column configuration, record editing, batch previews and frontend feedback. Components subscribe to locale for presentation; stores, edit sessions, protection fingerprints, selected rows, query filters, request scopes and document/history identities remain stable. Module-level UI options and operation messages use live getters; local keyed feedback and validation errors render in the current locale.

Database/table/column labels, record values, connections and credentials, raw metadata dictionaries, SQL, backend messages and operation log bodies are user or backend data and remain verbatim. Canonical seeds such as 未命名数据库, 新分组 and the generated primary-key comment 主键 are preserved in saved documents. Built-in field-type captions are selected explicitly by logical type code; enum/value/type codes never change.

V2 设计加载及序列化共用 Schema 的规范来源检查。普通文档保存由原生 tableDesign write guard 对新建或变更来源重新读取并核验实际共享表、应用资源授权、完整字段和草稿指纹；旧正文中完全未变的来源只作保留基线。保存仍只改变所选文档，不创建共享草稿、不执行 DDL、不刷新全局待提交队列。

当前已存的 V1 原生文档通过现有纯转换器打开，先转换再按 V2 Schema 检查；规范 V2 输入仍先检查，不能靠转换清洗非法结构。同一文档正常保存时提交 V2，保留原 docId、成员、布局、来源和扩展字段。后端只对数据库中原有 V1 正文建立只读比较基线，提交内容仍必须为 V2；新增或变更来源继续实际核验，不将旧格式当作免校验的新写入口。打开与比较均不迁移后台数据，不创建替代文档。
