# Input Examples

- status: `已完成`
- componentRef: `../components/data-entry/input.md`
- officialDoc: <https://mobile.ant.design/zh/components/input/>
- officialSource: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/input/index.zh.md>
- demosSourceDir: <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/input/demos>

## Progressive Rule

- Read this file only after the component contract is selected for the page.
- Use the demo titles to choose the smallest official example to inspect.
- Open the linked source only when the local contract summary is not enough.
- Do not copy React callback functions into Locode JSON; translate behavior into `events` ActionChains.

## Official Demo Index

- `demos/demo1.tsx` - 基础用法 / 带清除按钮 / 输入内容右对齐 / 只读状态 / 禁用状态 / 查看密码 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/input/demos/demo1.tsx>
- `demos/demo2.tsx` - 配合列表使用-水平布局 / 配合列表使用-竖直布局 / 带辅助操作 / 带密码可见 / 用户名 / 密码 / 短信验证码 - <https://github.com/ant-design/ant-design-mobile/blob/master/src/components/input/demos/demo2.tsx>

## Official Section Index

- 何时使用
- Input
- FAQ
- 当 type 为 number 时，maxLength 限制为什么没有生效？
- 在 iOS 下，当我使用输入法输入文字时，点击清除按钮，为什么有时候会导致输入框失去焦点？
- 在 iOS 下，为什么设置了 `autoFocus` 还是不能自动获取焦点？
