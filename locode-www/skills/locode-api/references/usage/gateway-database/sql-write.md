# SQL 写入 — Usage

## Batch & Transaction

- `batchSize`：整体提交（`saveAsWhole: true`）时按此大小调用 JDBC `addBatch/executeBatch`，默认
  1000，范围 1-10000；超出范围的值直接失败。
- `transactionMode` / `errorPolicy` 省略时由 `saveAsWhole` 推导，显式配置与 `saveAsWhole` 冲突时
  失败，不静默改变老流程：
  - `transactionMode: flow` = 整个流程同一事务；`batch` = 每批独立事务。
  - `errorPolicy: stop` = 任一批失败即停止；`continue` = 失败批回滚后继续后续批（已提交批不受
    影响）。`flow` 事务下不允许 `continue`。
- 输入同形输出：数组输入返回完整数组；根/子对象主键写入后回填。逐行错误消息经截断处理，
  不直接落原始 SQLException 文本。
