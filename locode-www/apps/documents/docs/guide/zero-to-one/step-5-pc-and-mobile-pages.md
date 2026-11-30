<script setup>
import { withBase } from 'vitepress';
</script>

# PC 与移动页面

Locode 支持在同一套后端接口与流程契约之上，分别构建面向桌面管理后台的 **PC 页面（`.page.json`，基于 Ant Design 桌面组件契约）** 与面向手机触屏的 **移动端页面（`.mobile.json`，基于 Ant Design Mobile 组件契约）**，彻底告别把宽表硬塞进手机小屏的糟糕体验。

## 1. 构建 PC 桌面端管理与录入页（`1200 × 800`）

在《库存管理系统（`TestOnt01`）》中打开桌面端表单页 **`出库申请明细`**。画布顶部的设备预览栏默认激活 **PC 桌面视口（`1200 × 800`）**：

- **左侧组件与结构栏**：提供 `布局`、`通用`、`导航`、`录入`（输入框、选择器、级联、日期、数字、字典选择器 `Dictionary`、选人组件 `UserPicker`、选部门 `UnitPicker`）等完整桌面端物料，以及 `大纲`、`子视图`、`上下文` 页签。
- **中间可视化画布**：选中外层 `Form` 容器（`oilOutboundReview...`），蓝色选框与快捷工具条实时高亮；底部诊断栏自动执行静态契约检查（显示 **`问题 0：当前文件没有问题。`**）。
- **右侧四维检查器**：按 **`属性 / 事件 / 高级 / 样式`**（细分 `数据`、`样式`、`交互`、`高级`）配置字段校验规则、数据源绑定与提交回调动作链。

![PC 页面设计器实拍（TestOnt01）：1200×800 桌面视口下的出库申请表单、左侧 Ant Design 组件库、底部零问题诊断与右侧属性检查器](/screenshots/zero-to-one/agent-pc-page-canvas.png)

使用内置 **`ShenBi Max`** 生成或精修 PC 页面时，智能体会依次激活 `locode-page` 与默认视觉质量门禁技能 `locode-page-theme`，自动对齐后台页面壳层、卡片留白、表格行操作列与弹窗表单布局。可直接输入如下指令：

```text
请基于已发布的出库查询与保存接口，创建或优化「我的出库申请」PC 列表页：顶部放单号与状态筛选栏（绑定 SUPPLY_STATUS 字典），中部放分页表格与状态徽标，行操作提供查看详情与发起申请弹窗。
```

## 2. 构建 `375 × 667` 移动端工作台与掌上审批页

移动端页面（`.mobile.json`）并非桌面页面的简单缩放，而是拥有独立的 **Ant Design Mobile** 专属物料库与触屏交互范式。切换到样板应用 **《移动端壳测试（`Pntkpkaw`）》** 打开 **`移动工作台`**：

- **专属移动物料库**：左侧组件栏自动切换为 `AutoCenter`、`SafeArea`（安全区适配）、`Grid`、`CapsuleTabs`、`JumboTabs`、`NavBar`、`SideBar`、`TabBar`、`CascaderView`、`CheckList`、`Picker`、`SearchBar`、`Stepper`、`FloatingPanel` 等移动端原生感组件。
- **掌上列表体验**：在 `375 × 667` 真机外框内，顶部展示待办汇总（`全部申请 · 24 条 · 10 条待审批，向左滑可处理`），单据以紧凑卡片流呈现，支持左滑快捷审批与点击进入详情。

![移动端页面设计器实拍（Pntkpkaw）：375×667 真机外框内的「移动工作台」与左侧 Ant Design Mobile 专属组件面板](/screenshots/zero-to-one/mobile-workbench-canvas.png)

再打开同目录下的 **`请假详情`** 移动审批页，可以看到掌上审批单的标准三段式布局：**顶部返回栏（`请假详情`）→ 中部只读单据摘要卡片（单号、时间、天数、事由）→ 底部吸底双按钮操作栏（红色描边 `驳回` + 主色实心 `通过`）**，方便单手拇指直接点按提交审批结论：

![移动端审批详情页实拍（Pntkpkaw）：顶部导航、单据关键字段卡片与底部吸底「驳回 / 通过」双动作按钮](/screenshots/zero-to-one/mobile-page-canvas.png)

## 3. 用 MCP 执行页面静态契约与测试校验

通过外部 MCP 客户端批量生成 `.page.json` 或 `.mobile.json` 后，除了常规的 `artifact_validate` -> `artifact_stage` -> `artifact_commit`，还可以调用页面级静态测试工具提前拦截死链或未声明的组件属性：

```json
// 1. 读取页面测试上下文（含绑定的数据源、动作链与网关接口目标）
{
  "applicationId": "Pntkpkaw",
  "fileId": "b47297c03c5fccc96f7f39babff17790"
}
// 对应工具：test_read_page_test_context -> test_validate_page_static
```

<figure class="tutorial-media">
  <video
    class="tutorial-video"
    :src="withBase('/screenshots/zero-to-one/v5-agent-mobile-page.mp4')"
    :poster="withBase('/screenshots/zero-to-one/mobile-page-canvas.png')"
    autoplay
    loop
    muted
    playsinline
    controls
    preload="metadata"
  ></video>
  <figcaption>实机录屏：从 1200×800 PC 表单画布 → Pntkpkaw 375×667 移动工作台与掌上审批页 → 角色权限矩阵与发布中心闭环</figcaption>
</figure>

双端页面全部通过零告警校验后，下一步我们将把页面挂载到业务菜单树，完成角色与接口授权矩阵，并通过 **发布中心** 与 **Git 版本库** 正式发布上线。
