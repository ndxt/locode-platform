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