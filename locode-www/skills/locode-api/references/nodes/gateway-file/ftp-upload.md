# FTP 上传

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.FtpUpload`
- kind: `ftp-upload`
- nodeType: `ftp-upload`
- category: `gateway-file`
- description: 上传文件到 FTP

## Config Props

- `ftpServerId`: string; required; default=; setter=commandEnum, command=locode.database.listBoundResourceOptions - FTP 服务器资源ID
- `file`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - 文件数据源
- `filePath`: string; expression; default=/; setter=expression - FTP 服务器上的目标路径，默认为根目录 /
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `file`: 文件; any

### Outputs

- `result`: 结果; object
