# FileUpload

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `locode.FileUpload`
- usageScenario: 需要对接后台文件接口、保存 fileId 并回显文件信息的表单上传字段

Before generating with this contract, read [Usage rules](skill://locode-page/references/usage/data-entry/file-upload.md).

## Props

- `value`: any; expression - 当前文件 ID，单文件为 string，多文件为 string[]
- `defaultValue`: any; expression - 默认文件 ID
- `multiple`: boolean; expression; default=false - 是否支持多选文件
- `maxCount`: number; expression; default=1 - 最大文件数量
- `accept`: string; expression - 接受上传的文件类型
- `disabled`: boolean; expression; default=false - 是否禁用
- `libraryId`: string; expression - 文件库 ID；留空时使用当前应用 applicationId
- `folderPath`: string; expression; default=static - 文件夹路径；后台 fetchFileInfoFromRequest 读取 folderPath
- `applicationId`: string; expression - 应用 ID；留空时使用运行时当前应用
- `topUnit`: string; expression - 无应用宿主时的上传租户。应用内上传使用应用所属租户，跨应用上传由目标文件库确定租户。
- `uploadMode`: enum; expression; default=whole; enum=whole | resumable - 上传模式：whole 普通上传，resumable 断点续传并支持秒传
- `chunkSize`: number; expression; default=10485760 - 断点续传分片大小，单位字节
- `deleteOnRemove`: boolean; expression; default=false - 移除列表项时是否调用后台删除文件接口；默认只解除表单关联，controlled 模式始终不删除存储文件
- `fileAccessMode`: enum; expression; default=native; enum=native | controlled - 文件访问模式；controlled 由页面提供文件名并处理预览、下载，不请求原生文件信息或生成原生链接
- `fileInfos`: array; expression - 受控回显文件清单 [{fileId,fileName}]，仅显示 value 包含的 ID，不接受文件地址或授予文件权限
- `listType`: enum; expression; default=text; enum=text | picture | picture-card - AntD Upload 列表样式
- `buttonText`: any; expression; default=上传 - 上传按钮文字
- `showUploadList`: any; expression; default=true - 是否展示上传列表或列表配置
- `apiPrefix`: string; expression - 文件 API 前缀；留空时使用当前 Locode API 前缀
- `className`: string; expression - 自定义类名
- `style`: object; expression - 自定义样式

## Events

- `onChange`: 文件 ID 值变化时触发 Params: value:string | string[].
- `onPreview`: 点击文件链接或预览图标时触发 Params: file:UploadFile.
- `onDownload`: 点击下载时触发；controlled 模式只触发此事件，由页面调用有权限校验的业务下载接口 Params: file:UploadFile.
- `onRemove`: 点击移除文件时触发 Params: file:UploadFile.

## Children

- type: `node` - 自定义上传按钮
