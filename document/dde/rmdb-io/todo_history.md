# 交叉验证
项目目录：
locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data
下的：
- MetadataQueryOperation.java
- MetadataUpdateOperation.java
- QuerySqlOperation.java
- WriteSqlOperation.java
- RunSqlOperation.java
是locode平台（document/ai-prompt/model-design/architecture.md）的DDE引擎的核心组件。这几个组件在经历了：
1. 数据治理能力增强改造（ document/dde/improve/data-governance-operators-plan.md）
2. 数据中台（集成）能力改造（ document/dde/DataMiddlePlatform 目录中的文档）
3. 数据范围权限的改造（ document/dde/data-scope-power 目录中的文档）
等多次改造后，代码可能已经出现了 混乱、偏移、冗余 等等问题。

现在的任务是：
1. 根据上述文件的目标，逐个分析这几个组件（算子）的实现代码，发现已有或者潜在的问题，或者代码不规范的地方。
2. 对上述问题进行逐项修改
3. 用已有的测试用例或者新建测试用例，保证修改后功能不减弱
