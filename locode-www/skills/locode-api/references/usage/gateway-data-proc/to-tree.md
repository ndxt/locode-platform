# 生成树形 — Usage

## Tree Limits

- `maxDepth` / `maxNodes` 默认 -1（不额外限制）。`maxNodes` 为 -1 时，从执行上下文
  `maxOutputRows` 推导上限。
- 输出行数按**总节点数**（扁平展开后）校验 `maxOutputRows`，而非根节点数；单根多子节点的
  深树不会被限额绕过。
- 输入行数受 `checkInputRows` 约束。
- 后端 `TreeRelationUtil` 做三色标记环检测，检测到父子表达式形成环时直接失败。
