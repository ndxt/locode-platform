# Ant Design Mobile 组件清单

本文档用于移动端页面组件契约建设的第一版目录。主清单以 Ant Design Mobile 官网组件目录为准，完整收集分类、组件名、地址、说明、何时使用和后续实现备注。

> **2026-09-16 复核**：下表所列组件的**契约与 Setter 已全部生成**（`packages/schema/contracts/mobile/`，
> 34 个非测试 ts，按 general/layout/navigation/…/experimental/charts 分域 + state-presets.ts）——
> "只做收集、不新增契约"的阶段描述已过期；表中"已完成（已生成契约和 Setter）"状态即现状。

## 来源

- 官网组件目录：[Ant Design Mobile Components](https://mobile.ant.design/zh/components/)
- Button 示例页：[Button 按钮](https://mobile.ant.design/zh/components/button/)
- 源码目录核对：[ant-design-mobile/src/components](https://github.com/ant-design/ant-design-mobile/tree/master/src/components)

## 通用

| 组件名 | 中文名 | 官网地址                                          | 说明                         | 何时使用                                                   | 实现状态 | 备注                                                                                          |
| ------ | ------ | ------------------------------------------------- | ---------------------------- | ---------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| Button | 按钮   | <https://mobile.ant.design/zh/components/button/> | 用于开始一个即时操作。       | 标记或封装一组操作命令，响应用户点击并触发业务逻辑。       | 已完成   | 已生成移动端契约和 Setter，覆盖颜色、填充、尺寸、形状、块级、加载、禁用、样式变量和点击事件。 |
| Icon   | 图标   | <https://mobile.ant.design/zh/components/icon/>   | 提供移动端常用语义图形资源。 | 需要在按钮、导航、列表、空状态等位置表达动作或状态时使用。 | 已完成   | 已确认为图标资源能力，不生成伪造组件契约；后续接入现有图标选择器和 `antd-mobile-icons`。      |

## 布局

| 组件名     | 中文名   | 官网地址                                               | 说明                             | 何时使用                                                       | 实现状态 | 备注                                                                                             |
| ---------- | -------- | ------------------------------------------------------ | -------------------------------- | -------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| AutoCenter | 自动居中 | <https://mobile.ant.design/zh/components/auto-center/> | 让内容在可用空间内自动水平居中。 | 单行按钮、提示、空状态等内容需要自然居中但不想手写布局时使用。 | 已完成   | 已生成移动端布局契约和 Setter，覆盖 children、className 和 style。                               |
| Divider    | 分割线   | <https://mobile.ant.design/zh/components/divider/>     | 用线条或文字分隔不同内容区域。   | 列表区块、表单分组、说明内容需要视觉分隔时使用。               | 已完成   | 已生成移动端契约和 Setter，覆盖 direction、contentPosition、children、className 和 style。       |
| Grid       | 栅格     | <https://mobile.ant.design/zh/components/grid/>        | 以行列方式组织移动端内容。       | 宫格入口、快捷功能、分类导航等规则网格布局时使用。             | 已完成   | 已生成 `Grid` 和 `Grid.Item` 移动端契约及 Setter，覆盖 columns、gap、span、间距变量和 onClick。  |
| SafeArea   | 安全区   | <https://mobile.ant.design/zh/components/safe-area/>   | 适配设备顶部和底部安全区域。     | 页面贴近刘海屏、底部手势区或沉浸式容器时使用。                 | 已完成   | 已生成移动端契约和 Setter，覆盖 position、--multiple、className 和 style；新建默认 bottom。      |
| Space      | 间距     | <https://mobile.ant.design/zh/components/space/>       | 在多个子元素之间提供一致间距。   | 按钮组、标签组、表单辅助区域需要快速排列时使用。               | 已完成   | 已生成移动端容器契约和 Setter，覆盖 direction、align、justify、wrap、block、间距变量和 onClick。 |

## 导航

| 组件名      | 中文名     | 官网地址                                                | 说明                         | 何时使用                                                   | 实现状态 | 备注                                                                                                                         |
| ----------- | ---------- | ------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| CapsuleTabs | 胶囊选项卡 | <https://mobile.ant.design/zh/components/capsule-tabs/> | 胶囊形态的选项卡切换。       | 移动端顶部频道、状态筛选、分类切换需要更强视觉强调时使用。 | 已完成   | 已生成 `CapsuleTabs` 和 `CapsuleTabs.Tab` 移动端契约及 Setter，覆盖 activeKey、title、状态和 onChange。                      |
| IndexBar    | 序列       | <https://mobile.ant.design/zh/components/index-bar/>    | 按索引快速定位分组内容。     | 通讯录、城市列表、字母分组长列表需要快速跳转时使用。       | 已完成   | 已生成 `IndexBar` 和 `IndexBar.Panel` 移动端契约及 Setter，覆盖 sticky、index、title、brief、吸顶偏移和 onIndexChange。      |
| JumboTabs   | 复杂选项卡 | <https://mobile.ant.design/zh/components/jumbo-tabs/>   | 支持更丰富标题区域的选项卡。 | 标签标题需要主副标题或更复杂视觉内容时使用。               | 已完成   | 已生成 `JumboTabs` 和 `JumboTabs.Tab` 移动端契约及 Setter，覆盖 activeKey、title、description、状态和 onChange。             |
| NavBar      | 导航栏     | <https://mobile.ant.design/zh/components/nav-bar/>      | 移动页面顶部导航区域。       | 页面需要标题、返回、右侧操作入口时使用。                   | 已完成   | 已生成移动端契约和 Setter，覆盖 back、backIcon、left、right、标题、样式变量和 onBack。                                       |
| SideBar     | 侧边导航   | <https://mobile.ant.design/zh/components/side-bar/>     | 垂直侧边分类导航。           | 分类页面、商品类目、设置分组等需要左右联动结构时使用。     | 已完成   | 已生成 `SideBar` 和 `SideBar.Item` 移动端契约及 Setter，覆盖 activeKey、title、badge、disabled、样式变量和 onChange。        |
| TabBar      | 标签栏     | <https://mobile.ant.design/zh/components/tab-bar/>      | 底部主导航栏。               | App 主框架需要 2 到 5 个一级入口时使用。                   | 已完成   | 已生成 `TabBar` 和 `TabBar.Item` 移动端契约及 Setter，覆盖 activeKey、safeArea、title、badge、icon 和事件。                  |
| Tabs        | 标签页     | <https://mobile.ant.design/zh/components/tabs/>         | 常规选项卡切换内容。         | 同一页面内按分类、状态或视图切换内容时使用。               | 已完成   | 已生成 `Tabs` 和 `Tabs.Tab` 移动端契约及 Setter，覆盖 activeKey、activeLineMode、stretch、direction、title、状态和样式变量。 |

## 信息展示

| 组件名         | 中文名     | 官网地址                                                   | 说明                               | 何时使用                                                     | 实现状态 | 备注                                                                                                                           |
| -------------- | ---------- | ---------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Avatar         | 头像       | <https://mobile.ant.design/zh/components/avatar/>          | 展示用户或对象的头像。             | 列表、个人信息、评论、联系人等需要直观标识主体时使用。       | 已完成   | 已生成移动端契约和 Setter，覆盖 src、alt、fit、fallback、lazy、尺寸变量和加载事件。                                            |
| Card           | 卡片       | <https://mobile.ant.design/zh/components/card/>            | 承载一组相关内容和操作。           | 信息摘要、商品、账户、任务等内容需要独立成组时使用。         | 已完成   | 已生成移动端容器契约和 Setter，覆盖 title、icon、extra、header/body 样式、卡片变量和点击事件。                                 |
| Collapse       | 折叠面板   | <https://mobile.ant.design/zh/components/collapse/>        | 展开或收起分组内容。               | FAQ、详情分段、筛选项等需要按需显示内容时使用。              | 已完成   | 已生成 `Collapse` 和 `Collapse.Panel` 移动端契约及 Setter，覆盖 accordion、activeKey、arrowIcon、面板 key/title/状态和事件。   |
| Ellipsis       | 文本省略   | <https://mobile.ant.design/zh/components/ellipsis/>        | 控制长文本折叠和展开。             | 移动端空间有限，长描述需要省略或可展开查看时使用。           | 已完成   | 已生成移动端契约和 Setter，覆盖 content、direction、rows、展开收起文案和事件。                                                 |
| FloatingPanel  | 浮动面板   | <https://mobile.ant.design/zh/components/floating-panel/>  | 可拖动的底部浮动内容面板。         | 地图、列表详情、半屏信息展示等需要浮动容器时使用。           | 已完成   | 已生成移动端容器契约和 Setter，覆盖 anchors、placement、内容拖拽、样式变量和 onHeightChange。                                  |
| Image          | 图片       | <https://mobile.ant.design/zh/components/image/>           | 展示图片并处理加载状态。           | 内容图、头像、封面、商品图等需要移动端图片展示时使用。       | 已完成   | 已生成移动端契约和 Setter，覆盖 src、尺寸、fit、placeholder、fallback、lazy、原生 img 属性和加载事件。                         |
| ImageViewer    | 图片查看器 | <https://mobile.ant.design/zh/components/image-viewer/>    | 全屏预览一张或多张图片。           | 点击缩略图后需要沉浸查看、缩放或切换图片时使用。             | 已完成   | 已生成 `ImageViewer` 和 `ImageViewer.Multi` 移动端契约及 Setter，覆盖 image/images、visible、maxZoom、遮罩、渲染函数和事件。   |
| InfiniteScroll | 无限滚动   | <https://mobile.ant.design/zh/components/infinite-scroll/> | 列表滚到底部时继续加载。           | 信息流、订单、消息等分页加载列表时使用。                     | 已完成   | 已生成移动端契约和 Setter，覆盖 hasMore、threshold、loadMore 和自定义提示内容。                                                |
| List           | 列表       | <https://mobile.ant.design/zh/components/list/>            | 按行展示结构化信息和操作入口。     | 设置项、菜单、数据摘要、表单式展示等移动端常用列表场景。     | 已完成   | 已生成 `List` 和 `List.Item` 移动端契约及 Setter，覆盖 header、mode、title、description、prefix、extra、状态、样式变量和事件。 |
| PageIndicator  | 分页符     | <https://mobile.ant.design/zh/components/page-indicator/>  | 展示轮播或分页当前位置。           | Swiper、引导页、多页内容需要当前位置提示时使用。             | 已完成   | 已生成移动端契约和 Setter，覆盖 total、current、direction、color 和圆点样式变量。                                              |
| Segmented      | 分段控制器 | <https://mobile.ant.design/zh/components/segmented/>       | 在少量互斥选项间切换。             | 状态筛选、模式切换、视图切换等选项较少且需要横向呈现时使用。 | 已完成   | 已生成移动端契约和 Setter，覆盖 options、value、defaultValue、block、disabled、样式变量和 onChange。                           |
| Steps          | 步骤条     | <https://mobile.ant.design/zh/components/steps/>           | 展示流程步骤和当前进度。           | 审批、物流、办理进度、引导流程等步骤型信息。                 | 已完成   | 已生成 `Steps` 和 `Steps.Step` 移动端契约及 Setter，覆盖 current、direction、title、description、icon、status 和样式变量。     |
| Swiper         | 走马灯     | <https://mobile.ant.design/zh/components/swiper/>          | 轮播展示多页内容。                 | Banner、引导页、图片轮播、卡片轮播等横向滑动场景。           | 已完成   | 已生成 `Swiper` 和 `Swiper.Item` 移动端契约及 Setter，覆盖 autoplay、loop、direction、slideSize、indicator、样式变量和事件。   |
| Tag            | 标签       | <https://mobile.ant.design/zh/components/tag/>             | 展示短标签、状态或分类。           | 标记状态、属性、筛选条件、关键词时使用。                     | 已完成   | 已生成移动端契约和 Setter，覆盖 color、fill、round、样式变量和 onClick。                                                       |
| WaterMark      | 水印       | <https://mobile.ant.design/zh/components/water-mark/>      | 给页面或区域添加水印。             | 内部系统、敏感信息页、防截图追溯等需要背景水印时使用。       | 已完成   | 已生成移动端契约和 Setter，覆盖文字/图片水印、字体、间距、旋转、尺寸、fullPage 和 zIndex。                                     |
| Footer         | 页脚       | <https://mobile.ant.design/zh/components/footer/>          | 展示页面底部说明、链接或版权信息。 | 页面底部需要品牌、版权、帮助链接等轻量信息时使用。           | 已完成   | 已生成移动端契约和 Setter，覆盖 label、content、links、chips、背景变量和点击事件。                                             |

## 信息录入

| 组件名        | 中文名       | 官网地址                                                 | 说明                              | 何时使用                                                 | 实现状态 | 备注                                                                                                                         |
| ------------- | ------------ | -------------------------------------------------------- | --------------------------------- | -------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cascader      | 级联选择     | <https://mobile.ant.design/zh/components/cascader/>      | 以弹层形式完成层级数据选择。      | 地区、组织、分类等层级选项需要逐级选择时使用。           | 已完成   | 已生成移动端契约和 Setter，覆盖 options、value、visible、标题/按钮、loading、optionRender、activeIcon 和确认/选择事件。      |
| CascaderView  | 级联选择视图 | <https://mobile.ant.design/zh/components/cascader-view/> | 直接嵌入页面的级联选择视图。      | 不需要弹层，页面内固定展示层级选择器时使用。             | 已完成   | 已生成移动端契约和 Setter，覆盖 options、value、placeholder、fieldNames、loading、activeIcon、optionRender、高度变量和事件。 |
| CheckList     | 可勾选列表   | <https://mobile.ant.design/zh/components/check-list/>    | 列表形态的单选或多选选择。        | 移动端选项较多，需要按列表展示并勾选时使用。             | 已完成   | 已生成 `CheckList` 和 `CheckList.Item` 移动端契约及 Setter，覆盖 value、multiple、activeIcon、extra、只读/禁用和事件。       |
| Checkbox      | 复选框       | <https://mobile.ant.design/zh/components/checkbox/>      | 表示多选或开关式确认。            | 用户需要从若干项中选择多个，或确认协议等布尔状态时使用。 | 已完成   | 已生成 `Checkbox` 和 `Checkbox.Group` 移动端契约及 Setter，覆盖选中、半选、块级、图标、样式变量和事件。                      |
| Form          | 表单         | <https://mobile.ant.design/zh/components/form/>          | 组织输入项、校验和提交。          | 需要收集、校验并提交用户输入时使用。                     | 已完成   | 已生成 `Form`、`Form.Item` 和 `Form.Header` 移动端契约及 Setter，覆盖布局、模式、初始值、校验、字段绑定、分组和事件。        |
| Input         | 输入框       | <https://mobile.ant.design/zh/components/input/>         | 单行文本输入。                    | 输入姓名、编号、关键词、手机号等短文本时使用。           | 已完成   | 已生成移动端契约和 Setter，覆盖 value、defaultValue、placeholder、清除、禁用/只读、范围、清除图标、样式变量和事件。          |
| Picker        | 选择器       | <https://mobile.ant.design/zh/components/picker/>        | 滚轮式选择一个或多个选项。        | 选项较多且适合移动端滚动选择时使用。                     | 已完成   | 已生成移动端契约和 Setter，覆盖 columns、value、visible、标题/按钮、蒙层关闭、loading、renderLabel、弹层样式和事件。         |
| CascadePicker | 级联选择弹层 | <https://mobile.ant.design/zh/components/picker/>        | Picker 系列中的级联选择弹层。     | 层级选项需要在滚轮弹层中逐列选择时使用。                 | 已完成   | 已生成移动端契约和 Setter，复用 Picker 弹层能力并增加树形 options。                                                          |
| DatePicker    | 日期选择弹层 | <https://mobile.ant.design/zh/components/picker/>        | Picker 系列中的日期时间选择弹层。 | 日期、时间、月份、季度等时间值需要移动端滚轮选择时使用。 | 已完成   | 已生成移动端契约和 Setter，覆盖 value、min/max、precision、visible、tillNow、filter、renderLabel、样式变量和事件。           |
| PickerView    | 选择器视图   | <https://mobile.ant.design/zh/components/picker-view/>   | 直接嵌入页面的滚轮选择视图。      | 需要在页面内长期展示选择器，不使用弹层时使用。           | 已完成   | 已生成移动端契约和 Setter，覆盖 columns、value、mouseWheel、loading、renderLabel、高度/选项样式变量和 onChange。             |
| Radio         | 单选框       | <https://mobile.ant.design/zh/components/radio/>         | 表示一组选项中只能选择一个。      | 用户必须从互斥选项中选择单项时使用。                     | 已完成   | 已生成 `Radio` 和 `Radio.Group` 移动端契约及 Setter，覆盖选中、块级、图标、整组禁用、样式变量和事件。                        |
| Rate          | 评分         | <https://mobile.ant.design/zh/components/rate/>          | 用星级等形式表达评分。            | 评价、满意度、等级选择等评分场景。                       | 已完成   | 已生成移动端契约和 Setter，覆盖 count、allowClear、allowHalf、readOnly、character、样式变量和 onChange。                     |
| SearchBar     | 搜索框       | <https://mobile.ant.design/zh/components/search-bar/>    | 搜索场景专用输入框。              | 需要快速缩小信息范围、触发搜索或筛选时使用。             | 已完成   | 已生成移动端契约和 Setter，覆盖取消按钮、清除、搜索图标、showCancelButton、样式变量和搜索/聚焦事件。                         |
| Selector      | 选择组       | <https://mobile.ant.design/zh/components/selector/>      | 标签块形态的单选或多选。          | 筛选条件、规格选择、兴趣标签等需要块状选项时使用。       | 已完成   | 已生成移动端契约和 Setter，覆盖 options、value、multiple、columns、fieldNames、showCheckMark、样式变量和事件。               |
| Slider        | 滑动输入条   | <https://mobile.ant.design/zh/components/slider/>        | 通过滑动选择数值或范围。          | 音量、价格、比例、阈值等连续值输入时使用。               | 已完成   | 已生成移动端契约和 Setter，覆盖单值/范围、min、max、step、marks、ticks、popover、icon、样式变量和事件。                      |
| Stepper       | 步进器       | <https://mobile.ant.design/zh/components/stepper/>       | 通过加减按钮输入数字。            | 商品数量、人数、次数等离散数值调整时使用。               | 已完成   | 已生成移动端契约和 Setter，覆盖 value、min/max、step、digits、allowEmpty、stringMode、formatter/parser、样式变量和事件。     |
| Switch        | 开关         | <https://mobile.ant.design/zh/components/switch/>        | 表示开启或关闭状态。              | 即时切换布尔设置，且无需额外确认时使用。                 | 已完成   | 已生成移动端契约和 Setter，覆盖 checked、defaultChecked、checkedText、uncheckedText、禁用、加载、样式变量和 onChange。       |
| TextArea      | 文本域       | <https://mobile.ant.design/zh/components/text-area/>     | 多行文本输入。                    | 备注、描述、反馈、地址等较长文本输入时使用。             | 已完成   | 已生成移动端契约和 Setter，覆盖 value、defaultValue、placeholder、rows、maxLength、autoSize、showCount、样式变量和事件。     |

## 反馈

| 组件名         | 中文名     | 官网地址                                                   | 说明                           | 何时使用                                                                 | 实现状态 | 备注                                                                                                       |
| -------------- | ---------- | ---------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------ | -------- | ---------------------------------------------------------------------------------------------------------- |
| ActionSheet    | 动作面板   | <https://mobile.ant.design/zh/components/action-sheet/>    | 从底部弹出一组选项操作。       | 移动端需要让用户从多个动作中选择，尤其是分享、更多操作、危险操作时使用。 | 已完成   | 已生成移动端契约和 Setter，覆盖 actions、visible、cancelText、extra、安全区、关闭策略和事件。              |
| Dialog         | 对话框     | <https://mobile.ant.design/zh/components/dialog/>          | 用于强提示、确认或少量输入。   | 需要阻断流程并要求用户确认、取消或阅读重要信息时使用。                   | 已完成   | 已生成移动端契约和 Setter，覆盖 actions、title、content、header/image、遮罩关闭、滚动锁定和事件。          |
| Empty          | 空状态     | <https://mobile.ant.design/zh/components/empty/>           | 展示无数据或无结果状态。       | 列表、搜索、页面模块没有内容时使用。                                     | 已完成   | 已生成移动端契约和 Setter，覆盖 description、image 和 imageStyle。                                         |
| ErrorBlock     | 异常       | <https://mobile.ant.design/zh/components/error-block/>     | 展示网络、页面或业务异常状态。 | 页面加载失败、服务异常、无权限等需要给出异常说明时使用。                 | 已完成   | 已生成移动端契约和 Setter，覆盖 status、title、description、fullPage、image 和图片尺寸变量。               |
| Mask           | 背景蒙层   | <https://mobile.ant.design/zh/components/mask/>            | 覆盖页面背景并突出前景内容。   | 自定义弹层、抽屉、引导等需要遮罩背景时使用。                             | 已完成   | 已生成移动端容器契约和 Setter，覆盖 visible、color、opacity、滚动锁定、挂载点、层级和遮罩事件。            |
| Modal          | 弹窗       | <https://mobile.ant.design/zh/components/modal/>           | 移动端弹窗容器。               | 展示需要用户关注的内容、表单或操作区域时使用。                           | 已完成   | 已生成移动端契约和 Setter，覆盖 actions、title、content、header/image、关闭按钮、遮罩关闭和事件。          |
| Popover        | 气泡弹出框 | <https://mobile.ant.design/zh/components/popover/>         | 依附触发元素展示浮层内容。     | 更多操作、局部说明、轻量菜单等不适合全屏弹出时使用。                     | 已完成   | 已生成移动端容器契约和 Setter，覆盖 content、visible、placement、mode、trigger、destroyOnHide 和显示事件。 |
| Popup          | 弹出层     | <https://mobile.ant.design/zh/components/popup/>           | 从屏幕边缘弹出的通用容器。     | 底部面板、筛选面板、编辑面板、详情抽屉等场景。                           | 已完成   | 已生成移动端容器契约和 Setter，覆盖 position、mask、关闭按钮、滑动关闭、内容/遮罩样式、层级和事件。        |
| ProgressBar    | 进度条     | <https://mobile.ant.design/zh/components/progress-bar/>    | 线性展示任务进度。             | 上传、加载、流程完成度等需要百分比进度时使用。                           | 已完成   | 已生成移动端契约和 Setter，覆盖 percent、rounded、text 和进度条样式变量。                                  |
| ProgressCircle | 进度圈     | <https://mobile.ant.design/zh/components/progress-circle/> | 环形展示任务进度。             | 空间较小或需要强调完成度的进度展示时使用。                               | 已完成   | 已生成移动端容器契约和 Setter，覆盖 percent、中心内容和环形进度样式变量。                                  |
| PullToRefresh  | 下拉刷新   | <https://mobile.ant.design/zh/components/pull-to-refresh/> | 下拉手势触发内容刷新。         | 移动端列表和页面需要符合用户习惯的刷新交互时使用。                       | 已完成   | 已生成移动端容器契约和 Setter，覆盖 threshold、headHeight、提示文案、renderText、onRefresh 和禁用状态。    |
| Result         | 结果       | <https://mobile.ant.design/zh/components/result/>          | 展示操作完成后的结果反馈。     | 支付成功、提交失败、审核结果等页面级结果态。                             | 已完成   | 已生成移动端契约和 Setter，覆盖 status、title、description 和 icon。                                       |
| Skeleton       | 骨架屏     | <https://mobile.ant.design/zh/components/skeleton/>        | 加载过程中展示内容占位。       | 页面或列表正在加载，想减少空白等待感时使用。                             | 已完成   | 已生成移动端契约和 Setter，覆盖 animated 和宽高/圆角样式变量。                                             |
| SwipeAction    | 滑动操作   | <https://mobile.ant.design/zh/components/swipe-action/>    | 列表项左右滑动露出操作。       | 消息、订单、记录等列表项需要删除、置顶、更多操作时使用。                 | 已完成   | 已生成移动端容器契约和 Setter，覆盖左右 actions、自动归位、阻止冒泡、背景变量和滑动事件。                  |
| Toast          | 轻提示     | <https://mobile.ant.design/zh/components/toast/>           | 轻量全局反馈提示。             | 操作成功、失败、加载中等不需要阻断用户的短反馈。                         | 已完成   | 已生成移动端契约和 Setter，覆盖 content、icon、duration、position、maskClickable、挂载点和 afterClose。    |

## 引导提示

| 组件名    | 中文名 | 官网地址                                              | 说明                             | 何时使用                                           | 实现状态 | 备注                                                                                                 |
| --------- | ------ | ----------------------------------------------------- | -------------------------------- | -------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| Badge     | 徽标   | <https://mobile.ant.design/zh/components/badge/>      | 在元素旁展示数量、状态或小标记。 | 消息未读数、状态点、标签提醒等需要突出提示时使用。 | 已完成   | 已生成移动端容器契约和 Setter，覆盖 content、color、bordered、wrapper 样式和位置变量。               |
| NoticeBar | 通告栏 | <https://mobile.ant.design/zh/components/notice-bar/> | 展示横向通告或提醒信息。         | 系统公告、风险提示、活动通知等需要醒目展示时使用。 | 已完成   | 已生成移动端契约和 Setter，覆盖 content、color、closeable、icon、extra、滚动速度、形状、边框和事件。 |

## 其他

| 组件名         | 中文名 | 官网地址                                                   | 说明                   | 何时使用                                         | 实现状态 | 备注                                                                                          |
| -------------- | ------ | ---------------------------------------------------------- | ---------------------- | ------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------- |
| ConfigProvider | 配置   | <https://mobile.ant.design/zh/components/config-provider/> | 为组件树提供全局配置。 | 需要设置国际化、主题、挂载容器或全局行为时使用。 | 已完成   | 已生成移动端容器契约和 Setter，覆盖 locale、常用组件默认图标/配置、getContainer 和 children。 |

## 试验性

| 组件名             | 中文名         | 官网地址                                                        | 说明                           | 何时使用                                                 | 实现状态 | 备注                                                                                                                   |
| ------------------ | -------------- | --------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| Calendar           | 日历           | <https://mobile.ant.design/zh/components/calendar/>             | 展示并选择日历日期。           | 日期浏览、日期范围、日程选择等需要完整日历视图时使用。   | 已完成   | 已生成移动端契约和 Setter，覆盖选择模式、日期范围、周起始日、自定义渲染、翻页按钮和事件。                              |
| CalendarPicker     | 日历选择器     | <https://mobile.ant.design/zh/components/calendar-picker/>      | 以弹层方式选择日期或日期范围。 | 表单中需要通过日历弹层选择日期时使用。                   | 已完成   | 已生成移动端契约和 Setter，复用日历选择能力并覆盖 visible、confirmText、弹层样式、遮罩关闭和确认事件。                 |
| CalendarPickerView | 日历选择器视图 | <https://mobile.ant.design/zh/components/calendar-picker-view/> | 页面内嵌式日历选择视图。       | 需要把日期选择区域直接嵌入页面时使用。                   | 已完成   | 已生成移动端契约和 Setter，覆盖 title、选择模式、日期范围、周起始日、自定义渲染和 onChange。                           |
| Dropdown           | 下拉菜单       | <https://mobile.ant.design/zh/components/dropdown/>             | 从顶部或触发区域展开下拉内容。 | 筛选、排序、分类条件等需要收纳在下拉区域时使用。         | 已完成   | 已生成 `Dropdown` 和 `Dropdown.Item` 移动端契约及 Setter，覆盖 activeKey、关闭策略、标题、高亮、箭头和事件。           |
| FloatingBubble     | 浮动气泡       | <https://mobile.ant.design/zh/components/floating-bubble/>      | 可悬浮在页面上的操作入口。     | 客服、快捷操作、返回顶部、辅助入口等需要持续可见时使用。 | 已完成   | 已生成移动端容器契约和 Setter，覆盖 axis、magnetic、offset、大小/位置/层级样式变量和偏移事件。                         |
| ImageUploader      | 图片上传       | <https://mobile.ant.design/zh/components/image-uploader/>       | 移动端图片选择和上传。         | 表单上传头像、证件、凭证、相册图片时使用。               | 已完成   | 已生成移动端契约和 Setter，覆盖 value、upload、accept、multiple、maxCount、预览/删除、图片填充、上传队列和样式变量。   |
| NumberKeyboard     | 数字键盘       | <https://mobile.ant.design/zh/components/number-keyboard/>      | 自定义数字输入键盘。           | 金额、密码、验证码等需要定制数字键盘时使用。             | 已完成   | 已生成移动端契约和 Setter，覆盖 visible、title、confirmText、customKey、乱序、安全区、关闭按钮和键盘事件。             |
| PasscodeInput      | 密码输入框     | <https://mobile.ant.design/zh/components/passcode-input/>       | 分格输入密码或验证码。         | 支付密码、短信验证码、短码输入等场景。                   | 已完成   | 已生成移动端契约和 Setter，覆盖 value、length、plain、caret、error、seperated、direction、inputMode、keyboard 和事件。 |
| ResultPage         | 结果页面       | <https://mobile.ant.design/zh/components/result-page/>          | 更完整的页面级结果展示。       | 成功页、失败页、处理中页等需要独立结果页面时使用。       | 已完成   | 已生成 `ResultPage` 和 `ResultPage.Card` 移动端契约及 Setter，覆盖 status、title、description、details、按钮和事件。   |
| TreeSelect         | 级联选择器     | <https://mobile.ant.design/zh/components/tree-select/>          | 树形结构选择。                 | 分类、组织、地区等树结构需要选择时使用。                 | 已完成   | 已生成移动端契约和 Setter，覆盖 options、value、defaultValue、fieldNames 和 onChange。                                 |
| VirtualInput       | 虚拟输入框     | <https://mobile.ant.design/zh/components/virtual-input/>        | 配合虚拟键盘显示输入内容。     | 数字键盘、密码、金额等需要自定义键盘体验时使用。         | 已完成   | 已生成移动端契约和 Setter，覆盖 value、placeholder、clearable、cursor、输入样式变量和聚焦/清除事件。                   |

## 源码补充 / 待确认

以下组件或目录存在于源码组件目录中，但不在第一版官网主清单中作为独立物料处理。后续实现前需要确认它们是公开组件、内部基础能力，还是应该由其他组件封装。

| 源码目录            | 建议处理 | 备注                                                                                  |
| ------------------- | -------- | ------------------------------------------------------------------------------------- |
| loading             | 待确认   | 可能是加载能力或底层展示组件，先不进入主物料清单。                                    |
| dot-loading         | 待确认   | 常作为 Button、Toast 等组件的加载图标能力。                                           |
| spin-loading        | 待确认   | 常作为局部加载能力，需确认是否作为独立展示组件。                                      |
| scroll-mask         | 待确认   | 更像滚动视觉辅助能力，先不作为独立物料。                                              |
| center-popup        | 待确认   | 更像 Popup / Modal 的内部弹层能力，先不作为独立物料。                                 |
| date-picker         | 待确认   | 官网主清单中归入 Picker 页面，本清单以 DatePicker 独立记录但复用 `/picker/` 地址。    |
| date-picker-view    | 待确认   | 若官网后续提供独立入口，再从 PickerView 或试验性中拆出。                              |
| cascade-picker      | 待确认   | 官网主清单中归入 Picker 页面，本清单以 CascadePicker 独立记录但复用 `/picker/` 地址。 |
| cascade-picker-view | 待确认   | 若后续作为公开组件使用，再补充独立契约。                                              |

## 后续落地建议

~~第一批建议从移动端页面高频组件开始~~ → **已全部完成**（2026-09-16 复核，契约见 `packages/schema/contracts/mobile/`）。注意：当前运行时渲染链路尚未接入移动端 resolver（engine 仅有 `antdResolver`），mobile 契约目前服务于配置面。
