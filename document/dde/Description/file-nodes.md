# 文件操作节点

所属领域：dde。更新日期：2026-10-14；当前Java/Gateway合同为真源。保留调用表和阅读示例，原运行实现叙述由源码替代；算子全集不由旧章节数量限定。


文件操作节点提供文件读写、格式转换、报表生成、压缩解压、FTP传输等能力。所有节点实现均位于 `bizopt/file/` 目录下,对应的节点类型(nodeType)分别为: excelIn、excelOut、fileLoad、fileSave、fileDelete、fileAuth、fileCheck、fileMerge、report、toPdf、markShade、qrCode、chartImage、zip、ftpUpload、ftpDownload、csvRead、csvWrite、objRead、objWrite、sqliteOut、sqliteIn。

---

## 4.7.1 Excel 操作节点

### excelIn -- Excel 导入节点

读取 Excel 文件中的数据,支持标题行模式和列映射模式两种数据解析方式。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `excelFile` | file | 是 | -- | Excel 文件 |
| `sheet` | string/number | 否 | 第一个 sheet | Sheet 名称或索引 |
| `beginRow` | number | 否 | 0 | 开始行 |
| `endRow` | number | 否 | 0 | 结束行(0 表示到最后一行) |
| `headerInRow` | boolean | 否 | true | 标题是否在行中。true 时使用标题行作为字段名; false 时使用 columnFieldMap |
| `headerRow` | number | 否 | 0 | 标题行号,headerInRow=true 时有效 |
| `beginColumn` | string | 否 | "0" | 开始列,headerInRow=true 时有效 |
| `endColumn` | string | 否 | "0" | 结束列,headerInRow=true 时有效 |
| `columnFieldMap` | list-as-map | 条件 | -- | 列字段映射,headerInRow=false 时有效。key 为列名(如 "A")或列序号,value 为属性名 |
| `mergedCellUserUpper` | boolean | 否 | false | 合并单元格是否使用上一行的值 |

**示例:**

```json
{
  "nodeId": "import_users",
  "nodeType": "excelIn",
  "callParams": {
    "excelFile": "=fileLoad_001",
    "sheet": "Sheet1",
    "headerInRow": true,
    "headerRow": 0,
    "beginRow": 1
  }
}
```

---

### excelOut -- Excel 导出节点

将数据导出为 Excel 文件,支持空白表格、追加写入、模板填充和 JXLS 模板四种模式。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `data` | variable | 是 | -- | 导出数据 |
| `optType` | string | 否 | `blank` | 导出模式: `blank`(空白) / `append`(追加) / `template`(模板) / `jxls` |
| `fileName` | string | 否 | -- | 导出文件名 |
| `toPdf` | boolean | 否 | false | 是否转换为 PDF |
| `templateFile` | file | 条件 | -- | 模板文件,optType=template 或 jxls 时有效 |
| `excelFile` | file | 条件 | -- | 已有 Excel 文件,optType=append 时有效 |
| `asTemplate` | boolean | 否 | false | 追加的文件是否作为模板,optType=append 时有效 |
| `sheetName` | string | 否 | "Sheet1" | Sheet 名称,optType=template/append 时有效 |
| `beginRow` | number | 否 | 0 | 开始行,optType=template 或 append+asTemplate 时有效 |
| `mergeCellColumnRange` | string | 否 | -- | 合并单元格列范围,如 "2,3" 或 "AA-AC",optType=blank/append/template 时有效 |
| `columnFieldMap` | list-as-map | 否 | -- | 列字段映射。key 为列名(AA)或列序号(27),optType=blank 时 key 为标题名; value 为属性名 |

**示例:**

```json
{
  "nodeId": "export_orders",
  "nodeType": "excelOut",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "orderList"
    },
    "optType": "blank",
    "fileName": "订单列表.xlsx",
    "columnFieldMap": {
      "__type__": "list-as-map",
      "value": [
        { "key": "订单编号", "value": "orderNo" },
        { "key": "客户名称", "value": "customerName" },
        { "key": "金额", "value": "amount" }
      ]
    }
  }
}
```

---

## 4.7.2 通用文件操作节点

### fileLoad -- 文件加载节点

从文件服务器加载文件,支持一次加载多个文件。返回 FileDataSet 对象。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `fileId` | string / string[] | 是 | -- | 文件 ID,单个文件为字符串,多个文件为数组 |
| `isPreview` | boolean | 否 | false | 是否获取预览文件 |

**示例:**

```json
{
  "nodeId": "load_files",
  "nodeType": "fileLoad",
  "callParams": {
    "fileId": ["FILE001", "FILE002"],
    "isPreview": false
  }
}
```

---

### fileSave -- 文件保存节点

将文件保存到文件服务器中,支持设置文件元信息。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `fileInfo` | file | 是 | -- | 文件数据对象,包含以下子属性 |

**fileInfo 子属性:**

| 字段 | 说明 |
|------|------|
| `fileName` | 文件名 |
| `fileId` | 文件 ID(更新时使用) |
| `fileMd5` | 文件 MD5 |
| `fileDesc` | 文件描述 |
| `fileUnit` | 文件所属机构 |
| `fileOwner` | 文件属主 |
| `fileType` | 文件后缀名 |
| `fileSize` | 文件大小 |
| `optTag` | 业务标签 |
| `folderPath` | 执行应用文件库内的已有目录路径，缺失或空白时使用 `attachments` |

文件保存结果包含 `fileId`、实际 `folderId` 和 `folderPath`。项目创建时会初始化默认附件目录。[文件合同](../../file/Description/contracts.md#运行时文件保存)

**示例:**

```json
{
  "nodeId": "save_file",
  "nodeType": "fileSave",
  "callParams": {
    "fileInfo": {
      "__type__": "file",
      "fileName": "report.xlsx",
      "fileDesc": "月度报表",
      "optTag": "MONTHLY_REPORT"
    }
  }
}
```

---

### fileDelete -- 文件删除节点

从文件服务器物理删除文件,不可恢复。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `fileId` | string / string[] | 是 | -- | 文件 ID,单个或多个 |

**示例:**

```json
{
  "nodeId": "delete_file",
  "nodeType": "fileDelete",
  "callParams": {
    "fileId": "FILE001"
  }
}
```

---

### fileAuth -- 文件授权节点

授予用户对文件的访问权限,支持一次授予多个用户或多个文件。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `userCode` | string / string[] | 是 | -- | 用户代码,单个或多个 |
| `fileId` | string / string[] | 是 | -- | 文件 ID,单个或多个 |
| `autoDesc` | string | 否 | "业务端授权" | 授权描述 |

**示例:**

```json
{
  "nodeId": "auth_file",
  "nodeType": "fileAuth",
  "callParams": {
    "userCode": ["U001", "U002"],
    "fileId": "FILE001",
    "autoDesc": "项目文档共享"
  }
}
```

---

### fileCheck -- 文件校验节点

对文件进行合法性检查,支持文件大小、XML Schema 和图片尺寸三种检查类型。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `file` | file | 是 | -- | 待校验的文件 |
| `checkType` | string | 否 | `fileSize` | 检查类型: `fileSize`(文件大小) / `xmlSchema`(XML Schema) / `imageSize`(图片尺寸) |
| `ruleExpr` | string | 条件 | -- | 规则表达式。fileSize 时可用变量 `fileSize`; imageSize 时可用变量 `width`、`height`、`dpi` |
| `schemaFile` | file | 条件 | -- | Schema 文件 ID,checkType=xmlSchema 时有效 |

**示例:**

```json
{
  "nodeId": "check_upload",
  "nodeType": "fileCheck",
  "callParams": {
    "file": "=fileLoad_001",
    "checkType": "fileSize",
    "ruleExpr": "fileSize < 10 * 1024 * 1024"
  }
}
```

---

### fileMerge -- 文件合并节点

将多个文件合并为一个文件,目前支持 PDF 合并。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `file` | file[] | 是 | -- | 文件列表,可以是一个或多个文件 |
| `fileType` | string | 否 | `pdf` | 文件类型,目前支持 `pdf` |
| `fileName` | string | 否 | "" | 合并后的文件名 |

**示例:**

```json
{
  "nodeId": "merge_pdfs",
  "nodeType": "fileMerge",
  "callParams": {
    "file": "=fileLoad_001",
    "fileType": "pdf",
    "fileName": "合并报告.pdf"
  }
}
```

---

## 4.7.3 报表与 PDF 节点

### report -- 报表生成节点

使用 Word 模板生成格式化文书(报告),支持模板变量替换和图片插入。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `templateFile` | file | 是 | -- | Word 模板文件(.docx) |
| `data` | variable | 是 | -- | 报表数据,模板中的变量将用此数据替换 |
| `fileName` | string | 否 | -- | 输出文件名 |
| `toPdf` | boolean | 否 | false | 是否转换为 PDF |
| `pictures` | map | 否 | -- | 图片映射,key 为模板中的图片字段名,value 为图片数据集 |

**示例:**

```json
{
  "nodeId": "gen_report",
  "nodeType": "report",
  "callParams": {
    "templateFile": "=templateFileId",
    "data": {
      "__type__": "variable",
      "value": "reportData"
    },
    "fileName": "合同_{contractNo}.docx",
    "toPdf": true,
    "pictures": {
      "signature": "=signImageData"
    }
  }
}
```

---

### toPdf -- PDF 转换节点

将文档(doc/docx/xls/xlsx/ofd 等)转换为 PDF 文件,支持批量转换。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `file` | file / file[] | 是 | -- | 待转换的文件,可以是一个或多个 |
| `fileType` | string | 否 | -- | 文件类型(如 doc、docx、xls、xlsx),文件名无扩展名时使用 |

**示例:**

```json
{
  "nodeId": "to_pdf",
  "nodeType": "toPdf",
  "callParams": {
    "file": "=fileLoad_001",
    "fileType": "docx"
  }
}
```

---

## 4.7.4 图像与水印节点

### chartImage -- 图表图片生成节点

根据数据生成统计图表图片,支持柱状图、饼状图和折线图。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `data` | object | 是 | -- | 图表数据 |
| `title` | string | 否 | "chart" | 图表标题 |
| `chartType` | string | 否 | `bar` | 图表类型: `bar`(柱状图) / `pie`(饼状图) / `line`(折线图) |
| `width` | number | 否 | 400 | 图片宽度 |
| `height` | number | 否 | 300 | 图片高度 |
| `style` | map | 否 | -- | 图表样式配置(JSON 对象) |

**示例:**

```json
{
  "nodeId": "gen_chart",
  "nodeType": "chartImage",
  "callParams": {
    "data": "=stat_001",
    "title": "月度销售统计",
    "chartType": "bar",
    "width": 800,
    "height": 400
  }
}
```

---

### markShade -- 水印节点

给文件添加水印或底纹,支持四种模式:图片水印(pdfImage)、PDF 文字水印(pdfText)、图片文字水印(imageText)、PDF 文字底色(textShade)。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `optType` | string | 是 | -- | 水印类型: `imageText` / `pdfText` / `pdfImage` / `textShade` |
| `fileData` | file / file[] | 是 | -- | 需要添加水印的文件,支持图片和 PDF |

**pdfImage 模式参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `imageFile` | file | -- | 图片水印文件 |
| `x` | float | 0.5 | 水印 X 坐标,-1~1 之间,0.5 为页面中心 |
| `y` | float | 0.5 | 水印 Y 坐标 |
| `width` | float | -1 | 水印宽度,-1 为原始宽度,0~1 为缩放比例,>1 为实际像素值 |
| `height` | float | -1 | 水印高度,同 width |
| `opacity` | float | 0.5 | 水印透明度 |
| `page` | number | -1 | 所在页码,-1 为所有页面 |

**imageText 模式参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `fontType` | string | "宋体" | 水印字体 |
| `fontSize` | number | 14 | 字体大小 |
| `color` | color | 黑色 | 水印颜色 |
| `textList` | array | -- | 文字列表,每项包含 x、y、text 等属性 |

**pdfText 模式参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `text` | string | -- | 水印文字 |
| `opacity` | float | 0.5 | 透明度 |
| `rotation` | float | -45 | 旋转角度 |
| `fontSize` | float | 14 | 字体大小 |
| `isRepeat` | boolean | false | 是否重复铺满页面 |

**textShade 模式参数:**

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `text` | string[] | -- | 需要添加底色的文字列表 |
| `color` | color | 黄色 | 底色颜色 |

**示例:**

```json
{
  "nodeId": "add_watermark",
  "nodeType": "markShade",
  "callParams": {
    "optType": "pdfText",
    "fileData": "=toPdf_001",
    "text": "机密文件",
    "opacity": 0.3,
    "rotation": -45,
    "isRepeat": true
  }
}
```

---

### qrCode -- 二维码生成节点

根据数据生成二维码图片,支持单文件、合并图片和 PDF 三种输出模式。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `data` | variable | 是 | -- | 数据源(列表) |
| `content` | string | 否 | -- | 二维码内容模板 |
| `fileType` | string | 否 | `single` | 输出类型: `single`(单个文件) / `allInOne`(合并图片) / `pdf`(合并为 PDF) |
| `fileName` | string | 否 | -- | 文件名模板 |
| `height` | number | 否 | 200 | 二维码边长(像素) |
| `padding` | number | 否 | 4 | 边框空白边距(像素) |
| `qrsEachRow` | number | 否 | 2 | 每行显示二维码数量,fileType=allInOne 时有效 |
| `topText` | string | 否 | -- | 二维码上方文字模板 |
| `topTextFontSize` | number | 否 | 14 | 上方文字字体大小 |
| `topTextFontType` | string | 否 | "宋体" | 上方文字字体 |
| `topTextColor` | color | 否 | 黑色 | 上方文字颜色 |
| `downText` | string | 否 | -- | 二维码下方文字模板 |
| `downTextFontSize` | number | 否 | 12 | 下方文字字体大小 |
| `downTextFontType` | string | 否 | "宋体" | 下方文字字体 |
| `downTextColor` | color | 否 | 黑色 | 下方文字颜色 |
| `offColor` | color | 否 | 白色 | 二维码背景色 |
| `onColor` | color | 否 | 黑色 | 二维码色块颜色 |
| `frameColor` | color | 否 | 白色 | 二维码边框颜色 |
| `logoImage` | file | 否 | -- | 二维码中间的 logo 图片 |

**示例:**

```json
{
  "nodeId": "gen_qr",
  "nodeType": "qrCode",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "productList"
    },
    "content": "{productCode}",
    "fileName": "QR_{productCode}.png",
    "fileType": "single",
    "height": 200,
    "topText": "{productName}",
    "downText": "{productCode}"
  }
}
```

---

## 4.7.5 压缩节点

### zip -- 压缩/解压节点

对文件进行压缩或解压操作。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `optType` | string | 否 | `zip` | 操作类型: `zip`(压缩) / `unzip`(解压) |
| `fileData` | file / file[] | 是 | -- | 待压缩/解压的文件。zip 时可为多个文件; unzip 时为单个压缩文件 |
| `fileName` | string | 条件 | -- | 压缩后文件名,optType=zip 时有效 |

**示例:**

```json
{
  "nodeId": "zip_files",
  "nodeType": "zip",
  "callParams": {
    "optType": "zip",
    "fileData": "=fileLoad_001",
    "fileName": "附件打包.zip"
  }
}
```

---

## 4.7.6 FTP 操作节点

### ftpUpload -- FTP 上传节点

将文件上传到 FTP 服务器。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `ftpServerId` | string | 是 | -- | FTP 服务器资源 ID |
| `file` | file | 是 | -- | 待上传的文件 |
| `filePath` | string | 否 | -- | FTP 服务器上的目标路径 |

**示例:**

```json
{
  "nodeId": "ftp_upload",
  "nodeType": "ftpUpload",
  "callParams": {
    "ftpServerId": "FTP_BACKUP",
    "file": "=fileSave_001",
    "filePath": "/backup/reports/"
  }
}
```

---

### ftpDownload -- FTP 下载节点

从 FTP 服务器下载文件。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `ftpServerId` | string | 是 | -- | FTP 服务器资源 ID |
| `filePath` | string | 是 | -- | FTP 服务器上的文件路径 |
| `fileName` | string | 是 | -- | 要下载的文件名 |

**示例:**

```json
{
  "nodeId": "ftp_download",
  "nodeType": "ftpDownload",
  "callParams": {
    "ftpServerId": "FTP_BACKUP",
    "filePath": "/backup/reports/",
    "fileName": "report_2025.xlsx"
  }
}
```

---

## 4.7.7 CSV 操作节点

### csvRead -- CSV 读取节点

读取 CSV 文件并解析为数据集。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `file` | file | 是 | -- | CSV 文件 |
| `charset` | string | 否 | `UTF-8` | 文件编码: `UTF-8` / `GBK` / `GB2312` |
| `firstRowAsHeader` | boolean | 条件 | -- | 是否第一行是标题行。当 header 为空时默认 true |
| `header` | string[] | 否 | -- | 列名列表,多个列名用数组形式 |

**示例:**

```json
{
  "nodeId": "read_csv",
  "nodeType": "csvRead",
  "callParams": {
    "file": "=fileLoad_001",
    "charset": "UTF-8",
    "firstRowAsHeader": true
  }
}
```

---

### csvWrite -- CSV 写入节点

将数据集导出为 CSV 文件。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `data` | variable | 是 | -- | 数据源 |
| `fileName` | string | 否 | -- | 输出文件名(支持模板变量) |
| `charset` | string | 否 | `UTF-8` | 文件编码: `UTF-8` / `GBK` / `GB2312` |
| `firstRowAsHeader` | boolean | 否 | true | 是否第一行输出标题 |
| `header` | string[] | 否 | -- | 列名列表,为空时使用对象属性名 |

**示例:**

```json
{
  "nodeId": "write_csv",
  "nodeType": "csvWrite",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "exportData"
    },
    "fileName": "导出数据.csv",
    "charset": "UTF-8"
  }
}
```

---

## 4.7.8 对象序列化节点

### objRead -- 对象文件读取节点

读取 JSON 或 XML 格式的对象文件,解析为数据对象。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `file` | file | 是 | -- | 文件数据源 |
| `fileType` | string | 否 | `json` | 文件类型: `json` / `xml` |

**示例:**

```json
{
  "nodeId": "read_json",
  "nodeType": "objRead",
  "callParams": {
    "file": "=fileLoad_001",
    "fileType": "json"
  }
}
```

---

### objWrite -- 对象文件写入节点

将数据对象转换为 JSON 或 XML 文件。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明                                 |
|------|------|------|--------|------------------------------------|
| `data` | variable | 是 | -- | 数据源                                |
| `fileType` | string | 否 | `json` | 文件类型: `json` / `xml`               |
| `fileName` | string | 否 | -- | 输出文件名(支持模板变量)                      |
| `rootName` | string | 否 | "object" | XML 根节点名称,fileType=xml 时有效         |
| `addTypeAttr` | boolean | 否 | false | XML 是否添加类型属性,fileType=xml 时有效      |
| `fieldAsKeyAttr` | boolean | 否 | false | XML 字段是否作为 key 属性,fileType=xml 时有效 |
| `flattenArray` | boolean | 否 | false | 是否扁平化处理数组,fileType=xml 时有效         |
| `ignoreNullValue` | boolean | 否 | false | 是否忽略 null 值,true 时 null 字段不生成标签,fileType=xml 时有效 |
| `prettyFormat` | boolean | 否 | true | 是否格式化输出(缩进换行),fileType=xml 时有效    |


**示例:**

```json
{
  "nodeId": "write_xml",
  "nodeType": "objWrite",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "configData"
    },
    "fileType": "xml",
    "fileName": "config.xml",
    "rootName": "configuration"
  }
}
```

---

## 4.7.9 SQLite 操作节点

### sqliteOut -- SQLite 导出节点

将数据集导出为 SQLite 数据库文件,支持单表和多表两种模式。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `data` | variable | 是 | -- | 数据源 |
| `dataModel` | string | 否 | `single` | 数据模型: `single`(单表) / `multiTables`(多表) |
| `tableName` | string | 条件 | -- | 表名,单表模式时必填 |
| `primaryKey` | string | 否 | "id" | 主键字段名(支持复合主键,逗号分隔),单表模式时有效 |
| `primaryKeyMap` | list-as-map | 条件 | -- | 表-主键映射,key 为表名,value 为主键名(支持复合主键),多表模式时有效 |
| `defaultPrimaryKey` | string | 否 | "id" | 默认主键字段名,多表模式下使用 |
| `fileName` | string | 否 | -- | 输出文件名(支持模板变量) |

**示例:**

```json
{
  "nodeId": "export_sqlite",
  "nodeType": "sqliteOut",
  "callParams": {
    "data": {
      "__type__": "variable",
      "value": "allTables"
    },
    "dataModel": "multiTables",
    "defaultPrimaryKey": "id",
    "primaryKeyMap": {
      "__type__": "list-as-map",
      "value": [
        { "key": "users", "value": "userId" },
        { "key": "orders", "value": "orderId" }
      ]
    },
    "fileName": "backup_{date}.db"
  }
}
```

---

### sqliteIn -- SQLite 导入节点

从 SQLite 数据库文件中读取数据,支持单表、SQL 查询、多表和全部表四种读取模式。

**调用参数:**

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `file` | file | 是 | -- | SQLite 数据库文件 |
| `readType` | string | 否 | `allTables` | 读取类型: `singleTable`(单表) / `sql`(SQL 查询) / `multiTables`(多表) / `allTables`(所有表) |
| `tableName` | string | 条件 | -- | 表名,readType=singleTable 时有效 |
| `querySQL` | string | 条件 | -- | 查询 SQL,readType=sql 时有效 |
| `tableNames` | string | 条件 | -- | 表名列表(逗号分隔),readType=multiTables 时有效 |

**示例:**

```json
{
  "nodeId": "import_sqlite",
  "nodeType": "sqliteIn",
  "callParams": {
    "file": "=fileLoad_001",
    "readType": "sql",
    "querySQL": "SELECT * FROM users WHERE status = 'active'"
  }
}
```
