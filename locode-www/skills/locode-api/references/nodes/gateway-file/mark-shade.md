# 标记 shading

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.MarkShade`
- kind: `mark-shade`
- nodeType: `mark-shade`
- category: `gateway-file`
- description: 标记数据区域

## Config Props

- `optType`: enum; enum=imageText | pdfText | pdfImage | textShade; setter=enum - imageText | pdfText | pdfImage | textShade
- `fileData`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable - 需要添加水印的文件(S)，目前仅支持图片和pdf
- `imageFile`: object; required; default={"__type__":"filePath","value":""}; setter=file, valueKinds=filePath|fileId|variable; dependsOn={"field":"optType","value":"pdfImage"} - 图片水印文件，仅optType=pdfImage时有效
- `x`: number; default=-1; dependsOn={"field":"optType","value":"pdfImage"} - float 水印图片的X坐标，比例值-1 ～ 1 之间，0.5为pdf页面中心
- `y`: number; default=0; dependsOn={"field":"optType","value":"pdfImage"} - y坐标
- `width`: number; default=0; dependsOn={"field":"optType","value":"pdfImage"} - float 水印图片的宽度，<0 为原始图片宽度 , 0~1之间为缩放比例， &bg;1 为实际值
- `height`: number; default=0; dependsOn={"field":"optType","value":"pdfImage"} - float 水印图片的高度，<0 为原始图片高度 , 0~1之间为缩放比例， &bg;1 为实际值
- `opacity`: number; default=0; dependsOn={"field":"optType","value":"pdfImage"} - string 水印透明度
- `page`: number; default=-1; dependsOn={"field":"optType","value":"pdfImage"} - int 水印图片的所在页码，-1为所有页面都添加水印，0~N为指定页码添加水印, //-- 以下是 optType = imageText 给图片文件(s)添加文字(S)水印
- `fontType`: enum; enum=SimSun | SimHei | KaiTi | FangSong | Microsoft YaHei | Arial | Helvetica | Times New Roman | Courier New | Georgia | Verdana | Comic Sans MS | Trebuchet MS | Impact | Palatino | Garamond | Bookman; setter=enum; dependsOn={"field":"optType","op":"in","values":["imageText","pdfText"]} - string 水印字体
- `fontSize`: number; default=0; dependsOn={"field":"optType","op":"in","values":["imageText","pdfText"]} - string 水印字体大小
- `color`: string; default=#000000; setter=color; dependsOn={"field":"optType","op":"in","values":["imageText","pdfText"]} - 水印颜色
- `textList`: array; default=[]; setter=objectList; dependsOn={"field":"optType","op":"in","value":"imageText"} - 文字与位置信息
- `text`: string; default=; dependsOn={"field":"optType","op":"in","values":["pdfText","textShade"]} - 水印文字内容
- `rotation`: number; default=45; dependsOn={"field":"optType","op":"in","values":["imageText","pdfText"]} - string 水印旋转角度
- `isRepeat`: boolean; default=false; dependsOn={"field":"optType","value":"pdfText"} - true | false 水印是否重复
- `name`: string; default= - 节点名称，用于生成后台节点 name。
- `description`: string; default=; setter=textarea - 节点说明，用于生成后台节点 description。
- `exceptionAsError`: boolean; default=true - 执行节点异常时，是否将异常视为错误并中断流程。
- `logLevel`: enum; default=info; enum=error | info | debug; setter=enum - 节点日志级别：error|info|debug，默认info。
- `retryCount`: number; default=0 - 失败重试次数，0表示不重试，默认0
- `retryInterval`: number; default=1000 - 首次重试间隔(毫秒)，默认1000
- `retryBackoff`: number; default=2 - 指数退避系数，重试间隔=retryInterval×系数^次数，默认2

## Ports

### Inputs

- `input`: 输入; array

### Outputs

- `output`: 输出; array
