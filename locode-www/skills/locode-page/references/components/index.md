# Page Component Index

Read this index first. After deciding which components a page needs, read only the listed component contract files for those components.

Generated from `packages/schema/contracts/page`. Total components: 113.

## chart

- `Chart.Area` -> `chart/chart-area.md` - 折线与坐标轴之间区域着色，强调累计总量与趋势变化，适用于流量、销售额趋势展示
- `Chart.Bar` -> `chart/chart-bar.md` - 水平方向柱状图，适用于类别名称较长、排行榜、横向对比场景
- `Chart.Column` -> `chart/chart-column.md` - 展示各类别之间的数据对比，适用于月度销售额、部门人数、品类排行等场景
- `Chart.Gauge` -> `chart/chart-gauge.md` - 展示单一指标的达成进度或比率，适用于 KPI 完成率、系统使用率、业务目标进度等场景
- `Chart.Line` -> `chart/chart-line.md` - 展示数据连续变化趋势，适用于时间序列、月度/季度趋势分析、多指标对比折线
- `Chart.Pie` -> `chart/chart-pie.md` - 展示各部分占总体的比例关系，适用于部门占比、类别分布、资源分配等场景；innerRadius >0 时变为环图

## data-display

- `Avatar` -> `data-display/avatar.md` - antd.Avatar
- `Avatar.Group` -> `data-display/avatar-group.md` - antd.Avatar.Group
- `Badge` -> `data-display/badge.md` - antd.Badge
- `Badge.Ribbon` -> `data-display/badge-ribbon.md` - antd.Badge.Ribbon
- `Calendar` -> `data-display/calendar.md` - antd.Calendar
- `Card` -> `data-display/card.md` - 通用内容容器、信息分组卡片、KPI展示块
- `Carousel` -> `data-display/carousel.md` - antd.Carousel
- `Collapse` -> `data-display/collapse.md` - antd.Collapse
- `Collapse.Panel` -> `data-display/collapse-panel.md` - antd.Collapse.Panel
- `Descriptions` -> `data-display/descriptions.md` - 展示详情键值对信息（如事项基本信息、订单详情）
- `Descriptions.Item` -> `data-display/descriptions-item.md` - antd.Descriptions.Item
- `Empty` -> `data-display/empty.md` - antd.Empty
- `Image` -> `data-display/image.md` - antd.Image
- `Image.PreviewGroup` -> `data-display/image-preview-group.md` - antd.Image.PreviewGroup
- `Popover` -> `data-display/popover.md` - antd.Popover
- `QRCode` -> `data-display/qr-code.md` - antd.QRCode
- `Segmented` -> `data-display/segmented.md` - antd.Segmented
- `Statistic` -> `data-display/statistic.md` - 展示KPI数值、汇总指标、数字看板（如会议数、完成率）
- `Statistic.Countdown` -> `data-display/statistic-countdown.md` - antd.Statistic.Countdown
- `Table` -> `data-display/table.md` - 展示多行结构化数据列表，支持分页、排序、筛选
- `Tag` -> `data-display/tag.md` - antd.Tag
- `Tag.CheckableTag` -> `data-display/tag-checkable-tag.md` - antd.Tag.CheckableTag
- `Timeline` -> `data-display/timeline.md` - 展示时序动态、操作日志、历史记录、最新动态列表
- `Timeline.Item` -> `data-display/timeline-item.md` - antd.Timeline.Item
- `Tooltip` -> `data-display/tooltip.md` - antd.Tooltip
- `Tour` -> `data-display/tour.md` - antd.Tour
- `Tree` -> `data-display/tree.md` - antd.Tree
- `Tree.DirectoryTree` -> `data-display/tree-directory-tree.md` - antd.Tree.DirectoryTree
- `Tree.TreeNode` -> `data-display/tree-tree-node.md` - antd.Tree.TreeNode
- `WorkflowInstanceGraph` -> `data-display/workflow-instance-graph.md` - 在业务页面的弹窗或抽屉中只读展示流程实例节点、连线和运行状态

## data-entry

- `AutoComplete` -> `data-entry/auto-complete.md` - antd.AutoComplete
- `Cascader` -> `data-entry/cascader.md` - antd.Cascader
- `Checkbox` -> `data-entry/checkbox.md` - antd.Checkbox
- `Checkbox.Group` -> `data-entry/checkbox-group.md` - antd.Checkbox.Group
- `ColorPicker` -> `data-entry/color-picker.md` - antd.ColorPicker
- `DatePicker` -> `data-entry/date-picker.md` - antd.DatePicker
- `DatePicker.RangePicker` -> `data-entry/date-picker-range-picker.md` - antd.DatePicker.RangePicker
- `DictionaryPicker` -> `data-entry/dictionary-picker.md` - 从平台数据字典中选择业务编码，值为 dataCode
- `FileUpload` -> `data-entry/file-upload.md` - 需要对接后台文件接口、保存 fileId 并回显文件信息的表单上传字段
- `Form` -> `data-entry/form.md` - antd.Form
- `Form.Item` -> `data-entry/form-item.md` - antd.Form.Item
- `Input` -> `data-entry/input.md` - antd.Input
- `InputNumber` -> `data-entry/input-number.md` - antd.InputNumber
- `Mentions` -> `data-entry/mentions.md` - antd.Mentions
- `Radio` -> `data-entry/radio.md` - antd.Radio
- `Radio.Group` -> `data-entry/radio-group.md` - antd.Radio.Group
- `Rate` -> `data-entry/rate.md` - antd.Rate
- `Select` -> `data-entry/select.md` - antd.Select
- `Slider` -> `data-entry/slider.md` - antd.Slider
- `Switch` -> `data-entry/switch.md` - antd.Switch
- `TimePicker` -> `data-entry/time-picker.md` - antd.TimePicker
- `Transfer` -> `data-entry/transfer.md` - antd.Transfer
- `TreeSelect` -> `data-entry/tree-select.md` - antd.TreeSelect
- `UnitPicker` -> `data-entry/unit-picker.md` - 从当前租户的系统机构树中选择部门或机构，值为 unitCode
- `UnitUserPicker` -> `data-entry/unit-user-picker.md` - 从指定机构及其可选下级机构中选择人员，值为 userCode
- `Upload` -> `data-entry/upload.md` - antd.Upload
- `Upload.Dragger` -> `data-entry/upload-dragger.md` - antd.Upload.Dragger
- `UserPicker` -> `data-entry/user-picker.md` - 从当前租户的系统用户中选择责任人、协办人、审批人等，值为 userCode

## feedback

- `Alert` -> `feedback/alert.md` - antd.Alert
- `Drawer` -> `feedback/drawer.md` - antd.Drawer
- `Modal` -> `feedback/modal.md` - antd.Modal
- `Popconfirm` -> `feedback/popconfirm.md` - antd.Popconfirm
- `Progress` -> `feedback/progress.md` - antd.Progress
- `Result` -> `feedback/result.md` - antd.Result
- `Skeleton` -> `feedback/skeleton.md` - antd.Skeleton
- `Skeleton.Button` -> `feedback/skeleton-button.md` - antd.Skeleton.Button
- `Skeleton.Image` -> `feedback/skeleton-image.md` - antd.Skeleton.Image
- `Skeleton.Input` -> `feedback/skeleton-input.md` - antd.Skeleton.Input
- `Spin` -> `feedback/spin.md` - antd.Spin
- `Watermark` -> `feedback/watermark.md` - antd.Watermark

## general

- `Button` -> `general/button.md` - antd.Button
- `FloatButton` -> `general/float-button.md` - antd.FloatButton
- `FloatButton.BackTop` -> `general/float-button-back-top.md` - antd.FloatButton.BackTop
- `FloatButton.Group` -> `general/float-button-group.md` - antd.FloatButton.Group
- `Icon` -> `general/icon.md` - antd.Icon
- `Typography.Paragraph` -> `general/typography-paragraph.md` - antd.Typography.Paragraph
- `Typography.Text` -> `general/typography-text.md` - antd.Typography.Text
- `Typography.Title` -> `general/typography-title.md` - antd.Typography.Title

## layout

- `Col` -> `layout/col.md` - antd.Col
- `Container` -> `layout/container.md` - shenbi.Container
- `Divider` -> `layout/divider.md` - antd.Divider
- `Flex` -> `layout/flex.md` - antd.Flex
- `Layout` -> `layout/layout.md` - antd.Layout
- `Layout.Content` -> `layout/layout-content.md` - antd.Layout.Content
- `Layout.Footer` -> `layout/layout-footer.md` - antd.Layout.Footer
- `Layout.Header` -> `layout/layout-header.md` - antd.Layout.Header
- `Layout.Sider` -> `layout/layout-sider.md` - antd.Layout.Sider
- `Masonry` -> `layout/masonry.md` - antd.Masonry
- `Model` -> `layout/model.md` - 将另一个页面作为可复用组件嵌入
- `Row` -> `layout/row.md` - antd.Row
- `Space` -> `layout/space.md` - 控制相邻元素间距（如按钮组、标签组），不适合用作动态/历史记录列表容器
- `Space.Compact` -> `layout/space-compact.md` - antd.Space.Compact
- `Splitter` -> `layout/splitter.md` - antd.Splitter
- `Splitter.Panel` -> `layout/splitter-panel.md` - antd.Splitter.Panel

## navigation

- `Anchor` -> `navigation/anchor.md` - antd.Anchor
- `Breadcrumb` -> `navigation/breadcrumb.md` - antd.Breadcrumb
- `Dropdown` -> `navigation/dropdown.md` - antd.Dropdown
- `Menu` -> `navigation/menu.md` - antd.Menu
- `Pagination` -> `navigation/pagination.md` - antd.Pagination
- `Steps` -> `navigation/steps.md` - 展示流程步骤、审批进度、任务完成阶段
- `Tabs` -> `navigation/tabs.md` - 多视图内容切换、分类内容展示（如全部/进行中/已完成）
- `Tabs.TabPane` -> `navigation/tabs-tab-pane.md` - antd.Tabs.TabPane

## other

- `Affix` -> `other/affix.md` - antd.Affix
- `AgentBubble` -> `other/agent-bubble.md` - 页面添加业务助手或知识问答时，显式设置 agentProfileId 为 default，无需查找或创建 Agent Profile 文件。编辑已有组件时保留原有 Profile 标识。
- `App` -> `other/app.md` - antd.App
- `BackTop` -> `other/back-top.md` - antd.BackTop
- `ConfigProvider` -> `other/config-provider.md` - antd.ConfigProvider

## chart

- `Chart.Area` -> `chart/chart-area.md` - 折线与坐标轴之间区域着色，强调累计总量与趋势变化，适用于流量、销售额趋势展示
- `Chart.Bar` -> `chart/chart-bar.md` - 水平方向柱状图，适用于类别名称较长、排行榜、横向对比场景
- `Chart.Column` -> `chart/chart-column.md` - 展示各类别之间的数据对比，适用于月度销售额、部门人数、品类排行等场景
- `Chart.Gauge` -> `chart/chart-gauge.md` - 展示单一指标的达成进度或比率，适用于 KPI 完成率、系统使用率、业务目标进度等场景
- `Chart.Line` -> `chart/chart-line.md` - 展示数据连续变化趋势，适用于时间序列、月度/季度趋势分析、多指标对比折线
- `Chart.Pie` -> `chart/chart-pie.md` - 展示各部分占总体的比例关系，适用于部门占比、类别分布、资源分配等场景；innerRadius >0 时变为环图

## data-display

- `Avatar` -> `data-display/avatar.md` - antd.Avatar
- `Avatar.Group` -> `data-display/avatar-group.md` - antd.Avatar.Group
- `Badge` -> `data-display/badge.md` - antd.Badge
- `Badge.Ribbon` -> `data-display/badge-ribbon.md` - antd.Badge.Ribbon
- `Calendar` -> `data-display/calendar.md` - antd.Calendar
- `Card` -> `data-display/card.md` - 通用内容容器、信息分组卡片、KPI展示块
- `Carousel` -> `data-display/carousel.md` - antd.Carousel
- `Collapse` -> `data-display/collapse.md` - antd.Collapse
- `Collapse.Panel` -> `data-display/collapse-panel.md` - antd.Collapse.Panel
- `Descriptions` -> `data-display/descriptions.md` - 展示详情键值对信息（如事项基本信息、订单详情）
- `Descriptions.Item` -> `data-display/descriptions-item.md` - antd.Descriptions.Item
- `Empty` -> `data-display/empty.md` - antd.Empty
- `Image` -> `data-display/image.md` - antd.Image
- `Image.PreviewGroup` -> `data-display/image-preview-group.md` - antd.Image.PreviewGroup
- `Popover` -> `data-display/popover.md` - antd.Popover
- `QRCode` -> `data-display/qr-code.md` - antd.QRCode
- `Segmented` -> `data-display/segmented.md` - antd.Segmented
- `Statistic` -> `data-display/statistic.md` - 展示KPI数值、汇总指标、数字看板（如会议数、完成率）
- `Statistic.Countdown` -> `data-display/statistic-countdown.md` - antd.Statistic.Countdown
- `Table` -> `data-display/table.md` - 展示多行结构化数据列表，支持分页、排序、筛选
- `Tag` -> `data-display/tag.md` - antd.Tag
- `Tag.CheckableTag` -> `data-display/tag-checkable-tag.md` - antd.Tag.CheckableTag
- `Timeline` -> `data-display/timeline.md` - 展示时序动态、操作日志、历史记录、最新动态列表
- `Timeline.Item` -> `data-display/timeline-item.md` - antd.Timeline.Item
- `Tooltip` -> `data-display/tooltip.md` - antd.Tooltip
- `Tour` -> `data-display/tour.md` - antd.Tour
- `Tree` -> `data-display/tree.md` - antd.Tree
- `Tree.DirectoryTree` -> `data-display/tree-directory-tree.md` - antd.Tree.DirectoryTree
- `Tree.TreeNode` -> `data-display/tree-tree-node.md` - antd.Tree.TreeNode

## data-entry

- `AutoComplete` -> `data-entry/auto-complete.md` - antd.AutoComplete
- `Cascader` -> `data-entry/cascader.md` - antd.Cascader
- `Checkbox` -> `data-entry/checkbox.md` - antd.Checkbox
- `Checkbox.Group` -> `data-entry/checkbox-group.md` - antd.Checkbox.Group
- `ColorPicker` -> `data-entry/color-picker.md` - antd.ColorPicker
- `DatePicker` -> `data-entry/date-picker.md` - antd.DatePicker
- `DatePicker.RangePicker` -> `data-entry/date-picker-range-picker.md` - antd.DatePicker.RangePicker
- `DictionaryPicker` -> `data-entry/dictionary-picker.md` - 平台数据字典选择器；必须配置 catalogCode，值为 dataCode 或 dataCode[]
- `Form` -> `data-entry/form.md` - antd.Form
- `Form.Item` -> `data-entry/form-item.md` - antd.Form.Item
- `Input` -> `data-entry/input.md` - antd.Input
- `InputNumber` -> `data-entry/input-number.md` - antd.InputNumber
- `Mentions` -> `data-entry/mentions.md` - antd.Mentions
- `Radio` -> `data-entry/radio.md` - antd.Radio
- `Radio.Group` -> `data-entry/radio-group.md` - antd.Radio.Group
- `Rate` -> `data-entry/rate.md` - antd.Rate
- `Select` -> `data-entry/select.md` - antd.Select
- `Slider` -> `data-entry/slider.md` - antd.Slider
- `Switch` -> `data-entry/switch.md` - antd.Switch
- `TimePicker` -> `data-entry/time-picker.md` - antd.TimePicker
- `Transfer` -> `data-entry/transfer.md` - antd.Transfer
- `TreeSelect` -> `data-entry/tree-select.md` - antd.TreeSelect
- `FileUpload` -> `data-entry/file-upload.md` - Locode 后台文件上传组件；文件/附件/头像/图片字段默认优先使用，自动对接 `/file` 上传、信息回显和预览接口，表单值为 fileId 或 fileId[]
- `UserPicker` -> `data-entry/user-picker.md` - 系统人员选择器；复用租户用户目录，单选值为 userCode，多选值为 userCode[]
- `UnitPicker` -> `data-entry/unit-picker.md` - 系统机构选择器；复用租户机构树，单选值为 unitCode，多选值为 unitCode[]
- `UnitUserPicker` -> `data-entry/unit-user-picker.md` - 机构人员选择器；unitCode 可选，值始终为 userCode 或 userCode[]
- `Upload` -> `data-entry/upload.md` - antd.Upload
- `Upload.Dragger` -> `data-entry/upload-dragger.md` - antd.Upload.Dragger

## feedback

- `Alert` -> `feedback/alert.md` - antd.Alert
- `Drawer` -> `feedback/drawer.md` - antd.Drawer
- `Modal` -> `feedback/modal.md` - antd.Modal
- `Popconfirm` -> `feedback/popconfirm.md` - antd.Popconfirm
- `Progress` -> `feedback/progress.md` - antd.Progress
- `Result` -> `feedback/result.md` - antd.Result
- `Skeleton` -> `feedback/skeleton.md` - antd.Skeleton
- `Skeleton.Button` -> `feedback/skeleton-button.md` - antd.Skeleton.Button
- `Skeleton.Image` -> `feedback/skeleton-image.md` - antd.Skeleton.Image
- `Skeleton.Input` -> `feedback/skeleton-input.md` - antd.Skeleton.Input
- `Spin` -> `feedback/spin.md` - antd.Spin
- `Watermark` -> `feedback/watermark.md` - antd.Watermark

## general

- `Button` -> `general/button.md` - antd.Button
- `FloatButton` -> `general/float-button.md` - antd.FloatButton
- `FloatButton.BackTop` -> `general/float-button-back-top.md` - antd.FloatButton.BackTop
- `FloatButton.Group` -> `general/float-button-group.md` - antd.FloatButton.Group
- `Icon` -> `general/icon.md` - antd.Icon
- `Typography.Paragraph` -> `general/typography-paragraph.md` - antd.Typography.Paragraph
- `Typography.Text` -> `general/typography-text.md` - antd.Typography.Text
- `Typography.Title` -> `general/typography-title.md` - antd.Typography.Title

## layout

- `Col` -> `layout/col.md` - antd.Col
- `Container` -> `layout/container.md` - shenbi.Container
- `Divider` -> `layout/divider.md` - antd.Divider
- `Flex` -> `layout/flex.md` - antd.Flex
- `Layout` -> `layout/layout.md` - antd.Layout
- `Layout.Content` -> `layout/layout-content.md` - antd.Layout.Content
- `Layout.Footer` -> `layout/layout-footer.md` - antd.Layout.Footer
- `Layout.Header` -> `layout/layout-header.md` - antd.Layout.Header
- `Layout.Sider` -> `layout/layout-sider.md` - antd.Layout.Sider
- `Masonry` -> `layout/masonry.md` - antd.Masonry
- `Model` -> `layout/model.md` - 将另一个页面作为可复用组件嵌入
- `Row` -> `layout/row.md` - antd.Row
- `Space` -> `layout/space.md` - 控制相邻元素间距（如按钮组、标签组），不适合用作动态/历史记录列表容器
- `Space.Compact` -> `layout/space-compact.md` - antd.Space.Compact
- `Splitter` -> `layout/splitter.md` - antd.Splitter
- `Splitter.Panel` -> `layout/splitter-panel.md` - antd.Splitter.Panel

## navigation

- `Anchor` -> `navigation/anchor.md` - antd.Anchor
- `Breadcrumb` -> `navigation/breadcrumb.md` - antd.Breadcrumb
- `Dropdown` -> `navigation/dropdown.md` - antd.Dropdown
- `Menu` -> `navigation/menu.md` - antd.Menu
- `Pagination` -> `navigation/pagination.md` - antd.Pagination
- `Steps` -> `navigation/steps.md` - 展示流程步骤、审批进度、任务完成阶段
- `Tabs` -> `navigation/tabs.md` - 多视图内容切换、分类内容展示（如全部/进行中/已完成）
- `Tabs.TabPane` -> `navigation/tabs-tab-pane.md` - antd.Tabs.TabPane

## other

- `Affix` -> `other/affix.md` - antd.Affix
- `App` -> `other/app.md` - antd.App
- `BackTop` -> `other/back-top.md` - antd.BackTop
- `ConfigProvider` -> `other/config-provider.md` - antd.ConfigProvider
