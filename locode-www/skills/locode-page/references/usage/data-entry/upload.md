# Upload — Usage

## Usage Note

For ordinary Locode business file, attachment, avatar, image, certificate, or evidence fields, use
`FileUpload` instead. `FileUpload` stores `fileId`/`fileId[]` and auto-wires the Locode backend file
upload/info/preview APIs. Use native `Upload` only when explicitly configuring a custom upload
backend, third-party endpoint, directory upload, or raw AntD upload behavior.
