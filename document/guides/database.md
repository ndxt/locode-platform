# 设计和发布数据库表

所属领域：guides。范围：ER与元数据任务。状态：当前指南。更新日期与代码核验：2026-10-14。
规范：[resource](../resource/README.md)。代码真源：[ER插件](../../locode-www/packages/editor-plugins/database-er)、[表合同](../../locode-www/packages/schema/types)。

1. 在已有应用选择绑定的数据库资源，读取草稿、元数据和实际物理结构；逆向扫描结果需要核对当前库和授权范围。
2. 设计表/列/主键/索引/关联；表、模块、资源及文件身份分别记录。展示节点的位置/连线不代替业务表字段或关系定义。
3. 对照元数据和物理结构检查差异，预览真实目标数据库的DDL；不要将旧tableDesignJson手写示例当作当前完整合同。
4. 保存并独立回读草稿，核验表/列/索引/关系与意图一致；再按授权发布。发布/物理同步和只同步metadata是不同操作，执行前明确目标模式与数据影响。
5. 用Gateway元数据查询或已授权只读SQL验证实际结构与类型，必要时再验证约束和关系，不能以画布保存通过判定物理建表成功。

MetaTable/MetaColumn/MetaRelation服务于运行数据模型，TableStruct/draft服务于设计和发布，物理表是外部实际状态。索引、关系和元数据同步字段详情以resource/contracts和代码normalizer为准。物理库隔离与逻辑租户隔离需分别说明；表中topUnit字段存在不自动形成权限过滤。

使用AI时先给资源ID、当前结构、业务对象/字段/约束、是否仅预览及发布范围；生成后校验并回读，不把模型的“完成”文字当作DDL回执。需要本体时先阅读 [ontology](../ontology/README.md)，草稿与本体绑定保持真实身份。
