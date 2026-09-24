# 页面与接口发布

`resource-publication.ts` 接入后台发布接口并编排逐项任务。界面由 `apps/preview` 的
`useResourcePublication` 和 `ResourcePublication` 组合；不扩展 `PluginContext`，不经过离线 Outbox。
支持 PC、移动端、React 页面和 Gateway 接口；流程及平台部署独立管理。

## 状态来源

- 文件树云图标表示工作区同步（目录信息与草稿正文），与正式发布独立：灰色为正文待下载，绿色为已同步。
- `GET /page/info/publication-status?applicationId=...` 和
  `GET /dde/info/publication-status?applicationId=...` 分别返回页面和接口元数据，不含正文。
  前端归一为 `resourceId / name / fileType`；表格选择与结果以类型和资源 ID 组合为键。
  某类查询失败只将该类标为“状态未知”，其他类型仍可发布。
- `status` 为 `unpublished / published / modified / unknown`，另有
  `hasPublishedVersion / draftDigest / publishedDigest / publishTime / contentRevision`。
- 摘要按实际草稿和正式副本比较，JSON 对象键序不影响结果，数组与源码保持原语义。
  系统时间和操作人不参与摘要。查询失败清除可信状态，显示“状态未知”。
- 本地 dirty 标记独立显示，React 页面包含所属源码模块。历史 `lastPublishedDigest`
  不参与状态判断；草稿保存和去重只使用 `lastSyncedDigest`。
- `pendingChange: metadata` 只表示目录排序、移动等元数据待同步，不增加待发布数量，
  不显示“草稿未同步”，已发布资源仍保留绿色勾。正文待同步与旧记录未分类的 pending
  仍保守视为草稿变化；React 页面同时汇总入口和关联源码模块的正文同步状态。
- 发布状态缺行时，只有没有远端身份、版本或同步摘要的本地新文件才能回退为“未发布”。
  已有远端证据的文件显示“状态未知”，不能因排序进入 pending 就推断正式版不存在。

## 保存、预览与发布

批次开始时固定资源、dirty 文件与编辑版本。复用 `tab.saveFile` 保存非激活标签页；
React 源码模块先于入口保存。开始后再次改动、尚未保存的页面保留修改并提示重新检查。
已经开始保存的页面保留新的工作副本，仅发布本次已保存内容。

逐项等待 VFS 远端确认，检查服务器 `contentRevision` 与本地确认版本一致，再发送
`POST /page/info/publish/{pageId}` 或 `POST /dde/info/publish/{optApiId}`，请求体为 `{ "expectedDraftDigest": "..." }`。
后台与 workspace 保存共用应用文档行锁，在事务内重读草稿并校验摘要；冲突返回业务码
409。旧调用可以不传请求体。相同内容重复发布不改变发布时间。状态读取采用一致快照，
发布采用 READ_COMMITTED，防止等待锁后读取旧快照。

某项失败不影响其他资源；请求超时后先核对正式摘要，再提供失败项重试。应用切换会取消
剩余任务。未保存内容不会因刷新发布状态而清空。接口发布完整配置快照，事务提交后失效路由缓存。

草稿预览先保存并确认同步，然后使用 `__locodePreview=draft`；它不依赖发布状态接口
成功。正式版地址无此参数，正式定义缺失不会回退草稿。

## 发布中心

应用标题栏使用云上传图标入口和待发布数量角标。页面工具栏的保存、预览、查看正式版和发布
复用编辑器的无边框图标按钮、悬停提示及无障碍名称；发布状态仍使用明确的文字标签。
发布中心按全部、页面、接口筛选，
默认选择待发布内容，底部“发布所选（N）”会先保存并同步。长错误在表格中仅显示
单行摘要，通过“查看详情”查看完整、去重后的问题；不降低原有校验要求。
接口工具栏提供保存草稿与单个发布，调试继续使用 Gateway 原有调试入口，不自动执行接口。

## 验证与部署

前端测试包括 `resource-publication.test.ts`、`synced-vfs-v2.test.ts`、preview 的发布组件和
hook 测试，以及 `e2e/resource-publication.spec.ts`（真实浏览器、模拟 HTTP 后端）。
后端 `PagePublicationTest`、`ApiPublicationTest` 及对应的 `*PublicationTransactionTest` 覆盖摘要、租户、
幂等、真实 JDBC 事务回滚及并发保存。Maven 必须显式传 `-DskipTests=false`。

先部署 `locode-platform-core` 所属后端，再部署编辑器与 applications 运行端。不需要
数据库迁移，升级不会自动发布已有页面或接口。联调验收使用 `TestOnt01 / mu4w7smip6i4mi`，
分别检查草稿和正式地址，手动发布后重新确认正式页面与状态。
