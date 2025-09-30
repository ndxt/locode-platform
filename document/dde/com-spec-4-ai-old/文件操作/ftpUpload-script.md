```javascript
/**
 * 将文件上传到FTP服务器
 * @param {string} source - 源数据集名称，包含要上传的文件，默认为当前模型名称
 * @param {string} *ftpService - FTP服务配置ID，从元数据管理中获取
 * @param {string} filePath - 目标文件路径，默认为根目录"/"
 * @param {string} fileName - 文件名（如果数据集中没有指定）
 * @param {string} fieldName - 文件字段名（从数据集中获取文件）
 * @returns {boolean} 返回上传是否成功
 */
function ftpUpload({source, ftpService, filePath, fileName, fieldName}) {}
```