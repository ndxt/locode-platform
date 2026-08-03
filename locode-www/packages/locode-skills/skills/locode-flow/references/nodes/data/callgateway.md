# 调用 Gateway

Source: `packages/schema/contracts/action-contracts.ts`

- type: `callGateway`
- group: `data`
- displayNameEn: Call Gateway
- async: true
- description: 调用后端 Gateway 接口

## Params

- `method`: enum; default=GET; enum=GET | POST | PUT | DELETE - HTTP 方法
- `gatewayFileId`: PropValue; required; expression - Gateway 文件 ID
- `params`: object - 请求参数
- `data`: PropValue; expression - POST/PUT JSON 请求体；GET/DELETE 不发送

## Sub-Chains

- `onSuccess`: 调用成功后执行 Context: response:any.
- `onError`: 调用失败后执行 Context: error:Error.
- `onFinally`: 调用完成后执行

## Default Template

```json
{
  "type": "callGateway",
  "method": "GET",
  "gatewayFileId": ""
}
```
