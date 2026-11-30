# 文件与编辑器模型

在乐扣 IDE 中，一切业务资产均抽象为虚拟文件系统（VFS）中的 **类型化文档节点**。工作区宿主根据文件的 **文档类型（DocType）** 与 **顶层协议标识**，动态挂载匹配的画布渲染器（Canvas Renderer）、左侧文件上下文面板、右侧属性检视器及底部控制台扩展页签。

## 七类核心研发工件对照表

| 工件名称           | 文件后缀         | 顶层核心协议特征                                             | 左侧上下文页签                  | 底部控制台专属页签         |
| ------------------ | ---------------- | ------------------------------------------------------------ | ------------------------------- | -------------------------- |
| **桌面标准页面**   | `.page.json`     | `PageSchema`（Ant Design PC 组件契约）                       | `组件 / 大纲 / 子视图 / 上下文` | `问题 / 调试`              |
| **移动标准页面**   | `.mobile.json`   | 移动端 `PageSchema`（Ant Design Mobile 契约）                | `组件 / 大纲 / 子视图 / 上下文` | `问题 / 调试`              |
| **定制代码页面**   | `.page.tsx`      | 受控 React TSX 模块（`export default`）                      | 代码结构与预览工具              | `问题 / 调试`              |
| **接口与数据作业** | `.api.json`      | `type: "api-gateway"`（`nodes` + `edges`）                   | `组件 / 大纲 / 上下文`          | `问题 / 日志与状态 / 调试` |
| **业务与审批流程** | `.flow.json`     | `type: "workflow-flow"`（节点、连线与上下文）                | `组件 / 大纲 / 上下文`          | `问题`                     |
| **数据库 ER 设计** | `.db.json`       | `type: "database-er-module-table-design"`（`unified` V1/V2） | `分组`                          | `问题 / 设计`              |
| **业务本体模型**   | `.ontology.json` | `$schema: "locode.business-ontology/v1"`                     | 本体树与辅助视图                | `设计 / 校验与发布`        |

## 两种文档接管模式（Document Ownership）

为了兼顾页面树高频微调与图编辑器（React Flow）复杂拓扑计算，IDE 内核设计了两类文档提供者桥接机制：

1. **核心状态树托管（Page Document Provider）**：
   - 面向 `.page.json` 与 `.mobile.json`，由编辑器内核直接持有组件树快照、历史撤销栈（Undo/Redo）与节点补丁（Schema Patch），保证画布拖拽、大纲移动与右侧属性编辑毫秒级同源联动。
2. **渲染器自持文档桥接（Renderer Document Provider）**：
   - 面向 `.api.json`、`.flow.json`、`.db.json` 与 `.ontology.json` 等专业画布编辑器。画布自行维护图节点坐标、端口吸附与局部历史栈，并通过标准桥接回调向宿主同步 `dirty` 脏标记、撤销可用状态及保存序列化结果。

## 为什么会提示“没有可用编辑器”或“设计文档格式不支持”？

当外部手工导入或脚本直接写入了不符合上述顶层协议特征的 JSON（例如将旧版散装 `{ nodes, edges }` 直接写入 `.db.json`，缺少 `type: "database-er-module-table-design"` 与 `format: "unified"`，或 `.api.json` 缺失 `type: "api-gateway"`）时，渲染器会主动拦截并给出格式提示，防止以错误结构覆盖源文件。此时可通过工具栏源码查看器或单文件 `版本管理` 核对顶层字段。
