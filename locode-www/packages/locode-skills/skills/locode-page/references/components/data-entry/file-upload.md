# FileUpload

Source: `packages/schema/contracts/page`

- category: `data-entry`
- runtimeType: `locode.FileUpload`
- usageScenario: 需要对接后台文件接口、保存 fileId 并回显文件信息的表单上传字段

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
- `topUnit`: string; expression - 租户/顶级机构编码；作为上传接口的租户上下文传给后台
- `uploadMode`: enum; expression; default=whole; enum=whole | resumable - 上传模式：whole 普通上传，resumable 断点续传并支持秒传
- `chunkSize`: number; expression; default=10485760 - 断点续传分片大小，单位字节
- `deleteOnRemove`: boolean; expression; default=false - 移除列表项时是否调用后台删除文件接口；默认只解除表单关联
- `listType`: enum; expression; default=text; enum=text | picture | picture-card - AntD Upload 列表样式
- `buttonText`: any; expression; default=上传 - 上传按钮文字
- `showUploadList`: any; expression; default=true - 是否展示上传列表或列表配置
- `apiPrefix`: string; expression - 文件 API 前缀；留空时使用当前 Locode API 前缀
- `className`: string; expression - 自定义类名
- `style`: object; expression - 自定义样式

## Events

- `onChange`: 文件 ID 值变化时触发 Params: value:string | string[].
- `onPreview`: 点击文件链接或预览图标时触发 Params: file:UploadFile.
- `onRemove`: 点击移除文件时触发 Params: file:UploadFile.

## Children

- type: `node` - 自定义上传按钮

## Default Choice

Use `FileUpload` by default for desktop business file, attachment, avatar, image, certificate, or
evidence upload fields. It automatically uses Locode backend file APIs and does not require a
Gateway API, AntD `action`, upload headers, or custom request configuration.

Use native `Upload` / `Upload.Dragger` only when the user explicitly needs a custom backend,
third-party upload endpoint, directory upload, or raw AntD upload behavior.

## Value Contract

- Single file Form value: `fileId` string.
- Multiple file Form value: `fileId[]`.
- Existing `fileId` / `fileId[]` values are echoed by calling `/file/info/file/{fileId}` and using
  `/file/download/preview/{fileId}` for thumbnails/previews.
- In `Form.Item`, set `props.name`; do not set `valuePropName`, `getValueFromEvent`, or child
  `props.value` for ordinary form collection.

## Props

- `value`: any; expression - 当前文件 ID，单文件为 string，多文件为 string[]
- `defaultValue`: any; expression - 默认文件 ID
- `multiple`: boolean; expression; default=false - 是否支持多选文件
- `maxCount`: number; expression; default=1 - 最大文件数量
- `accept`: string; expression - 接受上传的文件类型
- `disabled`: boolean; expression; default=false - 是否禁用
- `libraryId`: string; expression - 文件库 ID；留空时使用当前应用 applicationId
- `folderPath`: string; expression; default=static - 文件夹路径
- `applicationId`: string; expression - 应用 ID；留空时使用运行时当前应用
- `topUnit`: string; expression - 租户/顶级机构编码；会作为 fileCatalog 传给后台
- `uploadMode`: enum; expression; default=whole; enum=whole | resumable - 上传模式；resumable 支持断点续传和秒传
- `chunkSize`: number; expression; default=10485760 - 断点续传分片大小，单位字节
- `deleteOnRemove`: boolean; expression; default=false - 移除列表项时是否调用后台删除文件接口；默认只解除表单关联
- `listType`: enum; expression; default=text; enum=text | picture | picture-card - AntD Upload 列表样式
- `buttonText`: any; expression; default=上传 - 上传按钮文字
- `showUploadList`: any; expression; default=true - 是否展示上传列表或列表配置
- `apiPrefix`: string; expression - 文件 API 前缀；留空时使用当前 Locode API 前缀
- `className`: string; expression - 自定义类名
- `style`: object; expression - 自定义样式

## Events

- `onChange`: 文件 ID 值变化时触发 Params: value:string | string[].
- `onPreview`: 点击文件链接或预览图标时触发 Params: file:UploadFile.
- `onRemove`: 点击移除文件时触发 Params: file:UploadFile.

## Children

- type: `node` - 自定义上传按钮

## Examples

Single attachment:

```json
{
  "component": "Form.Item",
  "props": { "name": "attachmentFileId", "label": "附件" },
  "children": [
    {
      "component": "FileUpload",
      "props": { "maxCount": 1, "buttonText": "上传附件" }
    }
  ]
}
```

Picture card list:

```json
{
  "component": "Form.Item",
  "props": { "name": "imageFileIds", "label": "图片" },
  "children": [
    {
      "component": "FileUpload",
      "props": {
        "multiple": true,
        "maxCount": 6,
        "accept": "image/*",
        "listType": "picture-card",
        "uploadMode": "resumable"
      }
    }
  ]
}
```
