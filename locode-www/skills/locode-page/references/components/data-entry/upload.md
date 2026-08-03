# Upload

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `antd.Upload`

## Props

- `accept`: string; expression - 接受上传的文件类型
- `action`: string; expression - 上传的地址
- `beforeUpload`: function - 上传文件之前的钩子
- `data`: any; expression - 上传所需额外参数或返回上传额外参数的方法
- `defaultFileList`: array - 默认已经上传的文件列表
- `directory`: boolean; expression; default=false - 支持上传文件夹
- `disabled`: boolean; expression; default=false - 是否禁用
- `fileList`: array; expression - 已经上传的文件列表
- `headers`: object; expression - 设置上传的请求头部
- `listType`: enum; expression; default=text; enum=text | picture | picture-card - 上传列表的内建样式
- `maxCount`: number; expression - 限制上传数量
- `method`: enum; expression; default=POST; enum=POST | PUT | GET - 上传请求的 http method
- `multiple`: boolean; expression; default=false - 是否支持多选文件
- `name`: string; expression; default=file - 发到后台的文件参数名
- `openFileDialogOnClick`: boolean; expression; default=true - 点击打开文件对话框
- `progress`: object; expression - 进度条相关配置
- `showUploadList`: any; expression; default=true - 是否展示文件列表
- `withCredentials`: boolean; expression; default=false - 上传请求时是否携带 cookie

## Events

- `onChange`: 上传文件改变时的状态 Params: info:UploadChangeParam.
- `onPreview`: 点击文件链接或预览图标时的回调 Params: file:UploadFile.
- `onRemove`: 点击移除文件时的回调 Params: file:UploadFile.
- `onDrop`: 拖拽文件时的回调 Params: event:DragEvent.

## Children

- type: `node` - 上传按钮

## Usage Note

For ordinary Locode business file, attachment, avatar, image, certificate, or evidence fields, use
`FileUpload` instead. `FileUpload` stores `fileId`/`fileId[]` and auto-wires the Locode backend file
upload/info/preview APIs. Use native `Upload` only when explicitly configuring a custom upload
backend, third-party endpoint, directory upload, or raw AntD upload behavior.

## Props

- `accept`: string; expression - 接受上传的文件类型
- `action`: string; expression - 上传的地址
- `beforeUpload`: function - 上传文件之前的钩子
- `data`: any; expression - 上传所需额外参数或返回上传额外参数的方法
- `defaultFileList`: array - 默认已经上传的文件列表
- `directory`: boolean; expression; default=false - 支持上传文件夹
- `disabled`: boolean; expression; default=false - 是否禁用
- `fileList`: array; expression - 已经上传的文件列表
- `headers`: object; expression - 设置上传的请求头部
- `listType`: enum; expression; default=text; enum=text | picture | picture-card - 上传列表的内建样式
- `maxCount`: number; expression - 限制上传数量
- `method`: enum; expression; default=POST; enum=POST | PUT | GET - 上传请求的 http method
- `multiple`: boolean; expression; default=false - 是否支持多选文件
- `name`: string; expression; default=file - 发到后台的文件参数名
- `openFileDialogOnClick`: boolean; expression; default=true - 点击打开文件对话框
- `progress`: object; expression - 进度条相关配置
- `showUploadList`: any; expression; default=true - 是否展示文件列表
- `withCredentials`: boolean; expression; default=false - 上传请求时是否携带 cookie

## Events

- `onChange`: 上传文件改变时的状态 Params: info:UploadChangeParam.
- `onPreview`: 点击文件链接或预览图标时的回调 Params: file:UploadFile.
- `onRemove`: 点击移除文件时的回调 Params: file:UploadFile.
- `onDrop`: 拖拽文件时的回调 Params: event:DragEvent.

## Children

- type: `node` - 上传按钮
