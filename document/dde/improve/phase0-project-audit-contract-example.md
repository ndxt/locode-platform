# P0 项目侧高可靠审计契约样例

本文件是项目接入样例，不是平台公共 PO、平台审计表或 `CallApiLog` 替代品。DDE 的
`CallApiLog/CallApiLogDetail` 仍是有界、异步、可能丢失的诊断日志；需要不可丢失业务事实
时，由项目使用自己的 `sqlWrite` 或审计服务写入项目表。

## 项目表示例

项目可以建立与自身业务事务同库的表（名称仅为示例）：

```sql
create table project_run_audit (
  event_id varchar(128) not null,
  run_id varchar(128) not null,
  node_id varchar(128) not null,
  top_unit varchar(128) not null,
  operator_code varchar(128),
  event_type varchar(64) not null,
  status varchar(32) not null,
  algorithm_version varchar(64),
  result_ref varchar(256),
  input_summary varchar(1024),
  output_summary varchar(1024),
  commit_status varchar(32) not null,
  created_at timestamp not null,
  primary key (event_id)
);
```

`event_id` 是项目生成的幂等键，不能使用可能重复的日志时间或节点步号。摘要只保存行数、
结果引用和脱敏后的业务摘要，不保存完整数据、凭据、SQL 参数或未脱敏敏感字段。

## 幂等、事务和失败语义

1. 项目在业务写入和审计写入使用同一数据库事务时，先写业务结果，再写审计行；任一失败
   都由既有 `commitPartial`/`rollbackOnError` 策略决定，提交状态由项目表事实反映。
2. 重复提交相同 `event_id` 必须返回“已存在且内容一致”并视为成功；相同键但摘要不同必须
   返回冲突，不得覆盖原审计事实。
3. 审计 HTTP 服务不与 DDE 数据库事务自动等价。外部调用成功而审计失败时，项目流程必须
   将业务记录标为待补偿/待审计，并由项目重试任务按 `event_id` 补写；不能以
   `CallApiLog` 的成功日志掩盖失败。
4. 审计服务不可用时，项目应按自身合规要求选择阻断业务提交或落项目本地待发送表；这项
   选择属于项目契约，不由 DDE 引擎偷偷创建可靠队列。
5. `CallApiLog` 队列满、守护线程退出或批量写入异常只代表诊断缺失，不改变
   `ResponseData.data`、`BizModel` 数据集、`__last_return` 或 `__last_error`。

## 增量/流式边界

本 P0 不实现消费者、checkpoint、ACK/NACK、重放、背压或死信。只有两个以上真实项目证明
有界页批/项目游标 SQL 不足时，才可独立立项，并由项目表/服务定义批次、游标一致性、
expected version、幂等键、成功与位点提交顺序、崩溃恢复和外部副作用补偿。此前 DDE 对外
只宣称有界、物化、项目自持久化批处理。
