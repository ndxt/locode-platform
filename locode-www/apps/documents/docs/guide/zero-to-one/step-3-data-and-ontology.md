<script setup>
import { withBase } from 'vitepress';
</script>

# 数据与本体建模

在 Locode 研发体系中，数据层不是孤立的物理建表，而是由 **「数据字典（统一状态枚举）→ 业务本体（统一对象语义、关联、动作与状态机）→ 数据库 ER（物理表结构与主外键）」** 三层协同构成。这一层既可以在可视化设计器中点选维护，也可以通过 MCP 工具链高效批量构建。

## 1. 先建业务数据字典，消灭硬编码魔法值

所有单据状态（如 `draft`、`pending`、`approved`、`rejected`）、油品类型、出入库移动类型都应先注册为租户/应用数据字典，供后续本体枚举字段、Gateway 校验与页面下拉框/徽标统一引用。

在外部 MCP 客户端中可直接调用 `mcp__locode_dictionary__list`、`mcp__locode_dictionary__read` 与 `mcp__locode_dictionary__create` 创建标准状态字典（实测租户 `Toftxj8v` 下 `SUPPLY_STATUS` 字典结构）：

```json
// MCP Tool Call: mcp__locode_dictionary__create
{
  "applicationId": "TestOnt01",
  "catalogCode": "SUPPLY_STATUS",
  "catalogName": "物资申领审批状态",
  "catalogStyle": "L",
  "catalogDesc": "出库与物资领用单据统一审核状态枚举",
  "dictionaryDetails": [
    { "dataCode": "DRAFT", "dataValue": "草稿", "dataOrder": 1 },
    { "dataCode": "APPROVING", "dataValue": "审批中", "dataOrder": 2 },
    { "dataCode": "APPROVED", "dataValue": "已通过", "dataOrder": 3 },
    { "dataCode": "REJECTED", "dataValue": "已驳回", "dataOrder": 4 }
  ]
}
```

也可以随时在 IDE 左侧活动栏 **`配置与管理 -> 数据字典`** 中可视化查阅与维护各业务枚举项。

## 2. 构建业务本体（`.ontology.json`）：对象、关系、动作与状态图

双击左侧文件树中的 **`ontology`** 打开业务本体可视化工作台。在《库存管理系统（`TestOnt01`）》中，完整业务模型包含 **`21 对象 · 16 关系 · 180 字段`**：

- **基础与库存域**：`仓库（warehouse）` 1:N `货架（shelf）` 1:N `货架层位（shelfLocation）`；`产品（product）` 1:N `采购批次（purchaseBatch）`；按“批次 + 层位”聚合生成 `库存物品（inventoryItem）` 与 `库存移动记录（inventoryMovement）`。
- **出入库单据域**：`出库申请单（outboundRequest）` 1:N `出库申请明细（outboundLine）`；`入库申请单（inboundRequest）` 1:N `入库明细（inboundLine）`。

![库存管理系统业务本体（ontology）100% 缩放全景：21 对象、16 关系、180 字段与右侧模型概况](/screenshots/zero-to-one/ontology-overview.png)

点击画布上的核心单据对象 **`出库申请单（outboundRequest）`**，右侧 **「对象属性」** 检查器会完整呈现该领域对象绑定的语义契约：

- **来源与确认**：底层映射物理表 `P2_PURPOSE_REQUEST` / `OPT_OUTBOUND_REQUEST`。
- **动作（`动作 · 5`）**：显式声明 `查询本人出库申请`、`保存出库申请`、`提交单据审核`、`通过单据审核`、`驳回单据审核` 五个受控领域动作，后续可直接映射为 Gateway 接口与审批回写节点。
- **状态图（`状态图 · 1`）与权限（`权限 · 2`）**：定义单据从草稿到终态的合法流转边，以及 `applicantOwnRequest`（申请人本人可读写草稿）、`assignedReviewer`（指定审批人可审阅）访问规则。

![选中出库申请单（outboundRequest）：右侧检查器展开 5 个领域动作、1 张状态图与 2 条对象权限规则](/screenshots/zero-to-one/ontology-state-machine.png)

在外部 MCP 客户端或内置智能体中，优先调用只读摘要工具 `ontology_summary` 与邻域展开工具 `ontology_neighborhood`，按需拉取目标对象的上下游关系：

```json
// MCP Tool Call: ontology_summary（先拉取精简对象与动作目录，避免一次性读取整张大图）
{
  "applicationId": "TestOnt01",
  "ontologyId": "1ff585b8fd955ef80f5bb9eb476...",
  "keyword": "outboundRequest",
  "limit": 20
}
```

## 3. 物理表结构设计（`tableDesign`）与受控发布

双击文件树底部的 **`tableDesign`** 打开物理数据库 ER 设计器。画布直观展示了默认数据源 `TestOnt01:H2` 下的全量业务物理表（`PURCHASE_BATCH 采购批次`、`P2_PURPOSE_REQUEST 出库申请单`、`P2_PURPOSE_LINE 出库申请明细`、`INVENTORY_COUNT 盘点单`、`INVENTORY_ITEM 库存物品`、`WAREHOUSE 仓库`、`PRODUCT 产品`、`OPERATION_LOG 操作日志` 等）：

![tableDesign 物理数据库设计器实拍：完整展示采购批次、出库申请主从表、盘点单、库存物品与仓库表结构](/screenshots/zero-to-one/mcp-db-er-follow.png)

当使用外部 MCP 为应用新增或扩充主从业务表时，标准受控工具链分为四步（**草稿态构建 → 主外键关联 → 预览发布 SQL → 人工确认执行 DDL**）：

```json
// Step A: 调用 db_create_draft_table 创建物理表草稿
{
  "applicationId": "TestOnt01",
  "databaseId": "TestOnt01:H2",
  "tableName": "P2_PURPOSE_REQUEST",
  "tableLabelName": "出库申请单",
  "tableComment": "物资与油料出库用途申请主表"
}

// Step B: 调用 db_save_draft_table_columns 批量写入列定义（主键、长度、非空约束）
// Step C: 调用 db_save_metadata_relation 建立主表 P2_PURPOSE_REQUEST 与明细表 P2_PURPOSE_LINE 的 1:N 关系
// Step D: 调用 db_preview_publish_table_sql 预览即将执行的 CREATE / ALTER SQL
```

在 IDE 的 `tableDesign` 画布中点选 **`P2_PURPOSE_REQUEST`**，底部抽屉切换至 **`设计 -> 表结构`**（旁侧同时提供 `属性`、`表数据`、`DDL` 页签），即可逐列核对 `REQUEST_ID`（32 位 UUID 主键）、`REQUEST_NO`（平台唯一单号）、数据类型与非空（`NN`）标记，确认无误后再点击顶部工具栏 **`发布`** 落库：

![选中 P2_PURPOSE_REQUEST 展开底部「表结构」抽屉：逐列核验主键、字段长度、非空约束与备注](/screenshots/zero-to-one/er-ddl-publish-modal.png)

<figure class="tutorial-media">
  <video
    class="tutorial-video"
    :src="withBase('/screenshots/zero-to-one/v3-mcp-db-smart-follow.mp4')"
    :poster="withBase('/screenshots/zero-to-one/mcp-db-er-follow.png')"
    autoplay
    loop
    muted
    playsinline
    controls
    preload="metadata"
  ></video>
  <figcaption>实机录屏：从 21 对象业务本体画布 → 查看出库申请单动作与权限契约 → 切换 tableDesign 检视全量物理表与列定义</figcaption>
</figure>

物理表与领域本体就绪后，下一步进入服务端核心逻辑层：**编排复合 Gateway 数据接口与多模式出库审批工作流**。
