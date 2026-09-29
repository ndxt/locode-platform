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
