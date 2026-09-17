# 页面发布

`page-publication.ts` 接入后台发布接口并编排逐页任务。界面由 `apps/preview` 的
`usePagePublication` 和 `PagePublication` 组合；不扩展 `PluginContext`，不经过离线 Outbox。
只有 PC、移动端、React 页面参与，接口、流程及平台部署独立管理。

## 状态来源

- 文件树云图标只表示草稿同步：灰色为正文待下载，绿色为已同步。
- `GET /page/info/publication-status?applicationId=...` 返回页面元数据，不含正文。
- `status` 为 `unpublished / published / modified / unknown`，另有
  `hasPublishedVersion / draftDigest / publishedDigest / publishTime / contentRevision`。
- 摘要按实际草稿和正式副本比较，JSON 对象键序不影响结果，数组与源码保持原语义。
  系统时间和操作人不参与摘要。查询失败清除可信状态，显示“状态未知”。
- 本地 dirty 标记独立显示，React 页面包含所属源码模块。历史 `lastPublishedDigest`
  不参与状态判断；草稿保存和去重只使用 `lastSyncedDigest`。

## 保存、预览与发布

批次开始时固定页面、dirty 文件与编辑版本。复用 `tab.saveFile` 保存非激活标签页；
React 源码模块先于入口保存。开始后再次改动、尚未保存的页面保留修改并提示重新检查。
已经开始保存的页面保留新的工作副本，仅发布本次已保存内容。

逐页等待 VFS 远端确认，检查服务器 `contentRevision` 与本地确认版本一致，再发送
`POST /page/info/publish/{pageId}`，请求体为 `{ "expectedDraftDigest": "..." }`。
后台与 workspace 保存共用应用文档行锁，在事务内重读草稿并校验摘要；冲突返回业务码
409。旧调用可以不传请求体。相同内容重复发布不改变发布时间。状态读取采用一致快照，
发布采用 READ_COMMITTED，防止等待锁后读取旧快照。

某页失败不影响其他页；请求超时后先核对正式摘要，再提供失败项重试。应用切换会取消
剩余任务。页面未保存内容不会因刷新发布状态而清空。

草稿预览先保存并确认同步，然后使用 `__locodePreview=draft`；它不依赖发布状态接口
成功。正式版地址无此参数，正式定义缺失不会回退草稿。

## 验证与部署

前端测试包括 `page-publication.test.ts`、`synced-vfs-v2.test.ts`、preview 的发布组件和
hook 测试，以及 `e2e/page-publication.spec.ts`（真实浏览器、模拟 HTTP 后端）。
后端 `PagePublicationTest` 和 `PagePublicationTransactionTest` 覆盖摘要、租户、
幂等、真实 JDBC 事务回滚及并发保存。Maven 必须显式传 `-DskipTests=false`。

先部署 `locode-platform-core` 所属后端，再部署编辑器与 applications 运行端。不需要
数据库迁移，升级不会自动发布已有页面。联调验收使用 `TestOnt01 / mu4w7smip6i4mi`，
分别检查草稿和正式地址，手动发布后重新确认正式页面与状态。
