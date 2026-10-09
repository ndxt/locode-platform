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
- In default `fileAccessMode: "native"`, existing `fileId` / `fileId[]` values are echoed by calling `/file/info/file/{fileId}` and using
  `/file/download/preview/{fileId}` for thumbnails/previews.
- In `Form.Item`, set `props.name`; do not set `valuePropName`, `getValueFromEvent`, or child
  `props.value` for ordinary form collection.

## Case- or Task-Controlled Attachments

For attachments whose read permissions depend on the current case or task, set
`fileAccessMode: "controlled"`. Supply `fileInfos: [{fileId,fileName}]` from an authorized business
response; entries only label IDs already in the form value and never grant access. Do not pass URLs,
download credentials, or raw upload file objects in this list.

- Controlled mode never calls the native file-info API or generates native preview/download links.
- `onPreview` and `onDownload` only dispatch the page event with `file.uid` (the ID) and `file.name`.
  Route them through a business API that verifies the current case/task and file association.
  Until an attachment is saved and associated, do not offer its controlled business download.
- Without a handler, clicking preview/download performs no automatic request or navigation.
- Successful upload names are cached for value echo within the mounted component and library context.
  For later reopening, return names from the authorized business API; otherwise the ID is displayed.
- Upload transport and server-side permission checks remain unchanged. Values remain `fileId` or
  `fileId[]`. Removing an item only changes the form association, including when `deleteOnRemove`
  was supplied. It never deletes storage objects in controlled mode.
- This UI contract does not replace backend authorization or justify broad library read grants.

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
