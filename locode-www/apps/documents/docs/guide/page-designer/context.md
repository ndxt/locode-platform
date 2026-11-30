# 页面上下文（参数、State、方法与数据源）

`上下文` 页签是页面的响应式数据中枢。页面上的筛选框绑定、表格远程加载、按钮点击动作链、计算状态以及面向运行期业务助手的预填契约，全部在这里统一声明与维护。

![页面设计器上下文面板：页面参数、State、方法、计算属性、数据源与地址同步](/screenshots/page-designer/context-panel.png)

## 六大上下文分组详解

| 分组名称                 | Schema 对应键             | 核心职责                                                                      | 表达式引用语法                               |
| ------------------------ | ------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------- |
| **1. 页面参数**          | `params` / `paramsSchema` | 接收外部路由跳转、工作流 `PageBinding` 或运行期业务助手传入的初始参数         | <code v-pre>{{params.orderId}}</code>        |
| **2. 页面状态（State）** | `state`                   | 维护页面生命周期内的可变状态（表单条件、表格加载态、选中行键、抽屉开关等）    | <code v-pre>{{state.loading}}</code>         |
| **3. 计算属性**          | `computed`                | 声明依赖 `params` 或 `state` 自动重算的纯派生值（如是否已勾选行、合计金额）   | <code v-pre>{{computed.hasSelection}}</code> |
| **4. 页面方法**          | `methods`                 | 封装可被多个按钮或生命周期复用的 `ActionChain` 动作链序列                     | 事件中调用 `callMethod`                      |
| **5. 数据源**            | `dataSources`             | 定义关联后端 Gateway API 的请求方法、URL、动态参数映射与回调加工              | 方法中执行 `fetch` 触发                      |
| **6. 地址同步**          | `urlSync`                 | 将关键查询条件或页码双向同步至浏览器地址栏 Query 参数，支持刷新保态与分享链接 | 自动双向同步                                 |

---

## 重点规范一：为参数补齐 `paramsSchema`（打通运行期业务助手）

在维护 **页面参数** 时，除了填写参数名和本地调试默认值外，强烈建议同步完善参数的结构化约束（类型 `kind`、是否必填 `required`、枚举可选值 `enum` 及业务含义描述）：

- 系统会自动将 `ContextValueSchema` 投影为标准调用契约，运行期 **应用业务助手** 即可识别该页面支持哪些预填参数，生成精准的“打开业务页面”导流卡片；
- **遵循单次预填准则**：外部传入的 `params` 应通过页面挂载初始化动作（`init / onMounted`）**一次性写入 `state`**，页面内的输入框绑定 `state` 而非直接死绑只读 `params`，确保用户后续手动清空或修改筛选词时流畅自然（详见 [应用业务助手契约指南](../scenarios/business-assistant)）。

---

## 重点规范二：用页面 `方法` 组织高可维护的动作链

避免把七八步串行动作直接内联写在某个按钮的点击事件里。推荐在 **方法（`methods`）** 中创建语义化方法（如 `searchApplications`、`resetFilters`、`openDetailDrawer`）：

```json
{
  "searchApplications": {
    "body": [
      { "type": "setState", "key": "loading", "value": true },
      { "type": "fetch", "datasource": "approvalList" },
      { "type": "setState", "key": "loading", "value": false }
    ]
  }
}
```

- **必填项注意**：编写 `setState` 清空字符串或下拉框条件时，请显式传入明确值（例如 `""` 或 `null`），不要留空缺失 `value` 字段，否则底部 `问题` 面板会提示 `动作 setState 缺少参数 value`。
- **善用引用计数防误删**：每个状态变量与方法右侧都会实时显示当前页面内的**被引用次数**。重命名或删除高引用计数的变量前，请先确认关联组件属性与方法动作已同步更新。
