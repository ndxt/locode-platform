# F09 Test Center 原生刷新与统计修复

日期：2026-10-13。UserD / TestOnt01；两个实际目标为 LIST `cb2129821714604b7189e6a95c196f91` 与 CREATE `8ceccd42e7909bb65543792f2257f61f`。本记录区分原生用例重验、编辑器读取、统计投影及计划验收，不把其中一层通过当作全部通过。

## 问题与修改

原生两个 API 各保存两条已通过用例，编辑器本地缓存却仍含旧正文；原“刷新用例”读取该缓存，将零用例统计写回后台。修复使用公开的可选 `filesystem.reloadFile` 单件读取最新原生 API/page/mobile 正文，用例与页面 schema 使用同一正文；读取失败不回退旧缓存、不执行旧集合、不写统计。

单件重载校验应用、原生身份、workspace generation、目标正文/节点版本、未保存会话、同步队列与冲突。IndexedDB 事务一并替换正文、基线、节点元数据、摘要和搜索索引。外部 draft-link 存储无法共享该事务，失败时明确标记 `bodyReloaded:true` 并保留持久修复标记，后续保存受阻；不宣称这种失败下正文也未变化。

普通打开和刷新均不再写统计。新增显式“更新统计”从该目标已保存用例及 lastRun 重算，只写所选目标的统计并独立回读。统计接口仅锁定并合并目标，没有目标正文 CAS，因此这只是统计投影修复，不能作为服务端原子验收证明。未知统计回执在当前插件 context 内阻止重复 PUT；该内存门禁不跨页面重建持久化。

实际 AppShell 对插件 context 的再次包装也需要稳定，否则原生刷新通知会触发重载循环。相同 workspace/VFS/file 的进行中只读重载共用一个结果；修改、真实卸载、应用/VFS 切换及恢复写入仍受保护，失败不自动重试。

## 失败与单件恢复保留

- [第一轮现场循环](f09-native-reload-ui-loop-20261013.json)：clean CREATE 显示两条用例但持续加载，观测七次重复 contents:batch；未观察统计 PUT。修复真实 AppShell 包装后继续验证。
- [CREATE 首次忙碌与手动刷新](f09-native-reload-create-manual-refresh-20261013.json)：首次加载失败，随后一次手动刷新显示两条通过用例。两次目标读取、零 PUT；该过程不记首次加载通过。
- [dirty LIST 拒绝](f09-native-reload-dirty-rejection-20261013.json)：打开与“更新统计”均拒绝当前本地修改，动作窗口零 HTTP 请求、零 PUT，本地正文保留。
- [LIST 单件接受远端](f09-list-single-remote-recovery-20261013.json)：公开恢复面板明确只涉及 LIST，操作前没有未知提交警告，正常确认后保存本地恢复副本并接受远端。备份由 10 变 11，pending 由 4 变 2，conflicts 由 2 变 1；原失败项保持。没有原生业务 PUT、DELETE、commit 或 publish。面板完成后自动选中另一旧接口并进行只读比较，所以不宣称全部网络读取仅涉及 LIST；未执行该旧接口的恢复或重试。
- [clean LIST 首次仍忙碌](f09-native-reload-initial-busy-20261013.json)：接受远端后再次首次加载仍失败；已切离工作台，继续修复进行中读取的竞争。该失败不覆盖、不记通过。

![LIST 单件恢复后的备份与同步状态](f09-list-single-remote-recovery-20261013.jpg)

## 独立原生基线

[新鲜只读基线](f09-native-refresh-before-readback-20261013.json) 确认两个 API 完整正文与真实 4/4 重验后的正文相等，各两条用例及 lastRun 保持。没有执行或保存测试、改 stats、模型请求或业务写入。当前源码 stdio 使用 tools/list 中的 `file_read` 和 `test_read_api_test_context`；只读 helper 的初始 wire 门禁发现名称不匹配，在任何写入前停止，修正实际名字后才读取。

## 冻结后现场复验

[成功回执](f09-native-refresh-ui-success-20261013.json) 保留完整动作窗口及原生统计响应，`truncated=false`、`hasMore=false`。clean LIST 首次直接显示两条通过用例，一个目标 contents:batch、零 PUT，无 busy 或加载循环；一次普通“刷新用例”同样一个目标 contents:batch、零 PUT，加载完成且用例保留。

一次显式“更新统计”执行两次最新目标读取，读取统计后重新核对正文，只提交一次 LIST stats PUT，独立 GET 确认 total/enabled/passed 均为2。完整 statsByTargetId 共13项，仅 LIST 0→2；另外12项完整字段相等，没有全统计覆盖。没有点击执行、生成、保存或删除用例。

[操作后独立 stdio 回读](f09-native-refresh-after-readback-20261013.json) 逐字段核对两个 API 的完整 fileRead（包括 ref/raw/content）与测试上下文均和新鲜基线一致，原生未知字段、所有四条用例及 lastRun 保持。没有业务请求、API保存、发布或模型调用；原生 stats 的单目标修复是本轮唯一后台写入。

![原生用例与正确统计](f09-native-refresh-ui-success-20261013.jpg)

定向检查包含 core 347/347、API插件20/20、Test Center147/147；最终宿主/context86/86和真实AppShell DOM8/8，后者覆盖首次进入、StrictMode重放及context初始化转换。Shell同步VFS真实IndexedDB37/37验证原生归属、版本、事务、防护与draft-link失败边界；该运行只有工具控制台结果，没有伪造本地日志路径。相关四包类型检查通过；shell全量类型检查仍有148个未改vendor错误，不能称全项目构建通过。

完整 editor-ui 末轮780项：753通过、27失败。随后同环境正式 HEAD `441e76500` 隔离基线使用原生产源码及两份原测试正文，767项740通过、27失败；两个iframe断言也在HEAD完整组失败。当前新增13项回归全通过，未因本轮修改新增该组失败；整包仍不能记通过。隔离映射18条中实际suite命中9条，另9条为不在该UI suite导入的Shell/Test Center路径，不冒称已命中。[最终检查](f09-native-refresh-checks-20261013.json) 保存源码和日志摘要、命令、结果、基线全部失败名称及限制。当前这里只确认单件刷新/统计修复现场分支，不将 Test Center 全部能力、F09/B09 或 B15 记为整体通过。
