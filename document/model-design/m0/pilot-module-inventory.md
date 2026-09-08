# M0 试点模块盘点（ONT-P0-002）

> 任务：ONT-P0-002 试点模块盘点
> 状态：待业务确认（盘点模板与工具就绪 2026-09-08；具体试点应用/模块需业务方选定后填充）
> 关联：[ontology-development-plan.md](../ontology-development-plan.md) §2.3 试点原则、§5.1 ONT-P0-002

## 1. 试点选择标准（计划已定）

试点模块必须同时具备：

- 至少 2 张业务表和 1 条已同步关系；
- 至少 2 个已发布 DDE API，其中一个查询、一个写入；
- 至少 1 个已发布工作流，包含人工节点或审批节点；
- 至少 1 个页面列表/详情/表单；
- 已配置角色、数据范围或流程权限；
- 业务方可以持续参与对象、动作和状态确认。

建议优先选择"订单/申请/审批"类模块，而不是仅有字典表的简单模块。

**试点选定：待业务确认。** 候选记录如下：

| 候选应用 | 候选模块 | 租户(topUnit) | 业务联系人 | 备注 |
| --- | --- | --- | --- | --- |
| （待填） | （待填） | （待填） | （待填） | |

## 2. 盘点操作指引（开发库可直接执行）

试点选定后，按下面 SQL 对开发库执行，将结果填入第 3 节模板：

```sql
-- 2.1 模块清单与需求文档概况
SELECT m.APPLICATION_ID, m.MODULE_ID, m.MODULE_NAME, m.MODULE_DESC
  FROM f_module_info m
 WHERE m.APPLICATION_ID = :applicationId;

-- 2.2 表结构资产（表、列、关系）
SELECT t.TABLE_ID, t.TABLE_NAME, t.TABLE_LABEL_NAME, t.TABLE_COMMENT
  FROM f_meta_table t
 WHERE t.DATABASE_CODE IN (
   SELECT DISTINCT DATABASE_CODE FROM f_meta_table);  -- 按试点模块实际库过滤
SELECT COUNT(*) AS column_count, TABLE_ID FROM f_meta_column GROUP BY TABLE_ID;
SELECT RELATION_ID, PARENT_TABLE_ID, CHILD_TABLE_ID, RELATION_NAME
  FROM f_meta_relation;

-- 2.3 DDE API 资产（已发布：查询/写入各若干）
SELECT OPT_ID, OPT_NAME, OPT_DESC, OPT_URL, OPT_METHOD, TASK_TYPE, API_TAG
  FROM f_opt_api_info
 WHERE TOP_UNIT = :topUnit;  -- 按试点应用归属过滤

-- 2.4 工作流资产（含人工/审批节点的已发布流程）
SELECT FLOW_CODE, FLOW_NAME, VERSION, FLOW_STATE
  FROM f_flow_define
 WHERE TOP_UNIT = :topUnit;
SELECT FLOW_CODE, VERSION, NODE_CODE, NODE_NAME, NODE_TYPE, ROLE_TYPE, ROLE_CODE
  FROM f_flow_organize_define;  -- 人工节点与角色配置
SELECT FLOW_CODE, VERSION, TRANSITION_ID, FROM_NODE, TO_NODE
  FROM f_flow_transition;

-- 2.5 页面资产
SELECT PAGE_ID, PAGE_NAME, PAGE_TYPE, PUBLISH_STATE
  FROM f_page_define
 WHERE APPLICATION_ID = :applicationId;

-- 2.6 权限配置（角色、数据范围、敏感字段）
SELECT * FROM f_opt_data_scope WHERE TOP_UNIT = :topUnit;
SELECT COLUMN_NAME, TABLE_ID FROM f_meta_column WHERE SENSITIVE_TYPE IS NOT NULL;
```

## 3. 盘点结果模板

### 3.1 试点资产清单

| 资产类型 | 数量 | 关键 ID | 备注 |
| --- | --- | --- | --- |
| MetaTable | | | |
| MetaColumn | | | |
| MetaRelation | | | |
| 已发布查询 API | | | |
| 已发布写入 API | | | |
| 已发布工作流 | | | |
| 人工/审批节点 | | | |
| 页面（列表/详情/表单） | | | |
| RoleFormula / OptDataScope | | | |
| 敏感字段（sensitiveType） | | | |

### 3.2 资产 ID 与版本清单

| 资产 | ID | 当前版本/hash | 是否已发布 | 绑定候选角色（对象/关系/动作/生命周期/投影/策略） |
| --- | --- | --- | --- | --- |
| （逐条填写） | | | | |

### 3.3 试点对象候选表

| 候选对象（中文名） | 主表 | 键候选 | 关联表/拆分说明 | 候选 Link | 候选 Action | 候选 Lifecycle |
| --- | --- | --- | --- | --- | --- | --- |
| （如：订单） | | 主键字段 | | | | |

### 3.4 关键属性数据质量抽样记录

| 对象 | 属性 | 候选权威来源（表.列） | 抽样数 | 准确率 | 结论（登记为权威源/标记为风险） |
| --- | --- | --- | --- | --- | --- |
| （逐条填写） | | | | | |

抽样要求：对拟绑定为权威来源的关键属性做数据质量抽样并记录准确率，作为 Provenance 置信度输入；低准确率属性显式标记为风险，不直接登记为权威源（方案 §9.3）。

## 4. 验收（对应任务验收标准）

- [ ] 所有试点对象、动作和流程均有来源 ID；
- [ ] 缺失来源或权限信息被显式记录为风险；
- [ ] 低准确率属性被显式标记为风险，不直接登记为权威源。
