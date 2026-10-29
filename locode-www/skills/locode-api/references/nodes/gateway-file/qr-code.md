# 二维码

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.QrCode`
- kind: `qr-code`
- nodeType: `qr-code`
- category: `gateway-file`
- description: 生成二维码

## Config Props

- `data`: object; default={"__type__":"variable","value":""}; setter=typedValue, valueKinds=variable|template|variable-template - 数据集
- `fileType`: enum; enum=single | allInOne | pdf; setter=enum - single | allInOne | pdf
- `qrsEachRow`: number; default=4; dependsOn={"field":"fileType","value":"allInOne"} - 每行显示的二维码数量，fileType = allInOne
- `fileName`: string; setter=typedValue, valueKinds=template|constant - 二维码文件名模版
- `content`: string; expression; default=; setter=expression - 二维码的内容模版
- `height`: number; default=200 - 二维码的边长（正方形）
- `padding`: number; default=10 - 二维码边框的空白边距，单位像素
- `topText`: string; expression; default=; setter=expression - 二维码上方的文字模版
- `topTextFontSize`: number; default=12 - 二维码上方文字的字体大小
- `topTextFontType`: string; default= - 二维码上方文字的字体类型
- `topTextColor`: string; default=#000000; setter=color - 二维码上方文字的颜色
- `downText`: string; expression; default=; setter=expression - 二维码下方的文字模版
- `downTextFontSize`: number; default=12 - 二维码下方文字的字体大小
- `downTextFontType`: enum; enum=SimSun | SimHei | KaiTi | FangSong | Microsoft YaHei | Arial | Helvetica | Times New Roman | Courier New | Georgia | Verdana | Comic Sans MS | Trebuchet MS | Impact | Palatino | Garamond | Bookman; setter=enum - 二维码下方文字的字体类型
- `downTextColor`: string; default=#000000; setter=color - 二维码下方文字颜色
- `offColor`: string; default=#FFFFFF; setter=color - 二维码的背景色
- `onColor`: string; default=#000000; setter=color - 二维码的色块颜色
- `frameColor`: string; default=#000000; setter=color - 二维码边框颜色
- `logoImage`: object; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - 二维码中间的logo图片
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `data`: 数据; string

### Outputs

- `image`: 图片; any
