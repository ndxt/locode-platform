# 阶段 3 示例流程：三原语组合数据治理场景

> 状态：**可执行示例**（流程 JSON + 建表 SQL + fixture + 真实 MySQL 集成测试，2026-08-04 五类 Demo 全绿）。
> 业务表名均为可替换的中性名，不依赖 `dg_*` 固定表，证明 `schemaInspect / sqlAnalyze / recordMatch`
> 三个原语无治理领域耦合、可自由组合。
>
> 运行：`mvn -pl locode-platform-core -am test -Dtest='DirectoryDemoTest,QualityDemoTest,StandardDemoTest,LineageDemoTest,MatchingDemoTest'`
> 验收矩阵：[tests/phase3-acceptance-matrix.md](./tests/phase3-acceptance-matrix.md) ｜ 执行总结：[../data-governance-phase3-execution-report.md](../data-governance-phase3-execution-report.md)

## 0. 三原语定位

| 原语 | 作用 | 关键约束 |
| --- | --- | --- |
| `schemaInspect` | 探查数据源表/列/主键/外键/索引结构（JDBC DatabaseMetaData，跨库） | 只读、有 maxObjects 上限、不依赖 MetaTable |
| `sqlAnalyze` | 对 SQL（含参数驱动 SQL 增强语法）做纯计算语义/引用分析 | 不连库、不执行、不可解析处入 warnings 不伪造血缘 |
| `recordMatch` | 可解释的相似记录候选匹配（exact/normalized/levenshtein/jaroWinkler + 权重 + 阈值） | 纯计算、候选数双重上限、不写表、不生成黄金记录 |

新算子分类均为中性 `gateway-analysis`，不建 `gateway-governance`。

---

## 1. 目录 Demo：元数据目录与结构盘点

**场景**：把一个外部数据源的结构导入项目自建的资产目录表，供后续检索。

**建表模板**（项目库，表名可替换）：
```sql
create table asset_example (
  asset_id      varchar(64)  primary key,
  schema_name   varchar(128),
  table_name    varchar(128) not null,
  table_type    varchar(16),
  remark        varchar(512),
  column_count  int,
  create_time   datetime
);
```

**流程节点链**：
```text
schemaInspect(databaseId=源库, objectTypes=TABLE, maxObjects=200)
  → map(fieldMap: 把 tables 数组展平为 {asset_id, schema_name, table_name, table_type, column_count})
  → sqlWrite(tableId=asset_example, saveAsWhole=true)
  → query(queryType=list, withChildrenDeep=0) / page
```

**复用说明**：`schemaInspect` 与"治理"无关——任何"把陌生库结构导入文档/盘点表"的项目场景都可复用。

---

## 2. 质量 Demo：规则校验与问题台账

**场景**：用项目自建规则表配置质量规则，对业务数据逐行校验，产出问题单并触发整改流程。

**建表模板**：
```sql
create table project_rules (
  rule_id       varchar(64) primary key,
  rule_name     varchar(128),
  check_field   varchar(64),
  rule_formula  varchar(512),   -- 受限 VariableFormula 表达式
  fault_message varchar(256)
);
create table project_run (
  run_id        varchar(64) primary key,
  rule_count    int,
  issue_count   int,
  begin_time    datetime,
  end_time      datetime
);
create table project_issue (
  issue_id      varchar(64) primary key,
  rule_id       varchar(64),
  biz_key       varchar(64),
  fault_message varchar(256)
);
```

**流程节点链**：
```text
query(project_rules)                     -- 取项目规则
sqlQuery(业务表分页批读)                  -- isPaging=true 作为批读取协议
  → check(checkRules=运行时规则数组, appendResult=true, appendMsg=true)
  → filter(条件: __check_passed=false)
  → stat(groupBy=rule_id, count=issueCount)
  → sqlWrite(project_issue, saveAsWhole=true)
  → sqlWrite(project_run)
  → createFlow / notice                   -- 触发整改流程/通知
```

**复用说明**：核心校验走增强后的 `check` 算子（运行时规则输入），不需要新增治理算子。

---

## 3. 标准 Demo：码值转换与跨系统对账

**场景**：用项目码表把异构系统的码值标准化，找出未匹配项并输出。

**建表模板**：
```sql
create table project_code_table (
  std_code   varchar(64) primary key,
  std_name   varchar(128),
  src_code   varchar(64),
  src_system varchar(64)
);
```

**流程节点链**：
```text
query(project_code_table)               -- 取码表为映射
sqlQuery(源系统数据)
  → map(normalize 函数: 大小写/空白归一)
  → join(primaryKeyMap: 源码 → 标准码)
  → check(checkRules: 未匹配校验)
  → sqlWrite(标准化结果) / http(推送对端)
```

**复用说明**：标准化复用增强后的 `map`(受限 normalize)，码值映射复用 `join`，均非治理专用。

---

## 4. 血缘 Demo：SQL/API 引用分析（使用 `sqlAnalyze`）

**场景**：从项目保存的 SQL 定义中抽取源表/目标表/字段引用，写入项目血缘表，再以树形展示。

**建表模板**：
```sql
create table project_sql_definition (
  def_id     varchar(64) primary key,
  api_name   varchar(128),
  sql_text   text,                       -- 可为参数驱动 SQL
  db_id      varchar(64)
);
create table project_lineage (
  edge_id    varchar(64) primary key,
  source_obj varchar(128),
  target_obj varchar(128),
  def_id     varchar(64),
  edge_type  varchar(16)                 -- select/insert/update...
);
```

**流程节点链**：
```text
query(project_sql_definition)
  → sqlAnalyze(sql=sql_text, expandOnly=false)
  → map(fieldMap: 把 sourceTables/targetTables/statementType 展平为 lineage 边节点)
  → sqlWrite(project_lineage)
  → query → toTree / sortAsTree
```

**关键点**：`sqlAnalyze` 原生支持参数驱动 SQL 增强语法（方法一 `{table:alias}` 占位符记录为权限注入点、方法二 `[...]` 条件块全展开），血缘边来自"全展开后的最大形式 SQL"结构分析；不可解析的 SQL 写入 `warnings`，不伪造血缘。

**复用说明**：任何"分析 SQL 引用了哪些表/字段"的场景（API 文档生成、影响评估、查询审计）都可复用 `sqlAnalyze`，与治理无关。

---

## 5. 匹配 Demo：主数据候选与人工确认（使用 `recordMatch`）

**场景**：两个来源的客户/物料清单做模糊匹配，产出候选对，经页面/工作流人工确认后合并为主数据。

**建表模板**：
```sql
create table match_candidate (
  candidate_id varchar(64) primary key,
  left_key     varchar(64),
  right_key    varchar(64),
  total_score  decimal(5,2),
  field_scores text,
  status       varchar(16)               -- pending/confirmed/rejected
);
create table project_master (
  master_id    varchar(64) primary key,
  unified_name varchar(128),
  source_keys   text
);
```

**流程节点链**：
```text
sqlQuery(source_a) + sqlQuery(source_b)
  → recordMatch(matchFields=[
       {leftField=name,  rightField=custName, algorithm=levenshtein,  weight=2},
       {leftField=certNo, rightField=certNo,  algorithm=exact,        weight=3}
     ],
     threshold=0.7, maxCandidatesPerLeft=10)
  → sqlWrite(match_candidate)
  → page / createFlow（人工确认）
  → map / assignment（按确认结果装配）
  → sqlWrite(project_master)
```

**关键点**：`recordMatch` 输出每对的 `totalScore` 与 `fieldScores`，可解释、可审计；候选数受 `maxCandidatesPerLeft` 和节点输出行数限额双重约束，防止候选爆炸；不写表、不生成黄金记录（写候选表/主数据表由项目 `sqlWrite` 显式完成）。

**复用说明**：名单去重、跨系统对账、模糊检索候选等任何"相似记录配对"场景都可复用 `recordMatch`。

---

## 6. 非治理复用小结

| 原语 | 非治理复用场景（示例） |
| --- | --- |
| `schemaInspect` | 数据迁移前结构盘点、新接入数据源文档化、ER 图生成数据源 |
| `sqlAnalyze` | API 文档自动生成（提取入参/出参表）、查询影响评估、慢查询审计 |
| `recordMatch` | 通讯录去重、商品 SKU 合并候选、跨系统订单对账 |

三个原语均为通用计算/探查能力，不在平台库引入治理领域状态；治理业务数据全部由项目数据库保存。
