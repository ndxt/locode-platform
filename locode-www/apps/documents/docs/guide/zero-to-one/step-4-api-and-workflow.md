<script setup>
import { withBase } from 'vitepress';
</script>

# 接口与审批流程

底层表结构与业务本体就绪后，第四步负责打通服务端业务逻辑：**用 Gateway 编排带主从校验的读写接口（`.api.json`）**，并**用工作流设计器配置多模式审批流（`.flow.json`）**。

## 1. 编排复合 Gateway 接口与契约自测

在《库存管理系统（`TestOnt01`）》左侧文件树打开 **`出库审批宏-保存验收出库单`**（`POST /acceptance/approval-macro/requests`）。与简单单表透传不同，生产级单据保存接口由一组职责清晰的可视化算子串联而成：

- **输入拷贝与表头门禁**：`start -> copyInput -> checkHeader -> headerGate`，校验必填申请人、仓库引用与用途参数；若不合法则分流至下方异常出口 `headerError` 直接返回标准业务错误码。
- **明细行门禁与字段映射**：`checkLines -> lineGate -> mapLines -> mapHeader`，校验明细行数量精度（2 位小数）与产品批次合法性；异常走 `lineError`，通过后执行主从字段归一化。
- **原子持久化与返回**：`saveRequest -> end`，在同一事务边界内完成主表与明细表落库并返回生成的业务主键。

![Gateway 接口编排器实拍：《出库审批宏-保存验收出库单》11 节点校验保存管道与右侧 POST 路由属性面板](/screenshots/zero-to-one/mcp-gateway-api-and-run.png)

当通过外部 MCP 客户端或内置智能体批量生成、修改 `.api.json` 时，遵循 **「静态校验 → 暂存对比 → 提交草稿 → 在线试跑 → 保存契约元数据」** 五步闭环：

```json
// 1. 静态校验与暂存提交：artifact_validate -> artifact_stage -> artifact_commit
// 2. 调用 gateway_run 在线试跑接口草稿，直接捕获每个算子的输入输出与耗时
{
  "applicationId": "TestOnt01",
  "fileId": "mu0expwtbq1qqz",
  "method": "POST",
  "body": {
    "warehouseId": "WH-01",
    "purpose": "日常保障领用",
    "lines": [
      { "productName": "0号柴油", "specification": "国VI", "quantity": 120.5, "unit": "升" }
    ]
  }
}

// 3. 调用 api_read_contract_context + api_save_contract_metadata 固化请求/响应 Schema 与动态 Swagger 文档
```

## 2. 配置五种典型审批工作流（S / O / W / L / F）

Locode 工作流设计器在左侧组件栏内置了 **`交互操作`** 及 **`并行审批（宏）`**、**`逐层审批（宏）`**、**`动态审批（宏）`** 等高阶路由节点，无需扩充额外业务控制表即可表达企业五类典型审批模式。

打开《库存管理系统》中的审批流文件并点选画布中心的 **`审批环节（APPROVE）`** 节点，右侧检查器集中展示了核心业务规则：

- **审批开关与审批方式**：支持一键切换 **`S` 并行会签**、**`O` 并行或签**、**`W` 并行票决**、**`L` 逐层审批** 与 **`F` 动态自由链（办理人同意后可指定下一审批人）**。
- **防自审与同人去重**：勾选 **`同人自动去重（已同意过/发起人自动通过）`**，配合业务层“申请人 ≠ 审批人”隔离校验。
- **出口分流契约**：第 1 条出线固定识别 `_approveResult_APPROVE == 'agree'`（走 **审批通过**），第 2 条出线走 `else`（**审批否决**），下游节点与回调接口统一读取持久变量 `_approveResult_<节点代码>`。
- **绑定办理页面**：在 **「业务操作 / 打开方式」** 中绑定对应的审批办理表单页，设为 `form（办理、可提交）`。

![工作流设计器实拍：中间为审批主干与通过/否决分流分支，右侧为 APPROVE 节点的审批方式、同人去重与办理页绑定配置](/screenshots/zero-to-one/workflow-s-countersign.png)

## 3. 用内置 ShenBi Max 横向核验全套流程规则

当项目同时维护多条审批流分支时，可直接让右侧 **`ShenBi Max`（`centit/qwq`）** 一次性读取工作区内全部 `.flow.json` 工件并输出对比核验表，快速排查节点代码、`mode` 参数或出口条件是否一致：

![ShenBi Max 实机读取工作区五个出库审批 .flow.json 文件后生成的 S/O/W/L/F 节点规则核验表](/screenshots/zero-to-one/agent-flow-comparison.png)

下表整理自 `TestOnt01` 实机核验结果，可直接作为项目选型速查表：

| 审批模式         | 节点 `mode` 配置        | 推进与完成判定规则                                             | 典型适用场景                                      |
| ---------------- | ----------------------- | -------------------------------------------------------------- | ------------------------------------------------- |
| **`S` 并行会签** | `mode: "S"`             | 并行展开全部审批人，**全员同意**方可通过；任一人驳回即走否决线 | 大宗油料/高值物资出库（仓管、财务、安环三方联审） |
| **`O` 并行或签** | `mode: "O"`             | 并行分发给同组审批人，**任意一人同意**立即通过                 | 值班主管池快速放行日常小额领用                    |
| **`W` 并行票决** | `mode: "W", param: "2"` | 按设定票数/权重阈值判定（如 3 人中至少 2 票同意即通过）        | 采购批次评审委员会、盘点差异核销表决              |
| **`L` 逐层审批** | `mode: "L"`             | 按人员顺序或行政汇报链依次串行推进，末位同意后办结             | 班组长 → 车间主任 → 分管副总逐级报批              |
| **`F` 动态自由** | `mode: "F"`             | 首审人办理同意时动态指定下一审批人，留空即结束审批链           | 临时调拨、跨部门特批等非固定路径公文流转          |

<figure class="tutorial-media">
  <video
    class="tutorial-video"
    :src="withBase('/screenshots/zero-to-one/v4-agent-countersign-flow.mp4')"
    :poster="withBase('/screenshots/zero-to-one/deliverables-overview.png')"
    autoplay
    loop
    muted
    playsinline
    controls
    preload="metadata"
  ></video>
  <figcaption>实机录屏：从 11 节点复合保存 Gateway 接口 → 审批工作流画布与节点检查器 → 右侧 ShenBi Max 同屏核对五种审批规则</figcaption>
</figure>

后端接口与审批引擎就绪后，下一步我们将同时构建 **PC 桌面端业务页（`.page.json`）** 与 **375px 移动端掌上工作台/审批页（`.mobile.json`）**。
