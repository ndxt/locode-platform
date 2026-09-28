# 作业依赖 sensor — Usage

## 说明

- `check` 未就绪返回普通成功和 BLOCKED 数据，便于后续 branch；不能把 BLOCKED 写成 READY。
- `wait` 每轮检查取消和 DDE deadline，只有 READY 成功；超时、失败、NOT_FOUND 或取消不会继续下游写入。
- 不使用业务库 `sqlQuery` 查询平台 JobRun，也不在此算子重复维护依赖声明。
