# 数据库、流程与本体技能按场景整理

批次：SKILLS-2（P0-6 / P1-2 内容入口部分）。基线 `38ce2f792`，只修改 canonical Skills 及其分发回归，不改业务工件、工具权限或运行中服务。

## 规则归属

| 领域 | 入口保留 | 按需资料 |
| --- | --- | --- |
| DB | 资源绑定、真实metadataTableId、runtime/draft字段区别、草稿与DDL边界、独立回读 | 原metadata-column-behavior继续拥有字段白名单、U/C/F/S/A/O生成规则、字典与复合引用；新增offline-workflow承接离线schema/示例/校验 |
| Flow | 三类合同分流、已有ID及差异检查、保存回读、环境与验收 | action-workflow拥有数组位置、callGateway、表单校验及finally；definition-workflow拥有ID、审批分配、处理页与菜单边界；instance-workflow拥有运行实例ID、只读工具及host commands |
| Ontology | 草稿/发布证据路径、可选本体、版本与可见性、选定模型不能在恢复中丢失 | objects-actions接收增量编辑；context-generation保留采用映射和范围比较；reviewed-generation单独承接生命周期、审批与查询草稿工具限制 |

不是删掉失败后才需要的约束来缩短提示。draftColumns缺失不能覆盖、非metadata ID不能当tableId、未知审批分配仅阻塞依赖项、模型绑定不能删除以绕过校验、成功工具调用不代表业务验收等规则仍在对应入口或必读路径。原本体生成说明整体搬移，其事务、权限、时区与非执行边界保留。

## 可复现静态测量

场景清单：[scenario JSON](2026-09-28-domain-skill-context-scenarios.json)。逐资源结果、完整基线SHA及当前Skill digest：[measurement JSON](2026-09-28-domain-skill-context-measurement.json)。使用既有 `measure-context.mjs`；LF、入口去frontmatter/trim、每个资源只计一次。场景将新增路由资料也计入，并保留原本必要合同、最小示例及校验资料。路径前提与排除项在每个scope明确列出。

| 场景 | 整理前字节 | 整理后字节 | 减少 |
| --- | ---: | ---: | ---: |
| locode-db入口正文 | 9834 | 3930 | 60.04% |
| locode-flow入口正文 | 10716 | 2438 | 77.25% |
| locode-ontology入口正文 | 5720 | 3629 | 36.56% |
| 页面查询动作 | 34177 | 27503 | 19.53% |
| 审批流程定义 | 50386 | 44305 | 12.07% |
| 实例图日志诊断 | 20254 | 13284 | 34.41% |
| 在线表结构草稿 | 21754 | 15850 | 27.14% |
| 元数据列行为 | 26644 | 20740 | 22.16% |
| 离线表结构导出 | 31420 | 26528 | 15.57% |
| 本体设计评审 | 9580 | 8014 | 16.35% |
| 本体工件交接 | 14948 | 9682 | 35.23% |
| 本体已评审草稿生成 | 18808 | 18231 | 3.07% |

其中本体已评审生成仅小幅减少，说明把大段说明搬到reference不会自动消除这条路径的必要成本。以上是选定资源字节，不含工具schema、实际工件、宿主包装、历史或模型usage；不能换算为token/费用降幅，也不能证明前向生成质量已提升。

## 验证与限制

- Skills包15/15通过；入口资源测试扩大到locode/db/flow/ontology/api/page，检查新增资料及其中精确URI在包内存在且读取内容一致。
- Web真实资源路由7/7通过，新增资料经资源目录列出，并通过POST回读与canonical源逐字比较。
- 内容校验、10个Skills注册/分发校验通过；契约数量检查page113/gateway99/flow30通过（数量一致不代表所有字段语义验收）。
- 测试首先发现本体入口中的占位URI被误当可读取资源；已改为完整URI使用说明，未放宽资源检查。
- skill-creator的quick_validate未运行成功：本机Python缺少PyYAML。未安装全局依赖；现有仓库内容、frontmatter/manifest、包与真实资源读取检查成功，不把该缺口记成通过。
- 本批人工核对规则搬移；未调用真实模型、未运行五域业务端到端任务。独立前向评测、真实usage比较、其余4个技能及跨域语义配方仍待执行。
