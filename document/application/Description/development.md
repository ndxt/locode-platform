# 应用领域开发

workspace修改先读WorkspaceSyncManagerImpl、WorkspaceConsistency/References/FilePaths；版本修改先读ProjectArchiveIO/Schema、ProjectSnapshot/Import/Restore各Manager与ProjectWriteGate。领域对象通过统一事务登记目录，不能另建扫描补树或按名称匹配的兜底。

归档机器Schema真源为 [manifest-v2](../../../locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json)。Schema 检查、脚本及领域夹具均在代码测试目录，测试禁止从仓库Markdown读取凭据。

引用转换只处理声明的类型化引用和真实来源，不对正文/脚本做UUID字符串替换。COMMON模块绑定使用当前应用实际唯一C模块，不按名称或客户侧公式猜测。恢复/导入实际更新必须核验预检起点与授权，不能用后读版本改贴旧队列。

页面PO三个定义字段为JSONObject，读出/快照/导入保留对象/null语义，发布深拷贝；不保证原数据库JSON文本空白/键序逐字节不变，已冻结Git/ZIP文件字节不重写。

操作日志参数具备全部上下文时用@RecordOperationLog，参数不够时用OperationLogCenter.log；module/method/topUnit必须完整，见 [日志规范](business-logs.md)。

版本与交换的当前实现以 [概念与操作边界](workspace-exchange.md)和[操作合同](operation-contract.md) 为入口。来源采集分 Git DRAFT、交换 CURRENT、发布 RELEASE；禁止复用开发表设计作为交换表结构。导入只能经 ProjectImportSessionManager 公开会话接口进入，不能新增绕过设计/物理与元数据核验的 direct imports 调用。

历史发布恢复由 ReleasedDraftProjection 在同应用保护快照上投影；元数据到表设计共用 ProjectMetadataDraftProjection。新增会话由 ApplicationImportSession 持久化，短期plan仅作为该会话的可重建预检。所有阶段写必须使用统一项目/共享资源写门、原计数器和原幂等键；等待外部DDL不占锁。变更错误诊断同时提供具体处理动作，不以永久disabled按钮替代恢复路径。
