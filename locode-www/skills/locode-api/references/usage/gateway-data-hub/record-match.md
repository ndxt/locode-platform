# 记录匹配 — Usage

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
