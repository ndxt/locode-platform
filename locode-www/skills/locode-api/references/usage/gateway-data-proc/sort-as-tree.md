# 树形排序 — Usage

## Tree Limits

- 与 `to-tree` 一致：`maxDepth` / `maxNodes` 默认 -1（不额外限制），`maxNodes` 为 -1 时从执行
  上下文 `maxOutputRows` 推导。
- 输出为深度优先遍历的扁平列表，行数直接受 `maxOutputRows` 和 `checkInputRows` 约束。
- 后端 `TreeRelationUtil` 做三色标记环检测，形成环时直接失败。
