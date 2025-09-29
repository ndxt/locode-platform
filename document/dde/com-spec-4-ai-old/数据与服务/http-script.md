```javascript
/**
 * HTTP服务调用操作，用于调用REST API、Web服务和HTTP接口
 * @param {string} *url - 请求URL
 * @param {string} id - 目标数据集名称，默认为当前模型名称
 * @param {string} method - HTTP方法：GET、POST、PUT、DELETE、PATCH、HEAD、OPTIONS，默认GET
 * @param {string} requestType - 请求类型：json、form、multipart、xml、text，默认json
 * @param {object} headers - 请求头
 * @param {object} params - URL参数
 * @param {object} body - 请求体数据
 * @returns {object} 返回HTTP响应数据
 */
function http({url, id, method, requestType, headers, params, body}) {}
```