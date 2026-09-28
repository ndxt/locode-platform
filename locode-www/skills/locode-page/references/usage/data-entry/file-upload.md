# FileUpload — Usage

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
