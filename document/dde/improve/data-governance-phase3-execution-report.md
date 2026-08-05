# 阶段 3 组合 Demo 执行报告（批次 C + D）

> 执行日期：2026-08-04
> 范围：codex 交叉验证报告批次 C（Demo 文件化）+ 批次 D（真实运行与复用证据）
> 测试库：MySQL `192.168.137.63:30308/test`（root/iIl1o0O）

## 1. 背景与目标

codex 交叉验证报告（`data-governance-phase2-phase3-codex-cross-validation-report.md`）判定阶段 3 此前只有设计级 `phase3-examples/README.md`，缺可执行交付物。批次 C 要求把五类组合（目录/质量/标准/血缘/匹配）落成可导入执行的流程 + 建表模板 + fixture；批次 D 要求真实数据库运行、记录结果、补非治理复用证据。

退出门槛（`data-governance-operators-revised-implementation-plan.md` §7）：五类各一条可执行流程；业务表可替换、算子不改；每原语 ≥2 非治理复用；无新增治理 PO。

## 2. 执行方案

### 批次 C：Demo 文件化（`document/dde/improve/phase3-examples/`）
- `sql/{directory,quality,standard,lineage,matching}-demo.sql`：五份项目库建表模板（表名可替换，无 `dg_*`）
- `flows/{...}-demo.json`：五份引擎格式流程（`{nodes,edges}`，非前端 `*.api.json`），每类修正报告 §5 缺口
- `fixtures/{...}-input.json`：输入样本 + 预期，供核对
- 输入全部用 `defineData(jsonValue)` 内嵌，Demo 自洽

### 批次 D：真实运行
- D0 连通性预检：`QuerySqlOperationIntegrationTest`（继承 `DdeMysqlIntegrationTestBase`，用同一库）通过 → MySQL 可连
- D1 测试基类 `Phase3DemoFlowTestBase`：组合 `BizOptFlowImpl`（多节点流程引擎，自带 TransactionScope）+ `DdeMysqlIntegrationTestBase`（真实 MySQL + stub MetaDataCache），注册 logic/analysis/data 算子并注入依赖，多表 MetaDataCache stub
- D2 五类 Demo 集成测试：建项目表 → `loadFlowFromPath` 加载流程 → `bizOptFlow.run` → 核对落库行数 → 清理
- D3 非治理复用：见 acceptance-matrix §3

## 3. 执行结果

**五类 Demo 真实运行 5/5 通过**（`mvn ... -Dtest='*DemoTest'` BUILD SUCCESS）：

| Demo | 项目表写入 | 验证点 |
| --- | --- | --- |
| 目录 | 资产清单（返回 50+ 表展平） | schemaInspect→map 字段装配 |
| 质量 | project_issue ×2 | check 失败明细→map→sqlWrite |
| 标准 | standard_result ×3（1 未匹配） | join leftJ 保留未匹配行 |
| 血缘 | project_lineage ×2 | cycle forEach + sqlAnalyze 逐条 |
| 匹配 | match_candidate ×1 | recordMatch blockingFields 命中 |

实施过程中修正的 DDE 契约认知（已落入流程文件）：
- `join.joinType` 左连接值为 **`leftJ`**（非 `left`，`ConstantValue.DATASET_JOIN_TYPE_LEFT`）
- `cycle` 用 `loopObject:{template "=dataSet"}`（非旧 `source`），cycle→循环体为 **T 边**
- map 的 `${字段}` 表达式经 VariableFormula；字符串拼接 `${'a'+b}` 不可靠，改用单字段
- `check` 追加字段 `__check_rule_result`，输出失败明细数组（rowIndex/ruleId/errorMsg）
- MySQL `schemaInspect` 探查时 catalog=null 会跨 database，asset_id 需含 catalog

## 4. 交付物

```
document/dde/improve/
├── phase3-examples/
│   ├── README.md                       # 可执行说明（更新）
│   ├── sql/{5 份}-demo.sql
│   ├── flows/{5 份}-demo.json
│   ├── fixtures/{5 份}-input.json
│   └── tests/phase3-acceptance-matrix.md
├── data-governance-phase3-execution-report.md  # 本文件
locode-platform-core/src/test/.../analysis/
├── Phase3DemoFlowTestBase.java         # Demo 流程测试基类
├── DirectoryDemoTest / QualityDemoTest / StandardDemoTest / LineageDemoTest / MatchingDemoTest
```

## 5. 退出门槛核对

- [x] 五类各一条可执行流程
- [x] 业务表可替换、算子代码不改
- [x] 每原语 ≥2 非治理复用场景（acceptance-matrix §3）
- [x] 无新增治理 PO / 无 dg_* 表 / 无 gateway-governance
- [x] 真实数据库运行（非 mock）

## 6. 已知边界（详见 acceptance-matrix §5）

1. 目录 Demo 返回展平结果（test 库跨 catalog 同名表，落库需项目侧重命名/限定）。
2. 血缘 map 的 source_obj/target_obj 为数组 JSON 字符串；逐表展开为多条边属项目侧循环。
3. map 的 VariableFormula 不跨数据集取 cycle 当前元素字段（`${cyc.def_id}` 为 null），lineage 用 `${statementType}` 作 edge_id。

## 7. 结论

codex 报告阶段 3（批次 C/D）闭合：五类组合 Demo 已文件化为可导入执行的流程 + 建表模板 + fixture，并在真实 MySQL 上端到端运行通过，退出门槛全部满足。阶段 2/3 验收完成。
