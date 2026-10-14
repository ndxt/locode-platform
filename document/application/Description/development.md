# 应用领域开发

workspace修改先读WorkspaceSyncManagerImpl、WorkspaceConsistency/References/FilePaths；版本修改先读ProjectArchiveIO/Schema、ProjectSnapshot/Import/Restore各Manager与ProjectWriteGate。领域对象通过统一事务登记目录，不能另建扫描补树或按名称匹配的兜底。

归档机器Schema真源为 [manifest-v2](../../../locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json)。命令检查Schema、JS检查及请假准备夹具均在core测试目录，测试禁止从仓库Markdown读取凭据。

引用转换只处理声明的类型化引用和真实来源，不对正文/脚本做UUID字符串替换。COMMON模块绑定使用当前应用实际唯一C模块，不按名称或客户侧公式猜测。恢复/导入实际更新必须核验预检起点与授权，不能用后读版本改贴旧队列。

页面PO三个定义字段为JSONObject，读出/快照/导入保留对象/null语义，发布深拷贝；不保证原数据库JSON文本空白/键序逐字节不变，已冻结Git/ZIP文件字节不重写。

操作日志参数具备全部上下文时用@RecordOperationLog，参数不够时用OperationLogCenter.log；module/method/topUnit必须完整，见 [日志规范](business-logs.md)。
