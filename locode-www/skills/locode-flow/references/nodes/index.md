# Flow Action Node Index

Read this index first. After deciding which Action nodes a workflow needs, read only the listed node contract files for those action types.

Generated from `packages/schema/contracts/action-contracts.ts`. Total action contracts: 30.

## state - State & Invocation

- `callMethod` -> `state/callmethod.md` - 调用页面中定义的其他方法
- `callModuleMethod` -> `state/callmodulemethod.md` - 调用嵌套 Model 子页面中定义的方法; async
- `callProp` -> `state/callprop.md` - 触发组件暴露的属性回调
- `setState` -> `state/setstate.md` - 修改页面状态变量的值

## data - Data Loading

- `callGateway` -> `data/callgateway.md` - 调用后端 Gateway 接口; async; subChains: onSuccess, onError, onFinally
- `downloadGateway` -> `data/downloadgateway.md` - 调用后端 Gateway 文件接口并下载返回的文件流; async; subChains: onSuccess, onError, onFinally
- `fetch` -> `data/fetch.md` - 发送 HTTP 请求获取或提交数据; async; subChains: onSuccess, onError, onFinally

## nav - Navigation

- `navigate` -> `nav/navigate.md` - 页面路由跳转
- `openUrl` -> `nav/openurl.md` - 在新窗口或当前窗口打开外部 URL
- `setQuery` -> `nav/setquery.md` - 修改 URL 查询参数

## feedback - Feedback

- `confirm` -> `feedback/confirm.md` - 危险操作确认弹窗; subChains: onOk, onCancel
- `message` -> `feedback/message.md` - 全局消息提示 (Message)
- `notification` -> `feedback/notification.md` - 右侧通知提醒 (Notification)

## overlay - Overlays

- `drawer` -> `overlay/drawer.md` - 打开或关闭抽屉 (Drawer)
- `modal` -> `overlay/modal.md` - 打开或关闭弹窗 (Modal)

## form - Form Controls

- `resetForm` -> `form/resetform.md` - 重置表单内容
- `setFormField` -> `form/setformfield.md` - 设置表单指定字段的值
- `validate` -> `form/validate.md` - 触发表单字段校验; async; subChains: onSuccess, onError

## flow - Flow Control

- `batch` -> `flow/batch.md` - 顺序执行多个子动作; subChains: actions
- `condition` -> `flow/condition.md` - 条件分支控制 If/Else; subChains: then, else
- `debounce` -> `flow/debounce.md` - 防抖：延迟并合并高频触发; subChains: body
- `delay` -> `flow/delay.md` - 等待指定毫秒后继续执行
- `loop` -> `flow/loop.md` - 循环执行子动作列表; subChains: body
- `throttle` -> `flow/throttle.md` - 节流：降低高频触发的频率; subChains: body
- `throw` -> `flow/throw.md` - 抛出错误并中断当前动作链
- `tryCatch` -> `flow/trycatch.md` - 包裹动作链，捕获异常走备用分支; subChains: body, catch, finally

## advanced - Advanced

- `copy` -> `advanced/copy.md` - 复制文本到剪贴板
- `download` -> `advanced/download.md` - 下载文件或导出数据
- `emit` -> `advanced/emit.md` - 向父组件抛出自定义事件
- `script` -> `advanced/script.md` - 编写自定义 JS 脚本

## state - State & Invocation

- `callMethod` -> `state/callmethod.md` - 调用页面中定义的其他方法
- `callModuleMethod` -> `state/callmodulemethod.md` - 调用嵌套 Model 子页面中定义的方法; async
- `callProp` -> `state/callprop.md` - 触发组件暴露的属性回调
- `setState` -> `state/setstate.md` - 修改页面状态变量的值

## data - Data Loading

- `callGateway` -> `data/callgateway.md` - 调用后端 Gateway 接口; async; subChains: onSuccess, onError, onFinally
- `fetch` -> `data/fetch.md` - 发送 HTTP 请求获取或提交数据; async; subChains: onSuccess, onError, onFinally

## nav - Navigation

- `navigate` -> `nav/navigate.md` - 页面路由跳转
- `openUrl` -> `nav/openurl.md` - 在新窗口或当前窗口打开外部 URL
- `setQuery` -> `nav/setquery.md` - 修改 URL 查询参数

## feedback - Feedback

- `confirm` -> `feedback/confirm.md` - 危险操作确认弹窗; subChains: onOk, onCancel
- `message` -> `feedback/message.md` - 全局消息提示 (Message)
- `notification` -> `feedback/notification.md` - 右侧通知提醒 (Notification)

## overlay - Overlays

- `drawer` -> `overlay/drawer.md` - 打开或关闭抽屉 (Drawer)
- `modal` -> `overlay/modal.md` - 打开或关闭弹窗 (Modal)

## form - Form Controls

- `resetForm` -> `form/resetform.md` - 重置表单内容
- `setFormField` -> `form/setformfield.md` - 设置表单指定字段的值
- `validate` -> `form/validate.md` - 触发表单字段校验; async; subChains: onSuccess, onError

## flow - Flow Control

- `batch` -> `flow/batch.md` - 顺序执行多个子动作; subChains: actions
- `condition` -> `flow/condition.md` - 条件分支控制 If/Else; subChains: then, else
- `debounce` -> `flow/debounce.md` - 防抖：延迟并合并高频触发; subChains: body
- `delay` -> `flow/delay.md` - 等待指定毫秒后继续执行
- `loop` -> `flow/loop.md` - 循环执行子动作列表; subChains: body
- `throttle` -> `flow/throttle.md` - 节流：降低高频触发的频率; subChains: body
- `throw` -> `flow/throw.md` - 抛出错误并中断当前动作链
- `tryCatch` -> `flow/trycatch.md` - 包裹动作链，捕获异常走备用分支; subChains: body, catch, finally

## advanced - Advanced

- `copy` -> `advanced/copy.md` - 复制文本到剪贴板
- `download` -> `advanced/download.md` - 下载文件或导出数据
- `emit` -> `advanced/emit.md` - 向父组件抛出自定义事件
- `script` -> `advanced/script.md` - 编写自定义 JS 脚本
