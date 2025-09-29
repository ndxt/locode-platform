```javascript
/**
 * OFD文件预览操作，用于生成OFD文件的预览图像
 * @param {string} *source - 源OFD文件数据集名称
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} *httpUrl - OFD预览服务URL
 * @param {string} outputFormat - 输出格式：png、jpg、pdf，默认png
 * @param {number} pageIndex - 页面索引，从0开始，默认0
 * @param {number} resolution - 分辨率，默认72
 * @returns File文件对象
 */
function ofdPreview({source, id, httpUrl, outputFormat, pageIndex, resolution}) {}
```