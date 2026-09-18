# ES 调用统计排障记录（2026-09-18）

统计页面联调时 `/dde/log/stats/*` 四个接口全部 500。排查发现是**三层独立问题叠加**，
逐层修复后全部正常。ES 服务本身（192.168.134.250:32641，7.17.27）始终存活。

## 第一层：elasticsearch-java 客户端版本冲突（NoSuchMethodError）

**现象**：`NoSuchMethodError: RangeQuery$Builder.field(String)`

**机制**：
- `locode-platform-core` 编译时用 **7.17.29**（pom 显式声明，直接依赖的显式版本优先）
- `locode-background-apis` 运行时 classpath 是 **8.18.8** —— core 的 elasticsearch-java
  对 apis 是传递依赖，被 Spring Boot 3.5.15 BOM 的 `elasticsearch-client.version` 强制管理
  （依赖树原话：`8.18.8 (version managed from 7.17.29)`）
- `RangeQuery$Builder.field(String)` 在 ≤8.13 存在、≥8.15 被移到父类 → 运行时找不到方法

**修复**：根 pom 覆盖 Spring Boot 属性，统一回 7.17.29（与 ES 服务端 7.17.x 匹配）：

```xml
<elasticsearch-client.version>7.17.29</elasticsearch-client.version>
```

## 第二层：索引 mapping 是动态映射（聚合报 all shards failed）

**现象**：`search_phase_execution_exception: all shards failed`
直接对 ES 复现：`Text fields are not optimised for operations that require
per-document field data like aggregations and sorting`

**机制**：`call_api_logs` 索引所有字段都是动态映射生成的 `text+keyword`，
而统计查询需要 `date_histogram(runBeginTime)`、`terms(optApiId)`、`sum(errorPieces)`。
PO 注解本身正确，但 `ESIndexer.createEsIndex` 按注解建索引时**一直失败且异常被 catch 吞掉**
（只有 logger.error），索引实际由写入路径动态创建 → 注解从未生效。

## 第三层：PO 注解两处错误（createEsIndex 失败的直接原因）

| 字段 | 原注解 | 问题 | 修复 |
|---|---|---|---|
| `requestIp` | `keyword + query + analyzer="ik_smart"` | keyword 类型不允许 analyzer，建索引 400（对照实验：`unknown parameter [analyzer] on mapper [requestIp] of type [keyword]`） | 纯 `keyword` |
| `errorPieces` / `successPieces` / `apiType` | `keyword` | 统计对它们做 sum 聚合/范围过滤，keyword 聚合必炸 | `integer` |

修改文件：`locode-platform-adaptor/.../dde/po/CallApiLog.java`

写入端已自洽：`toJSONObject()` 将 `runBeginTime/runEndTime` 转 **epoch_millis**，
匹配 ES date 默认 format（`strict_date_optional_time||epoch_millis`）。

## 修复操作顺序（关键）

`ESIndexer.makeSureIndexIsExist` 只在首次写入时检查建索引，且实例内 `sureIndexExist`
只置位一次，因此**必须**：

1. 停 locode-apis（否则运行中实例不再建索引，写入会再次动态建出错 mapping）
2. `DELETE /call_api_logs`、`DELETE /call_api_log_details`
3. 启动服务（IDEA Reload Maven——pom 变了；adaptor Java 改动自动编译）
4. 触发一次任意 DDE API 调用 → 首次写入按注解建正确 mapping

## 修复后验证（2026-09-18）

mapping：`runBeginTime/runEndTime: date`、`optApiId/applicationId/topUnit/requestIp: keyword`、
`errorPieces/successPieces/apiType: integer` ✅

聚合：date_histogram（趋势）+ sum（成功/失败条数）+ terms（Top 榜）全部成功 ✅

## 附带发现与遗留

- ES 已装 analysis-ik 插件，`ik_smart` 可用（requestParams/otherMessage 仍用 ik 分词）
- `ESIndexer.createEsIndex` 吞异常是 centit-es-client 的实现（catch 后仅 logger.error），
  属框架库行为；如需加固应在 centit-commons 侧改（当前不动）
- 旧 `callapilog` 索引查询名已统一为 `call_api_logs`（本次统计页面改造一并完成）
