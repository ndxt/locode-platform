# 编辑会话与内存预算

所属领域：frontend。范围：启动、长期编辑、调试展示和本地同步队列。状态：当前机制；测量为历史隔离证据。
更新日期与代码核验：2026-10-14。代码真源：[debug-capture](../../../locode-www/packages/engine/src/runtime/debug-capture.ts)、[DraftLink](../../../locode-www/apps/locode-shell/src/locode/draft-link-store.ts)、[core](../../../locode-www/packages/editor-core/README.md)。

## 必须保持的机制

- 文件树读元数据而不批量加载正文。DraftLink 以 `sha256:v1:<hex>` 摘要代替全文副本，元数据与完整记录同事务维护；未知摘要不能视作相等。
- IndexedDB 的摘要、名称、Outbox/冲突镜像和作用域迁移使用每事务最多100条游标，进度与数据原子提交，可中断恢复；状态面板只读元数据，发送循环只加载当前队首正文，保留退避和跨标签锁。
- 页面设计态保留默认 state/params，不执行生命周期、自动数据源和watcher。Model以祖先文件链防循环，默认32层，兄弟重复引用可用。
- 真正关闭先移除DocumentSession再发关闭事件，释放renderer历史、租约和调试数据；切换标签保留仍打开文件历史。取消执行代次与暂停等待，迟到回调不能回写。
- 七类局部patch沿treeId复制变化路径，共享未改子树；同内容返回原Schema，不可原地修改撤销快照。Gateway同表schema查询合并、拒绝过期结果；选中连线不提交正文或增加历史。

## 调试展示预算

当前 debug-capture：每文件 trace 500条/8MiB，请求日志200条/4MiB，详情/状态64KiB，总展示32MiB，深度10、集合100项、字符串最多2,048个UTF-16单元（4KiB估算）。字节数为采集估算，不是浏览器实际堆。业务数据保持完整；状态编辑按需读取live state，历史/截断副本禁止写回。清空历史保留暂停控制；关闭文件取消暂停。

## 隔离测量的有效结论

2026-09-11 合成数据测量中，3,000份约64KiB页面/接口的新缓存读取+单页设计渲染采样峰值约8.2MiB，旧缓存一次升级约49.1MiB；迁移需约10秒，再进入不用重复扫描。全部场景文件树正文批量读取0、打开页读取1、设计态生命周期0、循环引用终止。

相对基线cf9ffede9，连续关闭1,000文件的GC后堆由131.26降到6.72MiB，会话残留1,000→0；1,000节点/60局部编辑保留50步历史由28.35→7.13MiB；1,000条64KiB积压任务状态刷新采样峰值826.77→8.84MiB，正文批量读取20→0。这些场景采用真实模块/IndexedDB但没有完整IDE、真实网络、GPU/RSS或用户缓存，不能证明现场Chrome OOM已复现或解决。

探针真源：[check-startup-memory.mjs](../../../locode-www/apps/locode-shell/scripts/check-startup-memory.mjs)、[check-long-edit-memory.mjs](../../../locode-www/apps/locode-shell/scripts/check-long-edit-memory.mjs)。使用独立Chromium context，设置 CHROMIUM_EXECUTABLE_PATH 可指定浏览器，MEMORY_REPORT_PATH 指定JSON输出；BASELINE_ROOT/BASELINE_REVISION 可做隔离基线对比。原报告可从Git的旧frontpage/process/ide-memory恢复，不在文档目录保留输出全集。

剩余现场覆盖见 [FE-01](../backlog.md)。旧报告提到的V1 fallback已不能直接推定当前源码仍有该路径；恢复现场问题应先识别实际synced-vfs协议和加载链，不沿用退役兼容目标。
