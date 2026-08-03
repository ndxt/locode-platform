# Picker Examples

- status: `已完成`
- componentRef: `../components/data-entry/picker.md`
- officialDoc: <https://mobile.ant.design/zh/components/picker/>
- officialSource: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/picker/index.zh.md>
- demosSourceDir: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/picker/demos>

## Progressive Rule

- Read this file only after the component contract is selected for the page.
- Use the demo titles to choose the smallest official example to inspect.
- Open the linked source only when the local contract summary is not enough.
- Do not copy React callback functions into Locode JSON; translate behavior into `events` ActionChains.
- Do not use Picker for small fixed enum form fields. Use `Selector` or `Radio.Group` for status,
  yes/no, and short option sets.
- Do not translate official Picker `children` render functions into scalar children. Plain text in
  `Picker.children` crashes because Ant Design Mobile calls children as a function.

## Official Demo Index

- `demos/demo1.tsx` - 基础用法 / 渲染所选值 / 使用 actions 来控制显示/隐藏 / 指令式调用 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/picker/demos/demo1.tsx>
- `demos/demo2.tsx` - 自定义样式 / 懒加载数据 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/picker/demos/demo2.tsx>
- `../cascade-picker/demos/demo1.tsx` - 级联选择 / 异步获取选项 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/picker/../cascade-picker/demos/demo1.tsx>
- `../date-picker/demos/demo1.tsx` - 基础用法 / 渲染所选值 / 控制选择精度 / 自定义每列的渲染内容 / 周选择器 / 季度选择器 / 至今 / 时间选择 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/picker/../date-picker/demos/demo1.tsx>
- `../date-picker/demos/demo2.tsx` - demo2 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/picker/../date-picker/demos/demo2.tsx>

## Official Section Index

- 何时使用
- Picker
- PickerActions
- CascadePicker
- DatePicker
- 指令式调用
- 常见问题
- 如何高亮当前选项
- 为什么组件的名字叫 "DatePicker" 而不是 "DatetimePicker"？
- 日期选择器为什么没有 "时-分" 或者 "月-日" 选择？
