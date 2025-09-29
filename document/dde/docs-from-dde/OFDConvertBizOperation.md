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