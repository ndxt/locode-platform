# 应用领域开发

workspace修改先读WorkspaceSyncManagerImpl、WorkspaceConsistency/References/FilePaths；版本修改先读ProjectArchiveIO/Schema、ProjectSnapshot/Import/Restore各Manager与ProjectWriteGate。领域对象通过统一事务登记目录，不能另建扫描补树或按名称匹配的兜底。

归档机器Schema真源为 [manifest-v2](../../../locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json)。Schema 检查、脚本及领域夹具均在代码测试目录，测试禁止从仓库Markdown读取凭据。

`.locode/` 的当前布局见[归档格式](archive-format.md)：按后台实际字段和原生嵌套结构固定区分小记录列表与大对象文件。配置/资源列表每行保留独立对象身份和 BODY pointer；选取后重新组列表，不能拷贝整份共享文件作为局部导出。路径生成共用 `ProjectArchiveLayout`，读取、导入与恢复共用 `ProjectArchiveIO` 的逐条解码；新增对象类型或调整分组时同步更新采集、选择、夹具与测试，不建立历史路径回退。

引用转换只处理声明的类型化引用和真实来源，不对正文/脚本做UUID字符串替换。COMMON模块绑定使用当前应用实际唯一C模块，不按名称或客户侧公式猜测。恢复/导入实际更新必须核验预检起点与授权，不能用后读版本改贴旧队列。

本体草稿的类型化 `source` 引用由 `ProjectSnapshotReferences` 与其他工件共用提取/转换链；已有目标绑定必须生效，未绑定的辅助引用继续保留并提示。模块导入中的“打开表结构文件”使用当前工作区 `tab.open`，不能使用只替换单个 schema 的 `file.openSchema`。

导入内容重新预检 `importPlan` 即使返回阻塞结果也会更新 `sessionRevision`。前端须在预检完成后重新读取会话，再保存用户的确认更新等决策；不能沿用预检前的 CAS 修订号，也不能放宽工作区 generation/revision 校验。

页面PO三个定义字段为JSONObject，读出/快照/导入保留对象/null语义，发布深拷贝；不保证原数据库JSON文本空白/键序逐字节不变，已冻结Git/ZIP文件字节不重写。

本体发布快照的 `OntologyDefine.definitionJson` 同样使用 `JSONObject`。DAO 在现有文本列与对象之间转换，领域消费者直接读取对象，修改返回视图时先深拷贝。`ProjectSnapshotDatabaseLoader` 采集本体记录及对应版本的 `F_ONTOLOGY_DEPENDENCY`，组包时分为 `info_<version>.json` 与 `dependency_<version>.json`，manifest 用 BODY/DEPENDENCIES 关联。内部传递的 `dependencyEvidence` 只供拆分/合并，不作为 info 顶层字段；选择性导出、Git/ZIP 读取及发布恢复投影沿同一双文件合同。导入/恢复仍只写草稿，不调用本体发布；正常发布重建索引的逻辑保留，不添加旧单文件或字符串正文回退。

操作日志参数具备全部上下文时用@RecordOperationLog，参数不够时用OperationLogCenter.log；module/method/topUnit必须完整，见 [日志规范](business-logs.md)。

版本与交换的当前实现以 [概念与操作边界](workspace-exchange.md)和[操作合同](operation-contract.md) 为入口。来源采集分 Git DRAFT、交换 CURRENT、发布 RELEASE；禁止复用开发表设计作为交换表结构。导入只能经 ProjectImportSessionManager 公开会话接口进入，不能新增绕过设计/物理与元数据核验的 direct imports 调用。

历史发布恢复由 ReleasedDraftProjection 在同应用保护快照上投影；元数据到表设计共用 ProjectMetadataDraftProjection。新增会话由 ApplicationImportSession 持久化，短期plan仅作为该会话的可重建预检。所有阶段写必须使用统一项目/共享资源写门、原计数器和原幂等键；等待外部DDL不占锁。变更错误诊断同时提供具体处理动作，不以永久disabled按钮替代恢复路径。
