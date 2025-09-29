## OFD文件操作

# OFD格式文档操作

---

# OFDConvertBizOperation - OFD转换操作

## 操作名称
OFD转换操作

## 操作标识
`ofdConvert`

## 功能描述
将各种文档格式转换为OFD（Open Fixed-layout Document）格式。支持PDF、Word、Excel、PowerPoint等格式的转换。

---

# OFDPreviewBizOperation - OFD预览操作

## 操作名称
OFD预览操作

## 操作标识
`ofdPreview`

## 功能描述
提供OFD格式文档的在线预览功能。支持分页显示、缩放、旋转等预览操作。

---

# OFDRegisterOperation - OFD注册操作

## 操作名称
OFD注册操作

## 功能描述
OFD操作注册器，负责将OFD相关的业务操作注册到数据处理引擎中。---
# OFD转换操作 (OFDConvertBizOperation)

## 操作名称
OFD转换操作

## 操作标识
`ofdConvert`

## 功能描述
将Office文档（Word、Excel、PowerPoint等）转换为OFD（Open Fixed-layout Document）格式。OFD是中国国家标准的版式文档格式。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| fileid | String | 是 | 要转换的文件ID列表，多个文件用逗号分隔 |
| httpUrl | String | 是 | OFD转换服务地址 |

### 参数来源
文件ID可以通过以下方式提供：
1. **URL参数**：通过请求参数fileId传递
2. **配置参数**：在操作配置中直接指定fileid

## 使用示例

### 单文件转换
```json
{
  "id": "ofdResult",
  "fileid": "file_001.docx",
  "httpUrl": "http://ofd-service.company.com:8080"
}
```

### 多文件批量转换
```json
{
  "id": "batchOfdResult",
  "fileid": "file_001.docx,file_002.xlsx,file_003.pptx",
  "httpUrl": "http://ofd-converter.internal.com"
}
```

### 使用URL参数
```json
{
  "id": "convertedOfd",
  "httpUrl": "http://ofd-service.company.com:8080"
}
```
请求URL: `http://api.company.com/convert?fileId=document.docx`

## 支持的文件格式
- **Word文档**：.doc, .docx
- **Excel表格**：.xls, .xlsx
- **PowerPoint演示**：.ppt, .pptx
- **其他Office格式**：根据转换服务支持的格式

## 转换流程
1. **文件获取**：从文件服务器获取源文件
2. **文件预处理**：重命名文件添加时间戳
3. **格式转换**：调用OFD转换服务
4. **结果返回**：返回转换后的OFD文件流
5. **清理资源**：删除临时文件，关闭连接

## 返回值
返回转换后的OFD文件的字节流，保存为ByteArrayOutputStream到指定的数据集中。

## OFD转换服务配置
需要部署OFD转换服务，服务应提供以下接口：

### 转换接口
```
POST /offices-to-ofd
Content-Type: multipart/form-data

参数:
- files: 要转换的文件列表
```

### 服务响应
成功转换后返回OFD格式的文件流。

## 错误处理
常见错误情况：

1. **文件ID为空**：未提供有效的文件ID
2. **文件不存在**：指定的文件在文件服务器中不存在
3. **文件为空**：文件大小为0字节
4. **转换服务不可用**：OFD转换服务无法访问
5. **格式不支持**：文件格式不受转换服务支持

## 使用场景

### 文档归档
```json
{
  "id": "archivedDocument",
  "fileid": "${uploadedDocId}",
  "httpUrl": "http://archive-ofd-service.company.com"
}
```

### 批量文档转换
```json
{
  "id": "batchConversion",
  "fileid": "${documentList}",
  "httpUrl": "http://batch-ofd-converter.internal.com"
}
```

### 合同转换
```json
{
  "id": "contractOfd",
  "fileid": "contract_${contractId}.docx",
  "httpUrl": "http://legal-ofd-service.company.com"
}
```

## 临时文件管理
1. **文件重命名**：使用时间戳重命名文件避免冲突
2. **临时存储**：在文件服务器的临时目录中处理
3. **自动清理**：转换完成后自动删除临时文件
4. **路径安全**：确保文件路径的安全性

## 性能考虑
1. **文件大小**：大文件转换可能需要较长时间
2. **并发处理**：转换服务的并发能力限制
3. **内存使用**：转换过程中的内存消耗
4. **网络传输**：文件上传和下载的网络开销

## 注意事项
1. **服务依赖**：需要部署OFD转换服务
2. **文件权限**：确保对文件服务器的访问权限
3. **格式支持**：确认转换服务支持的文件格式
4. **文件完整性**：转换前验证文件的完整性
5. **错误恢复**：转换失败时的错误处理机制
6. **资源清理**：确保临时文件和连接的正确清理
7. **并发安全**：多线程环境下的文件处理安全
8. **编码处理**：正确处理文件名的中文编码
9. **超时设置**：合理设置转换服务的超时时间
10. **日志记录**：记录转换过程的详细日志
---

# OFD预览操作 (OFDPreviewBizOperation)

## 操作名称
OFD预览操作

## 操作标识
`ofdPreview`

## 功能描述
将OFD文件上传到预览服务并生成预览URL。用户可以通过返回的URL在浏览器中预览OFD文档内容。

## 参数说明

| 参数名 | 类型 | 必填 | 说明 |
|--------|------|------|------|
| id | String | 是 | 目标数据集名称 |
| source | String | 是 | OFD文件数据源名称 |
| httpUrl | String | 是 | OFD预览服务地址 |

## 使用示例

### 基本OFD预览
```json
{
  "id": "previewUrl",
  "source": "ofdFileData",
  "httpUrl": "http://ofd-preview.company.com:8080"
}
```

### 文档在线预览
```json
{
  "id": "documentPreview",
  "source": "convertedOfd",
  "httpUrl": "http://preview-service.internal.com"
}
```

### 合同预览
```json
{
  "id": "contractPreview",
  "source": "contractOfd",
  "httpUrl": "http://legal-preview.company.com"
}
```

## 输入数据要求
源数据集必须包含OFD文件的字节流，通常是ByteArrayOutputStream类型：

```java
// 数据集中应包含类似这样的数据
ByteArrayOutputStream ofdStream = ...; // OFD文件的字节流
```

## 预览服务接口

### 上传接口
```
POST /reader?&type=upload
Content-Type: multipart/form-data

参数:
- file: OFD文件的二进制数据
```

### 服务响应
```json
{
  "name": "uploaded_file_name.ofd",
  "status": "success"
}
```

### 预览URL格式
```
GET /reader?file={fileName}
```

## 返回值
返回可以直接在浏览器中访问的预览URL字符串。

### 返回示例
```
http://ofd-preview.company.com:8080/reader?file=1640995200000.ofd
```

## 预览流程
1. **获取OFD数据**：从指定数据集获取OFD文件流
2. **生成文件名**：使用时间戳生成唯一文件名
3. **上传文件**：将OFD文件上传到预览服务
4. **构造预览URL**：根据服务响应构造预览链接
5. **返回结果**：将预览URL保存到目标数据集

## 文件名生成
系统会自动生成带时间戳的文件名：
```
{currentTimeMillis}.ofd
例如：1640995200000.ofd
```

## HTTP客户端配置
使用Apache HttpClient进行文件上传：

- **编码格式**：UTF-8
- **内容类型**：multipart/form-data
- **文件类型**：application/octet-stream
- **自动关闭**：自动关闭HTTP连接和响应

## 错误处理
常见错误情况：

1. **服务地址为空**：未配置预览服务地址
2. **数据源不存在**：指定的源数据集不存在
3. **数据格式错误**：数据不是OutputStream类型
4. **上传失败**：预览服务无法访问或上传失败
5. **响应异常**：预览服务返回异常响应

## 使用场景

### 文档管理系统
```json
{
  "id": "docPreviewUrl",
  "source": "uploadedOfdDoc",
  "httpUrl": "http://doc-preview.company.com"
}
```

### 在线审批系统
```json
{
  "id": "approvalPreview",
  "source": "approvalDocument",
  "httpUrl": "http://approval-preview.internal.com"
}
```

### 电子合同系统
```json
{
  "id": "contractViewUrl",
  "source": "signedContract",
  "httpUrl": "http://contract-viewer.company.com"
}
```

## 集成前端
生成的预览URL可以直接嵌入到前端页面：

### iframe嵌入
```html
<iframe src="{previewUrl}" width="100%" height="600px"></iframe>
```

### 新窗口打开
```javascript
window.open(previewUrl, '_blank');
```

### 页面跳转
```javascript
window.location.href = previewUrl;
```

## 安全考虑
1. **URL有效期**：预览URL可能有时效限制
2. **访问控制**：确保预览服务的访问安全
3. **文件清理**：预览服务应定期清理临时文件
4. **网络安全**：使用HTTPS确保传输安全

## 性能优化
1. **连接池**：使用HTTP连接池提高性能
2. **缓存机制**：预览服务可实现文件缓存
3. **CDN分发**：使用CDN加速预览内容分发
4. **压缩传输**：启用文件压缩减少传输时间

## 注意事项
1. **服务依赖**：需要部署OFD预览服务
2. **数据类型**：源数据必须是ByteArrayOutputStream类型
3. **服务地址**：确保预览服务地址可访问
4. **文件大小**：注意OFD文件大小对上传时间的影响
5. **编码处理**：正确处理中文文件名编码
6. **资源清理**：确保HTTP连接正确关闭
7. **错误恢复**：上传失败时的重试机制
8. **并发支持**：预览服务的并发处理能力
9. **浏览器兼容**：确保预览页面的浏览器兼容性
10. **移动端适配**：考虑移动设备的预览体验
---

# OFD操作注册器 (OFDRegisterOperation)

## 中文名称
OFD操作注册器

## 基本信息
- **类名**: OFDRegisterOperation
- **类型**: Spring配置类(@Configuration)
- **包路径**: com.centit.dde
- **作用**: 负责将OFD（Open Fixed-layout Document）相关的业务操作注册到数据处理引擎中

## 功能描述
OFDRegisterOperation是OFD插件的核心注册组件，负责在系统启动时自动将OFD文档转换和预览操作注册到DDE业务操作流程中，使系统能够支持OFD文档的处理功能。OFD是中国国家标准的版式文档格式。

## 技术实现
- 使用Spring框架的@Configuration和@Resource注解
- 通过@PostConstruct注解在Bean初始化后自动执行注册
- 集成DDE业务操作流程(BizOptFlow)
- 依赖文件存储服务(FileStore)
- 提供标准的Getter/Setter方法

## 注册的操作

### 1. OFD转换操作 (convertofd)
- **操作名称**: convertofd
- **实现类**: OFDConvertBizOperation
- **功能**: 将其他格式文档转换为OFD格式
- **支持特性**:
  - PDF到OFD转换
  - Word到OFD转换
  - Excel到OFD转换
  - 图片到OFD转换

### 2. OFD预览操作 (ofdreading)
- **操作名称**: ofdreading
- **实现类**: OFDPreviewBizOperation
- **功能**: OFD文档预览和读取
- **支持特性**:
  - OFD文档解析
  - 页面内容提取
  - 文档结构分析
  - 预览图生成

## 类结构分析

### 依赖注入
```java
@Resource
BizOptFlow bizOptFlow;  // 业务操作流程管理器

@Resource
private FileStore fileStore;  // 文件存储服务
```

### 初始化方法
```java
@PostConstruct
void registerOperation() {
    // 注册OFD转换操作
    bizOptFlow.registerOperation("convertofd", new OFDConvertBizOperation(fileStore));

    // 注册OFD预览操作
    bizOptFlow.registerOperation("ofdreading", new OFDPreviewBizOperation());
}
```

### 访问器方法
```java
public BizOptFlow getBizOptFlow() { return bizOptFlow; }
public void setBizOptFlow(BizOptFlow bizOptFlow) { this.bizOptFlow = bizOptFlow; }
```

## 使用方式

### 文档转换为OFD格式
```json
{
    "operation": "convertofd",
    "id": "convertResult",
    "source": "sourceDocument",
    "outputPath": "/ofd/converted/",
    "sourceFormat": "pdf",
    "quality": "high"
}
```

### OFD文档预览
```json
{
    "operation": "ofdreading",
    "id": "previewData",
    "source": "ofdDocument",
    "pageNumber": 1,
    "extractText": true,
    "generateImage": true
}
```

### 批量OFD转换
```json
{
    "operation": "convertofd",
    "id": "batchConvertResult",
    "sourceList": ["#{documentList}"],
    "outputDirectory": "/ofd/batch/",
    "preserveStructure": true
}
```

### OFD文档信息提取
```json
{
    "operation": "ofdreading",
    "id": "documentInfo",
    "source": "ofdFile",
    "extractMode": "metadata",
    "includePageCount": true,
    "includeDocumentProperties": true
}
```

## 配置要求

### Maven依赖
```xml
<dependency>
    <groupId>com.centit.dde</groupId>
    <artifactId>centit-dde-ofd-plugin</artifactId>
    <version>${project.version}</version>
</dependency>
```

### Spring配置
需要在Spring配置中启用组件扫描：
```java
@ComponentScan(basePackages = {"com.centit.dde"})
```

### 文件存储配置
需要配置FileStore文件存储服务：
```yaml
file:
  store:
    type: local  # 或 minio, s3, etc.
    path: /data/files/
    temp-path: /data/temp/
ofd:
  converter:
    library-path: /opt/ofd-converter/
    temp-directory: /tmp/ofd/
    max-file-size: 100MB
```

## 支持的文档格式

### 输入格式（转换为OFD）
- **PDF**: Portable Document Format
- **DOCX**: Microsoft Word文档
- **DOC**: 旧版Word文档
- **XLSX**: Microsoft Excel表格
- **XLS**: 旧版Excel表格
- **PPTX**: Microsoft PowerPoint演示文稿
- **JPG/PNG**: 图片格式
- **HTML**: 网页格式

### 输出格式（从OFD转换）
- **PDF**: 便携文档格式
- **PNG**: 预览图片
- **HTML**: 网页预览
- **TEXT**: 纯文本内容

## 注册流程

### 1. Spring容器启动
Spring容器启动时扫描并创建OFDRegisterOperation配置实例。

### 2. 依赖注入
自动注入BizOptFlow和FileStore依赖。

### 3. 后置处理
@PostConstruct注解的registerOperation方法被调用，执行操作注册。

### 4. 操作可用
注册完成后，convertofd和ofdreading操作可在DDE流程中使用。

## 扩展方式

### 添加新的OFD操作
```java
@PostConstruct
void registerOperation() {
    // 现有注册
    bizOptFlow.registerOperation("convertofd", new OFDConvertBizOperation(fileStore));
    bizOptFlow.registerOperation("ofdreading", new OFDPreviewBizOperation());

    // 添加新操作
    bizOptFlow.registerOperation("ofd_merge", new OFDMergeBizOperation(fileStore));
    bizOptFlow.registerOperation("ofd_split", new OFDSplitBizOperation(fileStore));
    bizOptFlow.registerOperation("ofd_watermark", new OFDWatermarkBizOperation(fileStore));
}
```

### 自定义OFD处理
```java
// 添加OFD签名操作
bizOptFlow.registerOperation("ofd_sign", new OFDSignBizOperation(fileStore));

// 添加OFD压缩操作
bizOptFlow.registerOperation("ofd_compress", new OFDCompressBizOperation(fileStore));
```

## 相关组件

### OFDConvertBizOperation
- 实现文档格式转换功能
- 支持多种输入格式
- 提供质量控制选项
- 支持批量转换处理

### OFDPreviewBizOperation
- 实现OFD文档预览功能
- 支持页面级别的内容提取
- 提供文档结构分析
- 支持预览图生成

### BizOptFlow
- DDE核心业务操作流程管理器
- 负责操作的注册、查找和执行
- 提供操作生命周期管理

### FileStore
- 文件存储服务接口
- 提供文件上传、下载、存储功能
- 支持多种存储后端（本地、云存储等）

## OFD标准特性

### 版式文档
- 固定版式布局
- 跨平台兼容性
- 长期保存适用
- 安全性保障

### 文档结构
- 页面组织
- 字体嵌入
- 图像处理
- 矢量图形支持

### 安全特性
- 数字签名支持
- 权限控制
- 水印功能
- 加密保护

## 使用场景

### 电子政务
```json
{
    "operation": "convertofd",
    "source": "governmentDocument",
    "targetFormat": "ofd",
    "signRequired": true,
    "watermark": "政府专用"
}
```

### 档案管理
```json
{
    "operation": "convertofd",
    "sourceList": ["#{archiveDocuments}"],
    "preserveOriginal": true,
    "addMetadata": true,
    "compressionLevel": "medium"
}
```

### 文档预览服务
```json
{
    "operation": "ofdreading",
    "source": "contractDocument",
    "generateThumbnails": true,
    "extractSignatures": true,
    "validateIntegrity": true
}
```

### 合同签署
```json
{
    "operation": "convertofd",
    "source": "contractTemplate",
    "addSignatureFields": true,
    "securityLevel": "high",
    "outputPath": "/contracts/ready/"
}
```

## 注意事项

1. **OFD库依赖**: 需要安装相应的OFD处理库
2. **文件大小**: 注意大文件转换的内存和时间消耗
3. **格式兼容**: 确保输入文档格式受支持
4. **存储空间**: OFD文件可能比原文档占用更多空间
5. **性能考虑**: 批量转换时需要考虑系统负载

## 错误处理

- **依赖缺失**: 如果BizOptFlow或FileStore注入失败，启动时会报错
- **库文件缺失**: OFD处理库不存在时会导致转换失败
- **格式不支持**: 输入文档格式不支持时会报错
- **存储异常**: 文件存储服务异常会导致操作失败
- **内存不足**: 大文件处理时可能出现内存溢出

## 相关操作
- DocToPdfOperation: 文档转PDF操作
- FileUploadOperation: 文件上传操作
- FileDownloadOperation: 文件下载操作

## 应用场景
- 政府电子公文
- 企业合同管理
- 档案数字化
- 文档标准化
- 电子签章系统
- 文档预览服务