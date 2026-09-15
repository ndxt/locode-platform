# 需求溯源设计：段落锚点与 hash 口径（简化版，遵 ADR-9）

> 状态：待评审（初稿 2026-09-09）
> 原则：简洁优先；语义增强非强制约束——本设计全部产出为提示级信息，不阻断任何研发与发布流程
> 关联：[ontology-schema-v1.json](../../../../locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json) provenance.requirementRef、[m1/ontology-diagnostics-codes.md](./ontology-diagnostics-codes.md) ONT-BIND 族、ONT-M2-005/006

## 1. requirementRef 结构

```json
{ "docId": "需求文档 DOC_ID", "sectionId": "sec-order-flow", "hash": "7c21e9…" }
```

- `docId`：requirement 文档（F_APPLICATION_DOCUMENT，DOC_TYPE=requirement）的确定性主键；
- `sectionId`：章节锚点 ID；无锚点时为章节标题文本（兜底匹配）；
- `hash`：绑定/确认时的章节正文归一化 hash。

## 2. 章节身份：锚点优先，标题兜底

- 锚点形态：Markdown HTML 注释 `<!-- @req:sec-order-flow -->`，人阅读无感；
- **惰性注入**：Agent/编辑器在**首次被本体引用**时才注入锚点，未被引用的文档完全不需要锚点；
- 无锚点时用章节标题文本匹配；标题改名导致匹配失败只产生"重新绑定"提示（warning），不算错误；
- 章节移动、改序号、改标题均不影响带锚点的引用。

## 3. hash 口径（最简）

```text
章节正文（锚点标题之下到下一个同级或更高级标题之前，不含子章节内容）
  → 去除锚点注释 → 压缩连续空白与空行为单个空格 → trim → NFC 归一
  → MD5（Md5Encoder 口径）
```

- 标题文本不参与 hash（改名不改语义）；
- 子章节变化不影响引用父章节的元素（不级联），引用哪个层级由建模时选择决定；
- 归一化函数单点实现（`RequirementSectionHash` 工具类），后端校验器、漂移检测、MCP 工具共用。

## 4. 三态与处置（全部提示级）

| 状态 | 判定 | 诊断 | 处置 |
| --- | --- | --- | --- |
| verified | 当前章节 hash 与记录一致 | 无 | 正常 |
| stale | 锚点/标题匹配成功，hash 不一致 | ONT-BIND-120（info）"需求段落内容已变化，请复核" | 确认后 `sync-requirement-hash` 接受新 hash，或修改本体 |
| broken | 锚点与标题均匹配失败 | ONT-BIND-121（warning）"需求来源缺失，请重新绑定" | 人工重新绑定或解除引用 |

章节合并/拆分不做 alias：旧引用 broken，诊断引导重新绑定——明确的提示优于静默的猜测。

## 5. 反向查询

发布时 requirementRef 登记进 `F_ONTOLOGY_DEPENDENCY`（`toType='requirement'`、`toId = docId:sectionId`、`REQUIRED_VERSION = hash`），"这段需求影响哪些本体元素"走既有 `ind_to` 反查通道，不新建机制。

## 6. Agent / 编辑器契约

- Agent 编辑需求文档时必须保留既有锚点注释；
- 删除带锚点章节前，Agent 先查依赖索引并在回复中列出受影响的本体元素（提示义务，不是阻断）；
- Studio 详情面板 requirementRef 显示状态徽章，点击跳转需求文档页面并按锚点滚动定位。
