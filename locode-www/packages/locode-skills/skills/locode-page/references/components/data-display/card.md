# Card

Source: `packages/schema/contracts/page`

- category: `data-display`
- runtimeType: `antd.Card`
- usageScenario: 通用内容容器、信息分组卡片、KPI展示块

## Props

- `title`: any; expression
- `extra`: any; expression
- `variant`: enum; expression; default=outlined; enum=outlined | borderless
- `size`: enum; expression; enum=default | small
- `hoverable`: boolean; expression; default=false
- `styles`: object; expression - Ant Design semantic DOM styles, for example { body: { display: "flex" } }.

## Deprecated Props

Do not generate these props in new JSON. They are listed only for migrating existing JSON.

- `bordered`: boolean; expression; default=true; deprecated; Use variant instead.

## Events

- none

## Children

- type: `mixed`
