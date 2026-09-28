# ImageUploader

- status: `已完成`
- source: `packages/schema/contracts/mobile`
- officialDoc: <https://mobile.ant.design/zh/components/image-uploader/>
- category: `experimental`
- runtimeType: `antdMobile.ImageUploader`
- usageScenario: 需要上传头像、凭证、评价图片等移动端图片资源时使用。
- description: 图片上传选择器。

## Progressive Usage

- Read this file only when the generated mobile page actually uses this component.
- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.
- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.

## Props

- `value`: array; expression - 已上传文件列表
- `defaultValue`: array; expression - 默认已上传文件列表
- `upload`: function; required; expression - 上传方法，返回上传结果
- `accept`: string; expression; default=image/* - 文件类型
- `multiple`: boolean; expression; default=false - 是否支持选择多张图片
- `maxCount`: number; expression; default=0 - 最多上传数量，0 表示不限制
- `columns`: number; expression - 列数
- `imageFit`: enum; expression; default=cover; enum=contain | cover | fill | none | scale-down - 图片填充模式
- `preview`: boolean; expression; default=true - 是否支持预览
- `deletable`: boolean; expression; default=true - 是否展示删除按钮
- `showUpload`: boolean; expression; default=true - 是否展示上传按钮
- `showFailed`: boolean; expression; default=true - 是否展示上传失败图片
- `disableUpload`: boolean; expression; default=false - 是否禁用上传按钮
- `beforeUpload`: function; expression - 文件读取前回调
- `onDelete`: function; expression - 删除前回调，可阻止删除
- `renderItem`: function; expression - 自定义上传列表项
- `style`: object; expression - 根节点样式对象，支持 ImageUploader CSS 变量

## Events

- `onChange`: 已上传文件列表变化时触发 Params: items:ImageUploadItem[].
- `onCountExceed`: 用户选择图片数量超出限制时触发 Params: exceed:number.
- `onPreview`: 点击预览图片时触发 Params: index:number, item:ImageUploadItem. ActionChain event array: event[0]=index, event[1]=item.
- `onUploadQueueChange`: 图片上传队列变化时触发 Params: tasks:UploadTask[].

## Children

- type: `mixed` - 自定义上传按钮

## Example Index

- Local progressive example index: `../../examples/experimental/image-uploader.md`.
- Official demos/API: <https://mobile.ant.design/zh/components/image-uploader/>.
- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.
- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.
