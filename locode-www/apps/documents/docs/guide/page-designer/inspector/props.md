# 属性页签（Props）

`属性` 页签用于配置当前选中组件的静态业务参数与动态响应式数据绑定。所有可配置项均按 **基础、状态、图标、数据、外观、高级能力** 等折叠卡片清晰归类，修改过的分组右侧会显示蓝色计数徽标（如 `2 项`），每个字段旁均提供一键 **`重置`** 按钮恢复契约默认值。

![右侧检查器属性页签：按钮文本、主要/默认类型分段切换与分组折叠](/screenshots/page-designer/inspector-props.png)

## 一、静态值配置 vs 动态表达式绑定

大多数字段同时支持直接填入静态字面量，或点击表达式切换钮绑定上下文动态值：

- **静态配置**：如按钮文本填 `新建申请`、类型点选 `主要`、抽屉宽度填 `520`；
- **动态表达式（双花括号语法）**：
  - 绑定页面状态：将输入框的 `value` 设为 <code v-pre>{{state.applicant}}</code>，将表格的 `loading` 设为 <code v-pre>{{state.loading}}</code>；
  - 绑定计算属性：将“批量删除”按钮的 `disabled` 设为 <code v-pre>{{!computed.hasSelection}}</code>；
  - 绑定弹窗载荷：在详情抽屉内部用 <code v-pre>{{dialogPayload?.applicant ?? "-"}}</code> 安全读取打开抽屉时传入的当前行记录。

---

## 二、高频核心组件属性配置要点

1. **数据表格（`Table`）**：
   - 必填 **`rowKey`**（如 `orderId` 或 `key`），避免勾选框与翻页出现行状态错乱；
   - 将数据源绑定至 `dataSources` 返回列表或 `state.records`；
   - 在列编辑器中维护列标题、`dataIndex`、列宽、对齐方式，状态列推荐关联标准数据字典或渲染语义色 `Tag`，最末列固定为行级操作列（查看 / 编辑 / 审批）。
2. **表单录入控件（`Input / Select / DatePicker`）**：
   - 统一补齐清晰的 `placeholder` 占位提示（如 `请输入申请人姓名`、`请选择所属部门`）；
   - 下拉选择器优先关联 **配置与管理 → 数据字典** 编码，开启 `allowClear` 支持一键清空筛选。
3. **模态框与抽屉（`Modal / Drawer`）**：
   - 将打开状态绑定到布尔型 State（如 <code v-pre>{{state.modalOpen}}</code>），配合 `子视图` 面板编辑内部表单布局。
