# ONTOLOGY-WORKSPACE-1：补齐本体工作区路径

2026-09-29 的 glm-5.3 五域评测中，合法 JSON 本体写入在宿主层被拒绝：`.ontology.json` 未列入 `LocodeWorkspaceAdapter` 的后缀表。编辑器的正式 `FILE_TYPE_EXTENSIONS` 已支持该类型。相同遗漏也影响 `.document.json`，并影响创建、列表展示、ID/路径互查和改名。案例为 [VERTICAL-ONTOLOGY-001](agent-evaluation/vertical-001/observations.md)。

修复删除适配器中的重复后缀定义，直接使用 editor-core 公共定义里的 JSON/Markdown 类型。保留现有 JSON 对象校验、调用方分配 ID、原子写及跨类型改名限制；当前宿主没有 TSX 存储能力，不因此开放 TSX。没有兼容别名、业务专用规则或手工样本补写。

新增五项回归覆盖本体/文档的创建—回读—列表—路径互查—改名、非法 JSON 和两种 TSX 路径拒绝。修前本体和文档两项均复现不支持路径；修后定向23/23、完整vendor902/902、bridge12/12、bridge类型检查通过。测试夹具初次导入位置和未传options错误已修正，与产品回归反例分开记录。

修复以 `14ef4608c` 推送。08:14:20同一glm-5.3恢复会话接续，08:15:17实际Write成功；08:15:37独立后台快照revision944确认原分配文档ID及模块ID正确、本体骨架607字节，hash为b92e9330bc736e0701b27553fe4539c6b3d7364767fcfa4964ebedb0495672af。见 `snapshot-ontology-first-write.json`。这是新适配器实际加载、保存与独立回读的行为证据；字段/生命周期/授权策略语义、发布及完整五域闭环仍未通过。

最终完整 `check`、`check:browser`、工作区构建及 `test:exports` 均通过。构建出现已有大chunk提示，没有构建错误。只修改前端通用适配器，未重启后台或Agent API；空闲浏览器重载与接续的行为证据单独补录。

评测采集另修正跨UTC日期的显式Trace片段合并。attempt-11最终文件包含两个同名metadata片段；progress快照不重复计数。08:00:16停止为监控修复干预，原始业务未重放。
