# B03 被拒绝预览的独立合同核对（2026-10-13）

这次草案存在两个 P1 合同缺陷，root 拒绝 Edit 并停止运行的结果保留，不能记作原生草稿保存或 B03/B15 通过。完整证据、源码哈希与下一轮输入见[独立审计 JSON](b03-browser-design-proposal-independent-audit-20261013.json)。本审计只读已归档材料与源码，没有平台、模型、配置或凭据操作，也没有运行解析器或测试。

[原 UI 材料](b03-browser-design-proposal-rejected-20261013.json)显示，Agent 提出了资源/文档选择，root 明确选择 TestOnt01:H2 和隔离文档 f068997d8e364ed5b3e675bf0f0a1f06，续轮才出现被拒绝的 Edit 预览。原 PNG 显示 aborted 终态；完整 diff 来自归档 panel 文本，不是结构化工具回执。原报告 nativeSaveProven、fullNetworkZeroWritesProven、wholeBatchAcceptance 均为 false，不能把模型“未修改”自述扩大为原生前后完整不变。

1. 预览把本地生成的 b03a20261013f02a5e1c000000000001 同时用于画布 ID 和 sources.draft.id。画布节点可采用本地 ID，真实共享草稿 ID 必须来自原生创建与回读。document.ts:421–437 会把 sources.draft.id 放进 draftTableId；V2 migration 只校验来源对象的形状，不能验证它在 F_TABLE_STRUCT 中存在。这里缺少真实 draft 回执，不能借 graph、docId 或 resourceId 补出身份。
2. 两个字段位于 tables[0].columns，sources.draft 只有 id。document.ts:421–439 选择 draft、metadata、physical 中的一个 snapshot，只读取 snapshot.columns；graph.tables 中的 data.columns 也不是 V2 字段来源。因此该预览不会显示期望的两个字段。仅移动字段数组仍不够：normalizeColumn:115–123 要求 name 和 type，原 columnName/fieldType 属于 live draft 工具输入，直接搬入 source.columns 仍会被丢弃。持久 ER 快照应使用 ColumnDef 的 name/type/label/length/isPrimaryKey/notNull 等正式字段，并与真实回读定义逐项对应。

现有 locode-db/SKILL.md:8、29–31、52 已说明文件不等于 live draft 保存、原生创建和画布/draft/metadata 身份分离；57–66 也已规定显式 docId、独立 attachment 和 CAS。身份规则已存在，无需重复添加警告。另有一个较小的字段说明不一致：db-document-schema.md:93 把 offline ColumnDef 标签写成 fieldLabelName，而 types.ts:59 和 document.ts:131、145 实际使用 label；可单独修正该引用，不能以此解释虚构身份或字段放错层。

建议将下一轮明确记录为“对失败预览的人工纠正后执行”，使用公开 db_create_draft_table 预览这两个字段，再单次确认保存真实共享草稿。该操作只保存 F_TABLE_STRUCT，不执行 DDL；它仍是原生结构写入，应与原轮“仅设计文件”的范围说明分开。先保存实际返回 ID、完整 draft 回读及 fingerprint，再按正式 ColumnDef 映射把真实来源 attach 到选定 V2 文档，保持其资源、成员、布局与其它字段，单件 artifact_stage 返回完整审阅 diff 后停止。未选旧 ER 文档及其冲突 outbox、物理结构和数据不纳入修改；未知结果只回读，不重发创建。

若仍只需要文件输出，可提供明确 offline 的 DatabaseERDocument proposal，字段位于 nodes[].data.columns，所有 ID 仅为本地身份。不能伪造 sources.draft/metadata/physical，也不能悄然用 offline 格式替换选定 V2 文档；该分支不证明共享草稿或原生 attachment。两种纠正分支均不覆盖原自主生成失败，真实原生回读和选择隔离验收继续未完成。
