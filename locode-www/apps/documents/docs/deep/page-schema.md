# 页面 Schema 与运行时编译

页面设计器（`.page.json` / `.mobile.json`）持久化保存的并非僵化的静态 HTML，而是一份结构严谨、可静态校验、可被运行时引擎直接编译为原生 React 组件树的声明式契约——**`PageSchema`**。

## `PageSchema` 六大核心组成段落

```json
{
  "id": "docs-page-designer-main",
  "name": "出库申请审批列表",
  "paramsSchema": {
    "type": "object",
    "properties": {
      "departmentId": { "type": "string", "title": "申请部门" },
      "status": { "type": "string", "title": "审批状态" }
    }
  },
  "state": {
    "departmentId": "",
    "status": "",
    "modalOpen": false
  },
  "dataSources": [],
  "methods": {},
  "lifeCycles": {},
  "tree": []
}
```

| 段落字段                      | 对应可视化编辑区                  | 运行时职责说明                                                                                                                               |
| ----------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **`paramsSchema` / 页面参数** | 左侧 `上下文` → 页面参数          | 声明路由查询入参与类型契约；同时作为 **应用业务助手** 执行“打开业务页面并单次预填筛选/表单”的唯一白名单依据                                  |
| **`state` / 计算属性**        | 左侧 `上下文` → 状态与派生值      | 存放筛选条件、弹窗开关（如 `modalOpen`）、当前选中行等响应式页面状态                                                                         |
| **`dataSources`**             | 左侧 `上下文` → 数据源            | 绑定后端 Gateway API，管理请求入参映射、加载态（loading）及返回结果缓存                                                                      |
| **`methods` & `lifeCycles`**  | 左侧 `上下文` / 右侧 `事件`       | 以结构化 **动作链（ActionChain）** 定义 `onMount` 初始化拉取、查询重置、表单校验、`callGateway` 提交与消息提示                               |
| **`watchers`**                | 左侧 `上下文` → 侦听器            | 监听特定 `state` 或参数变化并触发级联刷新（如切换仓库后自动重载库位下拉项）                                                                  |
| **`tree`（组件树）**          | 中间画布 / 左侧 `大纲` / `子视图` | 递归描述每个 UI 节点的 `id`、`component` 类型、`props`、`style`、条件渲染与事件绑定（弹窗 `Modal` / 抽屉 `Drawer` 亦作为子视图节点收纳其中） |

## 表达式求值与安全边界

1. **双花括号响应式绑定**：组件属性支持通过 <code v-pre>{{state.modalOpen}}</code>、<code v-pre>{{params.departmentId}}</code> 或 <code v-pre>{{dsOutbound.data.list}}</code> 绑定动态上下文；运行时引擎对表达式进行预编译与沙盒求值，依赖项变化时仅重绘受影响的最小子树。
2. **显式序列化原则**：在动作链（如 `setState` 重置筛选条件）中，请使用明确的 JSON 可序列化值（如空字符串 `""`、`null`、`false` 或空数组 `[]`），避免传入会在 JSON 序列化时被丢弃的 `undefined`，从而通过静态校验器的完整性检查。
3. **源码检视与可视化优先**：画布右上角 `</>` 按钮支持随时查阅完整 Schema JSON；日常研发推荐优先通过可视化检视器与 MCP 契约工具修改，确保组件契约字段与枚举值始终合法。
