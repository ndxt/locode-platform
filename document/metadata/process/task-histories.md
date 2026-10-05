# 数据库表结构设计重构

包括后端和前端操作逻辑

## 后端重构
后端重构的重点为数据库反向工程。
现在的代码实现在：
locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaDataController.java 的 syncDatabaseMateData 接口 和 syncTablesMateData 接口中
逻辑实现在
locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaDataManagerImpl.java 类中。

现有的逻辑是： 根据数据库正式表结构 更新 f_meta_table、f_meta_column、F_TABLE_STRUCT ，保证了数据库（或者数据库中指定的表） 和 系统中的元数据 与 表结构设计的一致性。

重构目标是：将这个过程分为两步，

第一步 根据数据 表结构 只更新 f_meta_table、f_meta_column 保证数据库的表结构和元数据一致， 表结构设计 F_TABLE_STRUCT 不变，但是对比一下如果不一致就修改一下 发布状态（修改标记），元数据不存在的标记为 新建
这个接口可以复用现有的同步接口（说明更改为反向工程）


第二步， 分两种情况，需要添加一个接口来做：
1.  根据元数据 恢复 结构设计 F_TABLE_STRUCT， 选择这个，这两步就和原来的一步一致了。（现在没有应该这个接口，如果没有需要添加）
2.  选择发布，根据 表结构设计 F_TABLE_STRUCT 重构数据库的表结构，同时更新元数据表（这个现在应该有这个接口）

## 前端操作逻辑

### 拆分 同步操作为 反向工程 和 撤销变更
现在数据表结构设计页面上有三个按钮：
新建、同步、发布
更改为：
新建、反向工程、撤销变更、发布 四个按钮。

**反向工程** 有一个选择 可以对一个数据库进行全面反向工程，也可以只针对 当前试图中的全部 或者 选中的表进行反向工程

### 添加数据库显示与选择
对 tableDesign 文件进行扩展，需要能够在一个设计页面上同时展示（设计）来自多个数据的表。

### 添加批量操作
现有的发布操作，为批量操作，在他的右侧添加一个下拉框，再添加以下批量操作：

1. 更改表属性
批量更改表属性，对应的接口 
locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaDataController.java 中的  batchUpdateTableProps
这是针对元数据的操作
2. 更改字段属性
批量更改不同表中的相同名字字段的属性 对应的接口
   locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaDataController.java 中的  batchUpdateColumn
   这是针对元数据的操作
3. 添加表字段
批量给多个数据库中的多个表添加相同的字段，对应的接口
   locode-platform-core/src/main/java/net/locode/platform/resource/controller/TableDesignController.java 中的 batchCreateColumns
这是针对表结构设计（重构）的操作
4. 删除表字段
   批量删除多个数据库中的多个表中相同的字段，
这个需要在 locode-platform-core/src/main/java/net/locode/platform/resource/controller/TableDesignController.java 中添加 
```java
 @ApiOperation(value = "批量删除表的字段")
    @PutMapping(value = "/batchDeleteColumn")
    @WrapUpResponseBody
    public int batchDeleteTableColumns(@RequestBody String formJsonString) {
        JSONObject formJson = JSONObject.parseObject(formJsonString);
        JSONObject filter = formJson.getJSONObject("filter");
        if (filter == null) return 0;

        JSONObject props = formJson.getJSONObject("props");
        if (props == null || props.isEmpty()) return 0;
        String columnName = props.getString("columnName");
        if (StringUtils.isBlank(columnName)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "批量修改表的字段属性，必须指定字段名：columnName！");
        }
        List<PendingMetaTable> tables = metaTableManager.searchPendingMetaTable(filter, false);
        if (tables == null || tables.isEmpty()) return 0;
        for (PendingMetaTable metaTable : tables) {
            metaTableManager.deletePendingMetaColumn(metaTable, columnName);
        }
        return tables.size();
    }
```
提示需要国际化处理，代码可以参见 /Users/codefan/projects/centit/centit-metadata/database-design/src/main/java/com/centit/product/dbdesign/controller/MetaTableController.java 
中的 batchDeleteTableColumns 。
   这是针对表结构设计（重构）的操作

### 对数据库文件的操作
需要能够删除和添加数据库文件，现在绑定数据库资源自动创建数据库文件可以保留

net/locode/platform/resource/service/TableBaselineManager.java 这个类中的方法起到什么作用？ 


# 代码重构
先提交一下代码再做下面的重构
## 合并代码
将 locode-platform-core/src/main/java/net/locode/platform/resource/service/TableBaselineManager.java 中的防范
合并到  locode-platform-core/src/main/java/net/locode/platform/resource/service/TableBatchManager.java 类中

并按照现有的风格 将 实现和接口分量， 注入的对象 也按照现有的习惯命名，就是尽量和bean的名字一致。

## 迁移代码
将 locode-platform-core/src/main/java/net/locode/platform/resource/service/TablePublishAttemptManager.java
中的两个函数直接迁移到调用它的地方


# 物理表被删除的情况下操作流程

## 现状

现状是报错 物理表不存在，无法反向工程

VE_20260928_REQUEST
器材领用申请（VE_20260928评测）
TestOnt01:H2	物理结构有变化	物理表不存在，无法反向工程	—

operation_log
操作日志
TestOnt01:H2	物理结构有变化	物理表不存在，无法反向工程	—

shelf_location
货架层位
TestOnt01:H2	物理结构有变化	物理表不存在，无法反向工程

## 正确的处理步骤

1. 这种（物理表不存在）情况，反向工程时，将 元数据表 f_meta_table 的 table_state 设置为 'W' ,将 F_TABLE_STRUCT 的 PUBLISH_STATUS 设置为 新建 'N'
2. 在发布表对比时  makeAlterTableSqlList 要注意 MetaTable （pendingMetaTable）的 tableState 属性，如果是 'W' 在生成sql时等同于新建，但是在合并字段时 pendingMetaTable 对应的字段属性，表的其他的属性都是需要的。这样再次发布就可以创建这些丢失的表了。

根据这个方式修改对应的前后端代码

**--分割线--- 下面的功能还没有做 -----**

# Diff 和 反向工程
Diff 相关的逻辑 参加 document/metadata/Description/database-design-diff.md
分析一下 Diff 中的比较逻辑额 和 反向工程 中的比较逻辑 是否 一致， 需要保持一致性，从而简化逻辑，删除冗余代码？

# 重新整理一下数据表结构 设计页面上的各个按钮的作用

## 定义相关的对象
1. 数据库的元数据 databaseMetadata，这个可以用JdbcMetadata获取，这个是数据库的正式数据结构。
2. 元数据信息 MetaTable对象 f_meta_table 表和 f_meta_column 表，这个是 系统中操作数据库时使用的元数据，它除了表结构内容还有字段生成规则、校验规则等业务配置信息
3. 表结构设计信息 TableStruct 对象 F_TABLE_STRUCT 表，这个是数据库表结构设计的结构。
最终这三个对象中的数据应该是一致的。

## 表结构设计上方的操作说明

1. Diff操作，强制对“物理真实库 / 设计草稿 / 已发布元数据”三方做一次结构比对，刷新画布上每张表的状态结论。更新页面的状态
2. 反向工程，这个就是解决 数据库的元数据 和 元数据信息 不一致的问题的， 它根据 数据库的元数据 databaseMetadata 来更新 元数据信息MetaTable ，让它们保持一致，有一个特别的情况，就是 数据库中的表丢失了（删除了，或者没有建）这是不是删除元数据信息MetaTable 中的数据而是标记一个状态 table_state='W'
3. 发布表结构，对比 表结构设计信息 TableStruct 和 元数据信息 MetaTable 差别，通过DDL 是的三者统一，发布前 数据库的元数据 和 元数据信息 应该是一致的，否则会报错。
4. 撤销操作， 这是 通过 用元数据信息 MetaTable 更新 表结构设计信息 TableStruct 使得三者统一
5. 反向工程还有一个 特殊的情况，就是不是正对设计页面上分组来做的，是针对某一个选中的数据库来做的，可以理解为 将数据库中已经存在的表 添加到当前分组中。
6. 现在的添加数据库表是 ，应该是将 TableStruct 中存在的表添加到 当前分组中，因为一个表可以在多个分组中。标准 数据库（F_TABLE_STRUCT）中的内容应该只有一份。 diff应该是检查它们和 数据库文档中是否一致。
7. 批量操作，主要分两种 批量设计表结构 包括批量添加字段 和批量删除字段  另一种是 批量修改表的属性，比如 批量设置乐观锁版本控制字段 和 逻辑删除标记等


# 反向工程增强
现在我们需要澄清一下几个问题：

1. 现在反向工程默尔的是 对当前数据库文档，当前分组中显示的所有的表 进行反向工程对吗？
2. 需要注意的是，当前分组中的表 可能来自不同的数据库（当应用关联的数据库资源多余一个的时候会出现这样的情况），这种情况 前后端是否也做了正确的处理？
3. 在反向工程中需要添加一个 按 数据库 反向工程，（前面1中现有的情况可以看作为按分组反向工程），按数据库反向工程一般用于一个空分组（但是不做硬性限制），这个功能现在是不是没有？
4. 添加按数据库反向工程的前端操作。 重构前端反向工程对话框页面； 添加按数据库反向工程的方式，这是 待反向工程的的表 就不是当前分组 的表了，而是实时的从选择的数据库（从应用关联的数据库资源列表中选择）中通过jdbcMetadata获取。
5. 对 4 中的列表中 选中的表 进行反向工程，并将这些表 添加到当前分组中。如果数据库的元数据已经和真实数据一致，那就仅仅是把表 信息关联到当前的分组中。（一个表是可以关联到多个分组的）。


注：
locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaDataController.java 中的 listDatabaseTablesMetadata 可以获取 数据库 中的表的列表
locode-platform-core/src/main/java/net/locode/platform/application/controller/ApplicationController.java 中的 listApplicationDataServices 可以获取应用关联的资源 serviceType=D 可以过滤关系数据库类别的资源

# 属性编辑 与 发布关联关系

一、 在下方的  表结构、数据、DDL 的 面板中 的 最前面添加一个属性 tab ，可以编辑  表的属性 和 连线的属性。
表的属性包括（f_meta_table）：
所属数据库（这个不可编辑）
表名 （只有 新建 N 状态可以编辑）
中文名
逻辑删除标识
更新版本标识
全文检索
操作日志
描述
其中：
逻辑删除标识  和 更新版本标识 的格式参见  document/metadata/Description/meta-table-delete-tag-and-version-field.md

连线的属性（f_meta_relation）：
连线分两种，一种是 同数据库，另外一种的不同数据库，用两种线条风格暂时，同数据库的用实线， 不同数据库的连线用虚线
连线的属性包括：
关联名称 
关联明细列表

编辑的时候不写入 f_meta_relation 表，仅仅写在数据库文档中，格式可以参加 MetaRelation对象的 relationDetail 字段

二、 连线发布 
和 表一样 也要有一个 属性编辑面板，可以同样放到下方
发布页面上，添加 发布连接信息， 列表中显示所有的 实线（同数据库表）的 关联名称，发布就是 将相关信息 写入到 f_meta_relation 表中；
这儿要注意避免保存重复关联信息


# 测试用例
1. 测试正常 新建表格， 发布表格
2. 测试在 业务数据库中 直接 新建表格，然后 反向工程
3. 测试 在业务数据库中 删除 表格，然后调用 Diff, 调用反向工程
4. 测试 在业务数据库中 手动 添加字段、删除字段，然后 Diff 和 反向工程 

5. 增加 在一个分组中 有多个数据库的表， 同时发布 和 反向工程
6. 增加 在多个分组中 同时关联 相同的表， 两边同时会编辑的情况测试
7. 添加 在多个数据库文件中  同时 关联 多个表的测试
8. 多上面的多种情况 组合 进行测试， 内容包括，多个文件 多个分组 多个数据库 手动在数据库中 删除表， 删除或者变更表的字段类型，添加表字段等等 组合情况测试
