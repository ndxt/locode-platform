```javascript
/**
 * 从FTP服务器下载指定文件
 * @param {string} id - 目标数据集名称，用于存储下载的文件
 * @param {string} *ftpService - FTP服务配置ID，从元数据管理中获取
 * @param {string} filePath - 文件路径，默认为根目录"/"
 * @param {string} *fileName - 要下载的文件名
 * @returns File文件对象
 */
function ftpDownload({id, ftpService, filePath, fileName}) {}
```