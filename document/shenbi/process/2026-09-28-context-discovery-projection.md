# CONTEXT-6 / API-GUIDANCE-1：概要发现与元数据语义

日期：2026-09-28。依据 TOOL-DISCOVERY-1 的真实只读复测：模型额外 context_get
返回大量原始成果记录，使工具结果估算达到 44,312；按需 schema 本身未带来整体收益。

## 交付

- context_get 默认仅返回应用身份、模块索引、完整成果分类总数、默认模块和技能名称。
  不发送全部草稿 raw、图、文档正文或本地安装诊断副本。模块索引默认 50、上限 100，
  可指定 moduleId；需求正文通过 includeDescriptions:true 显式读取 applicationDesc/moduleDesc。
- file_search 增加 offset、稳定 ID 排序和 total/hasMore/nextOffset，返回真实 ID、类型、
  docType、模块、路径、路由；正文仍通过 file_read 按 ID 获取。删除旧无上限 limit
  归一化和字符串回退，不保留旧 raw 结果别名。目录是动态页面，不声称冻结快照。
- 内部 getContext 的完整缓存与写后失效保持原职责；本批削减模型输出，不声称已减少
  后台 IO、内部内存分配或解决 OOM。
- API Skill 区分概念说明与具体成果操作，概念说明无需 context_get。明确 Gateway 文档
  的 meta.optDesc/meta.fakeData 对应后端根字段，不能放到 extProps；补齐 header 参数位置。
  正式 OptApiInfo 不等于已发布证据；GET /dde/meta 可直接只读核对，草稿修改不自动进入
  正式视图，PUT 元数据会同时影响正式和草稿，不能作为草稿修改捷径。
- 总 Skill、菜单资料和渐进工作流同步分页及定向需求读取方式；搜索工具提示已展示的
  Skill/资源读取工具可以直接调用，避免为了基础工具进行无效搜索。

## 验证

4 项新增回归覆盖 203 个成果/103 个模块的全部稳定 ID 分页、分类总数、最后页和
越界空页、定向描述、原始缓存不变以及非法参数在 IO 前拒绝。大正文 fixture 的
模型结果少于原上下文序列化长度的 10%，此值不是实际 token 收益。
旧计划复制回归改用明确 docType 字段，并额外通过 file_read 确认后台文档类型仍是 plan。

MCP 全套 317 通过、1 个既有跳过；Skills 29/29、10 项注册与 342 份契约参考检查通过；
桥接/工具/技能定向 41/41、Mini 118/118、相关包构建与类型检查通过。
真实模型复测结果在本批结束时追加，结构通过不替代生成质量和运行验收。

## 真实模型补验

同一原始只读提示、GLM-5.3/中等思考、独立空会话
session_69ef61e8-eae5-48c0-b636-ad69823fe1b5，Trace
trace_e7838d55-fb81-40aa-b18d-61ae2a8d4487，14:26:19–14:27:10。
本轮确实没有调用 context_get；回答正确区分 extProps 与 meta 字段，并明确正式
OptApiInfo 无需已发布、草稿不自动更新正式文档。仍超过 300 字，不能记为全项通过。

最后请求本地估算 15,090（工具定义 6,611，system 2,819，message 4,268，tool result
1,392）。仅累计五条 model.turn.completed：input 14,133、output 1,578、cacheRead
14,720；耗时约 50 秒。比最初基线 input 少，但调用路径和缓存不同、只有一个样本，
不能外推总体成本下降或声称时延改善。

新发现 RESOURCE-ROUTE-1：模型为 skill:// 资源自行添加 server:locode-api，
ListMcpResources 后 ReadMcpResource 报 404 Unsupported MCP server:locode-api；
随后 Read skill:// 成功。这是未声明 server 名的路由错误，不是已证实的网络不可用。
浏览器已展开参数和错误核对，未读 Trace detail；Skill 参考来源计数因此为 0、
正文归普通工具结果。下一批收紧资源参数指导和来源覆盖，不把成功恢复掩盖成零失败。

补充定向投影探针（同会话、独立下一轮）：14:28:45–14:29:07，Trace
trace_04176e59-d93b-443b-bd38-f4435717ac85，仅 ToolSearch 精确发现和 context_get
两次调用。界面参数为 applicationId:TestOnt01，没有 includeDescriptions；可见原始
回包预览从 application/hasDescription/modules 开始，已加载概要输出。模型报告
artifactCounts.total=110（md6/ontology2/document1/db1/page36/api58/flow6），
modulePage.total=30、hasMore=false、nextOffset=null，且无 artifacts/raw。
这些数量属于模型读回自述；界面预览截断到约 182 字，未获得完整原始回包独立核验，
不能将模型报告升级为后台全目录独立验收。完整结构/分页分母由上述 4 项确定性回归覆盖。
