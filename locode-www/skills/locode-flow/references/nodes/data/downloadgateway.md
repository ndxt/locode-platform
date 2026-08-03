# 下载 Gateway 文件

Source: `packages/schema/contracts/action-contracts.ts`

- type: `downloadGateway`
- group: `data`
- displayNameEn: Download Gateway File
- async: true
- description: 调用后端 Gateway 文件接口并下载返回的文件流

## Params

- `method`: enum; default=GET; enum=GET | POST | PUT | DELETE - HTTP 方法
- `gatewayFileId`: PropValue; required; expression - Gateway 文件 ID
- `params`: object - 请求参数
- `data`: PropValue; expression - POST/PUT JSON 请求体；GET/DELETE 不发送
- `filename`: PropValue; expression - 下载文件名

## Sub-Chains

- `onSuccess`: 下载成功后执行 Context: response:any.
- `onError`: 下载失败后执行 Context: error:Error.
- `onFinally`: 调用完成后执行

## Default Template

```json
{
  "type": "downloadGateway",
  "method": "GET",
  "gatewayFileId": ""
}
```
