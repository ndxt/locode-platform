---
name: locode-domain-knowledge-curation
description: 当用户要求从项目材料、工作区文件、上传附件或标准中提取、整理可复用的领域知识，编修已有领域知识草稿，或维护领域中心条目时使用。用于项目投稿前的查重、起草和修订。
---

# 整理领域知识

按[成条标准](references/authoring.md)判断一个业务问题能否独立成条，核对来源、适用条件和复用边界。资源读取器可使用 `skill://locode-domain-knowledge-curation/references/authoring.md`。

## 为项目整理草稿

1. 根据用户消息中生成或修订项目领域知识的要求，使用日常开发的工作区和附件工具，读取普通 `@文件路径` 引用的文件和上传附件。按用户当轮的补充说明增减材料。未能读取的文件应列明。
2. 有可成条的业务问题时，按业务词和别名调用 `search`。对可能重复的命中用公开条目的 `entryId` 调用 `read`，比较正文、范围和来源，并和本批已有草稿对照。已覆盖选 `reuse`，同一问题需补充选 `revise`，独立新问题选 `add`。修订或复用时用读回的 `ref` 和 `contentHash` 分别填入 `targetRef` 和 `baseHash`。后续编辑可沿用同一问题仍然有效的比对依据。如用户拒绝本次检索且缺乏足够的既有比对证据，说明该项待比对，保留已有草稿。
3. 用 `submission_preview` 将已整理的项写入项目草稿。为每个独立问题分配稳定的 `itemId`，给出拟公开的 `entry` 和 `sources`，在私有字段记录准确的工作区路径或附件名 `artifactRef`、位置 `anchor`、原文摘录 `excerpt`、许可 `permission` 和判断理由 `rationale`。理由中写明实际查重的范围、对照条目和选择该去向的原因。公开条目仅收录获准公开的内容。按工具声明填参，工具名属于 `mcp__locode_domain_knowledge__`。
4. 后续修改沿用原 `itemId` 写回，其他草稿项保留。新对话需要编辑现有草稿时，用户可在详情中点「引用到对话」，把选定条目加入输入框。用户明确移除某项时传 `removeItemIds` 字符串数组，仅移除项目草稿中的指定项。开发人员在版本发布的申请对话框勾选并提交，领域中心审核通过后才公开。
5. 完成阅读且确无可独立复用的知识时，告诉用户“所选材料未发现可成条的领域知识”，结合本批原文说明理由，用空 `items` 和非空 `noKnowledgeReason` 保存说明。若尚未读完、无法解析或缺少决定性证据，报告具体进度或待补材料。已有公开条目可复用时，按复用处理。

## 受托维护公开知识库

用户明确要求登记来源、编修候选或发布时，按[维护操作](references/maintenance.md)使用当前维护端提供的工具，与项目投稿分开处理。对应资源为 `skill://locode-domain-knowledge-curation/references/maintenance.md`。
