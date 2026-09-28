# 技能契约内容校验与参考整理（CONTRACT-1）

## 问题与交付

旧检查只比较 Page / Gateway / Action 的数量，字段、默认值、事件、端口与说明改变仍可能通过，
且没有覆盖 Mobile。本批用四个现有生成器在独立临时目录重新生成，再逐路径、逐内容比较；
只统一 CRLF，不忽略字段或空白差异。检查结束清理自己的临时目录，不改写仓库参考。
删除仅供旧数量检查使用的 `read-locode-contract-counts.ts`，没有保留兼容入口。

初次检查发现 184 个内容差异（不等于 184 个业务缺陷），分为：

- canonical 契约已经更新而参考滞后，例如 Modal.centered、Model.loadingVariant、实例图加载字段、
  Picker.children，以及人员/机构范围参数。
- Gateway 部分参考丢失 `${...}` 中的 `$`，或把 `__type__` 写成 `**type**`；重新生成恢复真实表达式。
- Page、Gateway、Action 索引及部分 Props/Events/Children/Ports 存在重复段落。
- 生成文件夹杂人工补充的用法规则；Mobile 本地示例链接由另一个脚本二次改写，无法单独重现。

人工规则迁入 44 个 `references/usage` 文件；契约中提供精确 `skill://` 链接，选用后必读。
保留 SQL 返回结构/写入边界、真实元数据 ID、表单与事件、审批动作等约束，并清除重复合同段落。
示例不再带业务项目资源 ID；修正日期提交与页面跳转的说明性示例。
这些规则主要来自原有资料搬移，不据此宣称所有规则均已做后端语义回归。

Mobile 组件生成器自身维护本地示例链接，网络示例采集器不再写组件参考。
修复其缺失的 `os` 导入；明确函数属性与事件区别，并按契约参数顺序输出多参数事件说明。
四个生成器均支持 `--output-dir` 审阅，不需要启动服务或访问网络。

## 验证

- `pnpm skills:check-contracts`：342 个 Markdown 文件内容一致，分别为 Page 114、Gateway 100、
  Action 31、Mobile 97（含各自索引，Mobile 含 Icon 资源目录项）。
- `pnpm --filter @locode2/skills test`：18/18。新增反例覆盖相同数量下的字段/默认值/事件变化、
  重命名/遗漏/多余文件、CRLF，以及 44 条使用规则的包内可达性；比较器不写回被检查内容。
- `pnpm skills:check`：10 个 Skill 注册/分发检查通过。
- `node skills/locode/scripts/validate-skill-content.mjs`：通过。
- Web 真实资源目录和 POST 回读测试：7/7；四域新增使用规则逐字比对 canonical 文件。

一次校验命令误用了不存在的 `skills/validate-skill-content.mjs`，修正为上述真实路径后通过；
不将找不到脚本记成 Agent 或产品失败。此前 quick_validate 缺少 PyYAML 的环境缺口仍保留。

## 静态体积与边界

基线 `802d752ba`，直接比较 Git blob 与当前 UTF-8 文件字节；仅统计三个完整索引，不把移出的
usage 正文算作消失，也不外推整体 token 或费用。

| 索引 | 原字节 | 当前字节 | 减少 |
| --- | ---: | ---: | ---: |
| Page | 17172 | 8905 | 48.14% |
| Gateway | 24643 | 14458 | 41.33% |
| Action | 5424 | 2922 | 46.13% |

内容检查证明参考可由当前 schema 和生成器重现，不证明 schema 与全部后端实现一致，也不替代
真实生成任务的语义和运行验收。核对中发现 loop-start.source 仍有前后端别名逻辑，另列下一批
删除旧字段，不在此批通过文档修改制造已清理的结论。真实模型前向评测、usage 与时延比较仍待执行。
