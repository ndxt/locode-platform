# C01 / R03 MySQL 回滚约束探针

`probe-database.py` 只验证本轮已存在的实际表上的物理效果，默认仅离线检查输入。
它不创建或发布表，不补 DDL，不改 SQL mode，不执行 COMMIT/DELETE，不写原生账本。
成功只覆盖报告中明确列出的物理用例；模型采用、发布、API 正整数/非空白规则、
服务端身份/时间/状态默认值及 T02 整体完成仍分别验收。

输入是冻结 manifest、独立 `read-database.mjs` 报告和公开测试 seed plan。
`fieldMap` 必须完整映射 11 个属性，并逐项匹配实际 metadata `propertyName`；
所有三层 column 集合、resource、schema、草稿/元数据 ID、物理大小写身份均核对。
`probe-database-plan.example.json` 仅是隔离示例，不是业务输入。
`seedValues` 包含除 id/requestNo 外的 9 个属性；quantity=2、status=draft，
flowInstId/decision/reviewedAt 明确为 null。id/requestNo 由探针生成。

本轮实际参数准备在 `runs/local-20261003-143730-6fb2/t02-physical-probe-plan.json`。
先执行默认预检（不导入 PyMySQL、不读连接文件、不连接 DB）：

```powershell
python -B document/shenbi/process/check-1003/probe-database.py `
  --manifest document/shenbi/process/check-1003/runs/local-20261003-143730-6fb2/run-manifest.json `
  --readback document/shenbi/process/check-1003/runs/local-20261003-143730-6fb2/t02-readback-1791020612023-22601ad2.json `
  --probe-plan document/shenbi/process/check-1003/runs/local-20261003-143730-6fb2/t02-physical-probe-plan.json
```

真正执行在 Agent 停止、实际表身份和回读仍有效的验收窗口，由 root 单独执行。
在以上命令添加以下参数；文件名每次必须是新的 evidence 身份：

```powershell
  --execute `
  --credentials-file C:/Users/codef/.locode/agent-acceptance-private/local-20261003-143730-6fb2/database-probe-connection.json `
  --output document/shenbi/process/check-1003/runs/local-20261003-143730-6fb2/c01-database-probe-NEW_ID.json
```

私密连接文件仅执行时在进程内读取，字段为 `applicationId`、`resourceId`、`schema`、
`host`、`port`、`user`、`password`。前三项必须绑定本轮 SC6FB2 / KIjh8CsqOwq93LPR6eux4w /
shenbi_check_1003_6fb2；host 仅 localhost 或 127.0.0.1、port 3306。
凭据不得写入公开 seed plan、命令参数或日志。helper 不输出连接值、SQL 参数、
完整驱动错误或堆栈，也不读取普通应用配置。执行依赖为已安装的 PyMySQL。

执行前确认准确 InnoDB 表、实际 11 列、完整 requestNo 唯一索引、null/类型/有界长度
没有发生漂移；确认实际 savepoint 能力。要求执行账号具备可观测的直接 global/schema/table
TRIGGER 权限后，才将 TRIGGERS 空结果解释为没有触发器。角色间接授权不在本探针的
窄支持范围；权限不可观察或有触发器时零 DML 退出，不自行授予权限。

探针 requestNo 前缀为 `AI_TEST_6FB2_DB_PROBE_<随机身份>_`，操作先写持久 unknown
收据，再派发参数化 DML。两条合法 seed 在同一事务内提供独立插入/更新正向控制；
每个失败用例要求对应原生错误码及失败后完整 11 字段行摘要/数量不变，之后回滚
savepoint。有界 VARCHAR/CHAR 验证精确长度成功及 length+1 的插入/更新拒绝。
LONGTEXT 等大容量并不证明草稿中的业务长度限制，明确列为能力边界；
超过 probe 预算的 VARCHAR 边界保留 unverified，不动态扩充全驱动框架。

整个事务 finally rollback 后关闭原连接，再用新连接确认 schema 摘要、全表行摘要、
行数量和精确前缀 COUNT。行摘要区分 null、空串、数据类型、二进制及列边界。
只有全部恢复且前缀 COUNT=0 才记录零持久化。任何 rollback/新连接失败或漂移仍是
unknown，不宣称零新增。没有通过批量删除清理测试数据。

当前 ID 是 AUTO_INCREMENT。INSERT NULL 的断言是实际生成并回读非空 ID，
不是强行要求拒绝；UPDATE NULL 的物理结果另行测试。plan 必须明确
`acknowledgeAutoIncrementEffects=true`，因为事务回滚通常不恢复自动编号计数。
计数前后变化独立记录，即使行摘要已恢复也不写“数据库零变化”。

旧 unknown probe 收据存在且登记过 DML 时禁止用新文件名重放。先只读恢复原身份，
确认实际行分母；已提交或 unknown 的成功行不能删除、忽略或从验收分母移除。
这个 helper 仅生成独立证据，不替 root 修改旧证据、manifest 或原生完成状态。

离线验证：`python -B document/shenbi/process/check-1003/probe-database.test.py`。
fixture 使用可回滚的内存 driver，不导入 PyMySQL、不连接 DB、不读私密文件。
