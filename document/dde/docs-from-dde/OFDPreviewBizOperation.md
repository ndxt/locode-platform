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