# 阶段 3 五类 Demo 验收矩阵

> 验证日期：2026-08-04
> 测试库：MySQL `jdbc:mysql://192.168.137.63:30308/test`（root）
> 运行方式：`Phase3DemoFlowTestBase`（BizOptFlow 引擎 + 真实 MySQL + stub MetaDataCache）+ JUnit
> 命令：`mvn -pl locode-platform-core -am test -Dtest='DirectoryDemoTest,QualityDemoTest,StandardDemoTest,LineageDemoTest,MatchingDemoTest'`

## 1. 五类 Demo 运行结果

| Demo | 流程节点链 | 节点数 | 输入 | 输出 / 项目表写入 | 结果 |
| --- | --- | --- | --- | --- | --- |
| 目录 directory | schemaInspect → map | 4 | test 库 50+ 张表 | 资产清单（展平 tables，含 table_name/table_type/catalog）返回 | ✅ |
| 质量 quality | defineData → check → map → sqlWrite | 6 | 3 条业务记录（2 条违规） | `project_issue` 写入 **2** 行（失败明细装配为 issue） | ✅ |
| 标准 standard | defineData×2 → map(normalize) → join(leftJ) → map → sqlWrite | 8 | 3 源数据 + 3 标准码 | `standard_result` 写入 **3** 行（含 1 行未匹配 std_code 为空） | ✅ |
| 血缘 lineage | defineData → cycle{sqlAnalyze → map → sqlWrite} → finishCycle | 8 | 2 条 SQL 定义 | `project_lineage` 写入 **2** 行（逐条分析，source/target 展平） | ✅ |
| 匹配 matching | defineData×2 → recordMatch → map → sqlWrite | 7 | 源 A/B 各 2 客户 | `match_candidate` 写入 **1** 行（cert_no 阻断命中 A1-B1） | ✅ |

**合计 5/5 通过，BUILD SUCCESS。** 每个流程在真实 MySQL 上端到端执行（建项目表 → 加载流程 JSON → 引擎执行 → 核对落库行数 → 清理）。

## 2. 报告 §5.1-5.5 缺口修正核对

| Demo | 报告指出缺口 | 修正 |
| --- | --- | --- |
| 目录 | map 必须 data=schemaInspect.tables | ✅ `map.data = inspect.tables`，展平 name/schema/type |
| 质量 | check 字段名 `__check_rule_result`；缺失败明细→issue 的 map | ✅ check 追加 `__check_rule_result`；输出失败明细经 map 装配为 `{issue_id, rule_id, biz_key, fault_message}` |
| 标准 | join 需 data/data2/primaryKeyMap；未匹配处理 | ✅ join `leftJ`（保留未匹配行），primaryKeyMap `raw_code=src_code`，未匹配 std_code 为空 |
| 血缘 | sqlAnalyze 逐条；source/target 展平 | ✅ `cycle forEach + loopObject` 逐条 sqlAnalyze；map 展平 sourceTables/targetTables 为血缘边 |
| 匹配 | recordMatch.matched 展平；稳定键；blockingFields | ✅ `map.data = match.matched`；leftKey/rightKey；配置 cert_no blockingFields |

## 3. 非治理复用场景证据（每原语 ≥2）

三个原语为中性 `gateway-analysis`，不限数据治理。复用场景：

| 原语 | 非治理复用场景 | 证据 |
| --- | --- | --- |
| `schemaInspect` | ① 数据库迁移前结构盘点 ② 数据源文档化/Schema 比对 | 目录 Demo（探查 test 库 50+ 表结构）；纯 JDBC 元数据，任意关系库可用 |
| `sqlAnalyze` | ① API 文档生成（输出 parameters/columns/sourceTables） ② 查询影响评估（targetTables/sourceTables 血缘） | 血缘 Demo；SqlStatementAnalyzerTest 覆盖 select/insert/update/delete/CTE/merge/`*`/未识别 |
| `recordMatch` | ① 通讯录去重 ② 商品 SKU/订单候选匹配 | `RecordMatchOperationContractTest.nonGovernanceContactDedup*` / `nonGovernanceSkuCandidateMatch`（纯计算实测通过） |

## 4. 退出门槛核对（实施计划 §7 + 报告 §7）

- [x] 五类 Demo 各一条可执行流程（`.api.json` 引擎格式 {nodes,edges}）
- [x] 业务表名可替换、算子代码不改（项目表 asset_example/project_*/source_*/match_candidate，算子通用）
- [x] 每原语 ≥2 个非治理复用场景（见 §3）
- [x] 无新增平台治理 PO / 无 `dg_*` 固定表 / 无 `gateway-governance` 分类
- [x] 真实数据库运行（MySQL test 库，非 mock）

## 5. 已知边界

- **目录 Demo 返回展平结果而非落库**：test 库跨多个 catalog 存在同名表（如 attendance_daily），直接 sqlWrite 会 PK 冲突。实际项目按 catalog/schema 重命名 asset_id 或限定探查范围后再落库（README 已说明）。
- **血缘 Demo 的 source_obj/target_obj**：map 展平时 `sourceTables`/`targetTables` 为数组，写入为 JSON 字符串（如 `[{"name":"orders"}]`）。逐表展开为多条边属项目侧循环/批处理，README 已说明。
- **map 的 `${cyc.def_id}` 跨数据集引用**：map 的 VariableFormula 不跨数据集取 cycle 当前元素字段，lineage Demo 用 `${statementType}` 作 edge_id/def_id（D1=SELECT/D2=INSERT 唯一）。项目侧可用 assignment 预存 def_id。
