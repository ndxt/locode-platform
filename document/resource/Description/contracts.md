# 数据资源与ER合同

所属领域：resource。当前契约，核对2026-11-03。

## 身份与来源

设计文件用docId/路径与workspace版本定位；共享草稿用真实tableId及draftFingerprint定位；物理资源用授权resourceId/serviceId选择。当前数据库ER模型及文档转换真源是 [types](../../../locode-www/packages/editor-plugins/database-er/src/types.ts)、[document转换](../../../locode-www/packages/editor-plugins/database-er/src/document.ts)。以V2资源/来源/列合同和完整tableDesignSource保存，不再使用ModuleInfo.tableDesignJson或旧T-node/polyline模块格式作为新生成规范。

关联数据库时自动创建空设计文件，名称采用数据库资源名并预置该资源；Files 单独新建表结构文件仅创建文件，不创建或关联数据库资源。两种创建均初始化真实的“默认分组”（文档内 ID `default`、order 10），界面首次打开默认选中它，表与关系均为空，不扫描全库、不创建共享草稿或元数据、不执行反向工程和 DDL。前端新文件与本地模板共用 Schema 的 `createEmptyTableDesignContent`。虚拟“全部表”（`__all__`）是本文件全部成员总览，不是物理全库或真实分组。恢复、打开已有文件不补造默认组，也不替换有效的分组选择。

已存在共享草稿或元数据时保留原身份。三层都不存在的孤立文件引用只读；“移除当前文件引用”只改布局，“显式创建共享草稿”成功后采用回读的新真实身份，不能伪造草稿ID。

Agent 建表前分别确定数据库资源与表结构设计文档。应用没有绑定数据库时先完成绑定；只有一个可自动采用，多个须由会话或计划明确指定，否则澄清。设计文档从应用全部有效原生 tableDesign 中选择：零份按原权限创建并保存一份空 V2 文档，一份自动采用，多份须明确指定；不能按数据库过滤或由 resourceId 推断 docId。单个 V2 文档允许包含多个数据库的表。

明确选择保留真实身份及来源，随原会话保存并在使用前重新校验；失效、越权或冲突不退回首项，切标签不覆盖它。零文档创建沿原生 artifact stage/commit、模块归属、版本和回执合同，提交事务原子核对缺席及版本；冲突重新列候选，未知只读原操作，不换 ID 重建。文档新建或保存均不创建共享表、元数据或物理表，也不产生发布或验收证据。

## 结构与发布

表/列/索引数据库标识符统一大写并同规则比较，标签、属性、默认值和表达式保留原值。十八种通用逻辑类型由 [database-field-type](../../../locode-www/packages/schema/types/database-field-type.ts)、代码FieldType及ER结构列合同维护；使用object、decimal和fileId的原大小写，不支持list或独立json/number类型。`identity`自动增长与主键独立；`decimal`映射NUMBER，逻辑fieldType与物理columnType分开。发布预览由后端产生，不在ER失败时拼假SQL。

草稿保存使用编辑起点expectedFingerprint；物理发布核对实时结构/索引/视图及预览指纹。已发布身份即使物理缺表、草稿回N也保持锁定；缺表先反向标W/N再按完整草稿重建。反向保留业务属性，表发布不重写关联集合；同库关联走独立入口。

批量发布遇到任意单表失败或待核实时保存结果并继续下一张已选表，不暂停整个批次，单表内部剩余 SQL 不继续执行；失败回执保留已执行与未完成语句，不推断已回滚。仅重试失败项须重新预览和确认，不重放成功表。结果未知仅限制该表重新执行，核对实际状态后再处理。界面展示与请求数据库、草稿身份匹配的服务器错误详情和尝试标识；普通网络异常不能伪装成明确失败。弹窗正文按视口滚动，错误详情可展开，底部操作保持可见。

数值比较使用目标方言的 DDL 投影：H2 的 DECIMAL 缺省精度与负 scale 按现有 DDL 生成规则比较，不改写来源草稿，也不转换 Oracle 默认值表达式。其它方言的有效负 scale 保留参与比较，不能由显示格式吞掉。联合主键顺序使用 JDBC `KEY_SEQ`，不能把元数据返回顺序、列名排序或列展示顺序当作联合主键顺序；显式修改主键仍按发布能力校验。

发布状态核验异常保留非成功状态与具体原因，通过现有核验结果的 `publishStatusCheckError` 显示；该字段不持久化、不增加列表逐表扫描。SQL 预览失败应说明表名、原始原因和尚未执行 SQL，不能统一隐藏为内部错误。只有真实发布核验通过才能标记已发布。点击发布窗口外部不会关闭窗口。

## 三方主状态

ER 主状态按现有 Draft↔Meta 比较、DB↔Meta 物理漂移和三层存在性集中派生：已一致、草稿新增、草稿有变更、库与元数据不一致、数据库表缺失、元数据缺失。画布、图例及操作面板复用同一结论；无草稿、引用失效与未核验为边界诊断，发布状态及待重建另列。

“已一致”仅承诺当前支持比对的表结构一致，不承诺全部业务配置全等。来源读取失败/不完整不能证明不存在或一致；文件引用不等于共享 Draft。主状态纠正仅使用已有读取，不增加扫描、刷新频率或成员/资源范围；后端同步与恢复合同保持。

完整口径见 [三方比对](schema-comparison.md)。

## 元数据与权限

生成/引用/校验/脱敏/展示行为见 [metadata-behavior](metadata-behavior.md)，派生Desc只在响应，不提交为物理code；版本/逻辑删除见 [table-flags](table-flags.md)。人员机构表达式是 [permission-expressions](permission-expressions.md) 的独立DSL，不走DDE VariableFormula。

字典目录和系统选择器以认证租户上下文读取，不接受用请求topUnit切换租户。字典配置真源为资源领域实体与代码，不消费旧ShenBi模板JSON。事务见 [transactions](transactions.md)。
