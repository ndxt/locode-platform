# 记录匹配

Source: `packages/schema/contracts/gateway`

- componentType: `Gateway.RecordMatch`
- kind: `record-match`
- nodeType: `record-match`
- category: `gateway-data-hub`
- description: 可解释的相似记录候选匹配，输出加权总分与字段分；纯计算，不写表、不生成黄金记录

## Config Props

- `leftData`: variable; required - 左数据集名.变量
- `rightData`: variable; required - 右数据集名.变量
- `matchFields`: objectList; required - 匹配字段配置；每项 {leftField, rightField, algorithm, weight}；algorithm 可选 exact/normalized/levenshtein/jaroWinkler/contains，默认 exact；weight 默认 1
- `blockingFields`: objectList; default=[] - 可选阻断字段；配置后按阻断键先过滤右集再精比较，把 O(L×R) 降为 O(L×B)；每项 {leftField, rightField, algorithm}，algorithm 只支持 exact/normalized，默认 exact
- `threshold`: number; default=0.5 - 命中阈值 0~1；加权总分 >= threshold 视为命中
- `maxCandidatesPerLeft`: number; default=10 - 每个左记录最多输出的命中候选数，默认 10，上限 1000；超过按总分降序截断并标记 truncated
- `maxCandidatePairs`: number; default=1000000 - 最多精比较候选对数，默认 1000000，上限 5000000；超过直接失败，避免无界笛卡尔计算
- `leftKeyField`: string; default= - 左侧稳定业务键字段；省略时尝试 id/code/key，找不到时仅输出索引并标记 keyStable=false
- `rightKeyField`: string; default= - 右侧稳定业务键字段；同上
- `includeSourceRecords`: boolean; default=false - 是否在候选中回传左右原始记录，默认 false；敏感数据场景应保持关闭
- `dedupeMode`: boolean; default=false - 同集去重模式；为 true 时跳过右序号 <= 左序号的对（leftData 必须与 rightData 为同一数据集）
- `name`/`description`/`exceptionAsError`/`logLevel`/`retryCount`/`retryInterval`/`retryBackoff`: 节点公共属性

## Ports

### Inputs

- `left`: 左数据集; array
- `right`: 右数据集; array

### Outputs

- `matched`: 匹配结果; object

## 输出结构

```json
{
  "matched": [
    {
      "leftIndex": 0,
      "rightIndex": 2,
      "leftKey": "A1",
      "rightKey": "B1",
      "keyStable": true,
      "left": {},
      "right": {},
      "totalScore": 0.92,
      "fieldScores": { "name": 0.95, "phone": 0.88 },
      "candidateStatus": "hit"
    }
  ],
  "summary": {
    "leftTotal": 100,
    "rightTotal": 100,
    "matchedPairs": 12,
    "leftWithMatch": 12,
    "leftWithoutMatch": 88,
    "candidateExamined": 200,
    "rejectedPairs": 50,
    "missingFieldPairs": 3,
    "discardedPairs": 2,
    "elapsedMillis": 45,
    "blockingUsed": true,
    "sourceRecordsIncluded": false
  },
  "truncated": false,
  "algorithmVersion": "record-match-v1",
  "similarityAlgorithmVersion": "record-similarity-v1"
}
```

> `left`/`right` 仅在 `includeSourceRecords=true` 时出现。

## 说明

- 纯计算，不写表、不生成黄金记录——只输出候选对与可解释分数，合并决策由项目表/页面/工作流负责。
- 候选数受 `maxCandidatesPerLeft`（每左记录截断）+ `maxCandidatePairs`（总精比较硬上限）双重约束；阻断字段把笛卡尔降到 O(L×B)，避免候选爆炸。
- 敏感值不进入日志；默认不回传原始记录（`includeSourceRecords=false`）。
- 通用原语：可用于主数据/客户匹配、通讯录去重、商品 SKU/订单候选匹配、跨系统对账等。
