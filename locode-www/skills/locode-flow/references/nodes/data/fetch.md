# HTTP 请求

Source: `packages/schema/contracts/action-contracts.ts`

- type: `fetch`
- group: `data`
- displayNameEn: HTTP Fetch
- async: true
- description: 发送 HTTP 请求获取或提交数据

## Params

- `datasource`: string - 引用已定义的 DataSource
- `method`: enum; default=GET; enum=GET | POST | PUT | PATCH | DELETE - HTTP 方法
- `url`: PropValue; expression - 请求地址
- `headers`: object - 请求头
- `params`: object - 查询参数
- `data`: PropValue; expression - 请求体

## Sub-Chains

- `onSuccess`: 请求成功后执行 Context: response:any.
- `onError`: 请求失败后执行 Context: error:Error.
- `onFinally`: 请求完成后执行（无论成败） Context: response:any, error:Error | undefined.

## Default Template

```json
{
  "type": "fetch",
  "method": "GET",
  "url": ""
}
```

