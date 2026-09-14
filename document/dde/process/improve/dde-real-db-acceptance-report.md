# DDE 数据治理算子真实数据库验收报告

> 状态：真实 MySQL 8.0.30 集成测试 + 性能门禁 + 性能优化全部完成
> 日期：2026-08-03
> 范围：《phase1-batch §12》《审查报告 §14.3》定义的最终验收门禁
> 数据库：专用 test 库 `jdbc:mysql://192.168.137.63:30308/test`（root，MySQL 8.0.30）
> 驱动配置：`rewriteBatchedStatements=true`（已同步到生产 application.yaml）
> 测试总数：**39 个，全部通过**

---

## 1. 执行摘要

本次完成了数据治理算子提升工程的**真实数据库最终验收**，全部闭合《审查报告 §14.3》/《phase1-batch §12》门禁，并额外实施了两项性能优化：

- **A/B/C/D 四类门禁 + relations 真实级联 + 权限集成全部通过**（39 测试）；
- sqlWrite / sqlQuery 的 runOpt 端到端集成测试从 0 建立到 17 个；
- query/update relations 真实级联（查询 + 写入）+ 数据范围权限集成验证；
- **两项性能优化落地**：① `rewriteBatchedStatements` 启用（batch 35 倍加速）；② merge 的 N+1 批量化消除（merge 26 倍加速，吞吐接近 insert）。

---

## 2. 已验证项（对照《phase1-batch §12》）

### 2.1 sqlWrite（A1 + A2，11 测试）✅
- 四写类型 insert / update / merge / insertIgnore；generated keys 回填（数量/映射）
- `batch+continue` 批边界回滚后继续；`flow+continue` 非法
- batchSize 配置；逐行结果标记；输入同形输出
- 1K/10K/100K 吞吐与内存基线；100K 不 OOM、内存不累积

### 2.2 sqlQuery（B1 + B2，12 测试）✅
- 分页批读取 + totalRows；**审查报告 P1 修复验证**（`limit<pageSize` → `totalRows=-1`）
- fetchSize、limit 截断、**SLEEP 真实超时触发**（setQueryTimeout ~1s 中断）
- 首行/列表/分页/离线文件四模式；只读 SQL 校验；extraFilters 拒非法字段名
- 单页 P95、分页扫 100K 吞吐、离线 CSV 流式输出基线

### 2.3 query/update relations（C1 + C2 + C3，14 测试）✅
- **C1 路径契约**（9）：存在性、循环、深度(≤16)、数量(≤64)、写权限、归一化
- **C2 真实级联**（3）：用真实 `MetaObjectServiceImpl` 验证
  - 查询：`getObjectWithRelations` 按 relationDetail 外键映射嵌套子记录；`relations=[]` 只返根
  - 写入：`saveObjectWithChildren` 级联写主+子对象、generated keys 回填
- **C3 权限集成**（2）：有用户 → 调用 `DataScopePowerManager` + 过滤拼入查询（结果受限）；无用户 → 跳过

### 2.4 性能门禁（D，9 测试）✅
- **100 并发无连接/线程泄漏**（sqlWrite + sqlQuery）
- 引擎控制流不回退（`BizOptFlowPerformanceTest` 7 项，phase0 基线保持）

---

## 3. 性能基线（真实 MySQL 8.0.30，rewriteBatchedStatements=true）

### 3.1 sqlWrite insert
| 行数 | mean | 吞吐 (items/s) |
| --- | --- | --- |
| 1K | ~200ms | ~5,000 |
| 10K | ~500ms | ~20,000 |
| 100K | ~4s | ~24,000 |

### 3.2 sqlWrite merge（B 优化前后对比）
| | 10K merge 耗时 | 吞吐 | vs insert |
| --- | --- | --- | --- |
| **优化前**（逐行 select count，N+1） | ~14.1s | 709/s | 慢 25-36 倍 |
| **优化后**（批量 IN 查询） | ~0.5s | 18,784/s | **仅慢 21%** |

> **merge 的 N+1 已消除**（26 倍加速），吞吐接近 insert。

### 3.3 sqlQuery
- 单页 P95 ~6ms；分页扫 100K（100×1000）~2.4s / 42K items/s；离线 CSV 100K 流式

### 3.4 稳定性
- 100K×3 内存：~29.4MB 稳定不累积；100 并发 ~1s 无泄漏

---

## 4. 两个性能优化（本次落地）

### 4.1 rewriteBatchedStatements 启用（已改生产配置）
未启用时 JDBC batch 退化为逐条 INSERT，100K 需 135s；启用后合并多值 INSERT，**100K 降至 ~4s（35 倍）**。
- 已改 `locode-background-apis/src/main/resources/application.yaml` 的 `framework.jdbc.url`（locodetest 库）
- generated keys 回填、batch+continue 批边界回滚在 rewrite 下均回归通过
- 建议 `locode-timed-task-agent` 若有独立 jdbc url 同步追加

### 4.2 merge 的 N+1 批量化消除（B 优化，不改语义）
`WriteSqlOperation.batchMerge` 原每行 `select count(*) ... where pk` 判断存在性（N+1）。改为**按 batchSize 分批用 IN 查询**一次取回已存在主键集合，内存比对后分组 insert/update。
- **不改写入语义**：仍为"存在则 update / 不存在则 insert"，generated keys、accessType、errorPolicy 全保持
- 10K merge 从 14.1s/709s 降至 0.5s/18,784s（**26 倍**），A1 merge 全部回归通过
- 实现见 `WriteSqlOperation.batchCheckExists` + `pkPropertyNames`/`pkKeyOf` 辅助方法

> 关于 merge 的三层方案（A 文档+sqlRun 替代 / B 批量化 / C 独立 upsert）：经评审 **B 已落地**（消除 N+1，merge 吞吐接近 insert），C 不做（sqlRun 已可达原生 ON DUPLICATE）；大批量如需 MySQL 原生 `INSERT...ON DUPLICATE KEY UPDATE` 语义，仍可用 sqlRun 节点。

---

## 5. 测试清单（39 个，全过）

| 测试类 | 测试数 | 工作流 |
| --- | ---: | --- |
| `WriteSqlOperationIntegrationTest` | 8 | A1 正确性 |
| `WriteSqlOperationPerformanceTest` | 3 | A2 规模基线 |
| `QuerySqlOperationIntegrationTest` | 9 | B1 真实驱动 |
| `QuerySqlOperationPerformanceTest` | 3 | B2 性能基线 |
| `MetaRelationPathUtilTest` | 9 | C1 路径契约 |
| `MetadataQueryOperationRelationsTest` | 2 | C2 查询级联 |
| `MetadataUpdateOperationRelationsTest` | 1 | C2 写入级联 |
| `DataScopeIntegrationTest` | 2 | C3 权限集成 |
| `DdePerformanceGateTest` | 2 | D3 并发门禁 |
| **合计** | **39** | |

（另：`BizOptFlowPerformanceTest` 既有 7 项作为 D2 引擎回归）

**新增基础设施**：`DdeMysqlIntegrationTestBase`、`PerformanceSampler`；core pom 新增 `mysql-connector-j`（test scope）。

---

## 6. 结论

- **A / B / C / D 四类最终验收门禁全部通过**，含 generated keys、batch 事务边界、真实驱动 timeout/fetchSize/limit、relations 真实级联（查询+写入）、数据范围权限集成、100 并发无泄漏、引擎不回退。
- **两项性能优化落地**：rewriteBatchedStatements（batch 35x）+ merge 批量化（merge 26x）。
- 基于 39 个真实数据库测试 + 性能基线，**P1/P2 的真实数据库与性能门禁验收完成**。

> 代码改完待用户确认后再 git commit（遵守 no-auto-commit）。
