# 通知页签刷新数据

Source: `packages/schema/contracts/action-contracts.ts`

- type: `refreshTabs`
- group: `nav`
- displayNameEn: Refresh workspace tab data
- async: false
- description: 通知来源页签、指定业务键或指定页面的已开页签执行 onRefresh；后台页激活后合并刷新

Before generating with this contract, read [Usage rules](skill://locode-flow/references/usage/nav/refreshtabs.md).

## Params

- `target`: PropValue; expression - 省略或 opener：来源实例；{key}：匹配业务键；{pageId}：该页面全部已开实例

## Sub-Chains

- none

## Default Template

```json
{
  "type": "refreshTabs",
  "target": "opener"
}
```
