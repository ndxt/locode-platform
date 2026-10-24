# 数据资源与ER合同

所属领域：resource。当前契约，核对2026-10-24。

## 身份与来源

设计文件用docId/路径与workspace版本定位；共享草稿用真实tableId及draftFingerprint定位；物理资源用授权resourceId/serviceId选择。当前数据库ER模型及文档转换真源是 [types](../../../locode-www/packages/editor-plugins/database-er/src/types.ts)、[document转换](../../../locode-www/packages/editor-plugins/database-er/src/document.ts)。以V2资源/来源/列合同和完整tableDesignSource保存，不再使用ModuleInfo.tableDesignJson或旧T-node/polyline模块格式作为新生成规范。

已存在共享草稿或元数据时保留原身份。三层都不存在的孤立文件引用只读；“移除当前文件引用”只改布局，“显式创建共享草稿”成功后采用回读的新真实身份，不能伪造草稿ID。

Agent 建表前分别确定数据库资源与表结构设计文档。应用没有绑定数据库时先完成绑定；只有一个可自动采用，多个须由会话或计划明确指定，否则澄清。设计文档从应用全部有效原生 tableDesign 中选择：零份按原权限创建并保存一份空 V2 文档，一份自动采用，多份须明确指定；不能按数据库过滤或由 resourceId 推断 docId。单个 V2 文档允许包含多个数据库的表。

明确选择保留真实身份及来源，随原会话保存并在使用前重新校验；失效、越权或冲突不退回首项，切标签不覆盖它。零文档创建沿原生 artifact stage/commit、模块归属、版本和回执合同，提交事务原子核对缺席及版本；冲突重新列候选，未知只读原操作，不换 ID 重建。文档新建或保存均不创建共享表、元数据或物理表，也不产生发布或验收证据。

## 结构与发布

表/列/索引数据库标识符统一大写并同规则比较，标签、属性、默认值和表达式保留原值。十八种通用逻辑类型由 [database-field-type](../../../locode-www/packages/schema/types/database-field-type.ts)、代码FieldType及ER结构列合同维护；使用object、decimal和fileId的原大小写，不支持list或独立json/number类型。`identity`自动增长与主键独立；`decimal`映射NUMBER，逻辑fieldType与物理columnType分开。发布预览由后端产生，不在ER失败时拼假SQL。

草稿保存使用编辑起点expectedFingerprint；物理发布核对实时结构/索引/视图及预览指纹。已发布身份即使物理缺表、草稿回N也保持锁定；缺表先反向标W/N再按完整草稿重建。反向保留业务属性，表发布不重写关联集合；同库关联走独立入口。

## 三方主状态

ER 主状态按现有 Draft↔Meta 比较、DB↔Meta 物理漂移和三层存在性集中派生：已一致、草稿新增、草稿有变更、库与元数据不一致、数据库表缺失、元数据缺失。画布、图例及操作面板复用同一结论；无草稿、引用失效与未核验为边界诊断，发布状态及待重建另列。

“已一致”仅承诺当前支持比对的表结构一致，不承诺全部业务配置全等。来源读取失败/不完整不能证明不存在或一致；文件引用不等于共享 Draft。主状态纠正仅使用已有读取，不增加扫描、刷新频率或成员/资源范围；后端同步与恢复合同保持。

完整口径见 [三方比对](schema-comparison.md)。

## 元数据与权限

生成/引用/校验/脱敏/展示行为见 [metadata-behavior](metadata-behavior.md)，派生Desc只在响应，不提交为物理code；版本/逻辑删除见 [table-flags](table-flags.md)。人员机构表达式是 [permission-expressions](permission-expressions.md) 的独立DSL，不走DDE VariableFormula。

字典目录和系统选择器以认证租户上下文读取，不接受用请求topUnit切换租户。字典配置真源为资源领域实体与代码，不消费旧ShenBi模板JSON。事务见 [transactions](transactions.md)。
