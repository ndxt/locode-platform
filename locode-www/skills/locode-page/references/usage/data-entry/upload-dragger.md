# Upload.Dragger — Usage

## Usage Note

For ordinary Locode business file or attachment fields, use `FileUpload` with `listType` and
`multiple` props instead. `FileUpload` stores `fileId`/`fileId[]` and auto-wires the Locode backend
file upload/info/preview APIs. Use native `Upload.Dragger` only when explicitly requiring AntD's
drag area behavior with a custom upload backend or raw AntD upload configuration.
