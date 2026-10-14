# 数据资源开发

修改ER先读database-er README/types/document及compare，再检查Shell database-resources/database-resource-host和后端TableStructManagerImpl。不要在画布建立第二套类型/默认值/状态判据。

结构列变化、元数据行为变化、文件布局变化分别使用其现行入口；共享草稿CAS与文件workspace CAS都要保存起点，不在提交前刷新版本掩盖过期编辑。表发布只发布选定结构，反向/撤销/缺表重建和关联发布分别维护作用范围。

类型投影与JDBC方言来自centit-persistence/centit-database，Locode保留业务fieldType而非复制方言映射。发布后只读回验失败提示“已执行、回读失败”，先观察恢复，不重放DDL。

新增字典/生成/引用类型须同步后端、schema组件合同、ER属性、Gateway元数据与Skills；现有表达式/组件代码是真源，文档示例不作为服务运行输入。
