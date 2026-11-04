package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.dao.MetaPublishLogDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import com.centit.support.database.metadata.JdbcTableVerification;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;

class TableIndexPublishTest {
    private final TableStructManagerImpl manager = new TableStructManagerImpl();
    private final DataService database = Mockito.mock(DataService.class);
    private final TableStruct table = new TableStruct();
    /** 索引证据由 TableBatchManagerImpl 直连读取，指向各测试自己的 H2 库。 */
    private String physicalUrl;
    /** 连接池按 databaseCode 复用：各测试用独立代码，避免跨库串池。 */
    private String poolCode = "test-resource";

    TableIndexPublishTest() {
        manager.metaTableDao = Mockito.mock(MetaTableDao.class);
        manager.tableStructDao = Mockito.mock(TableStructDao.class);
        manager.metaDataCache = Mockito.mock(MetaDataCache.class);
        manager.metaDataManager = Mockito.mock(MetaDataManager.class);
        TableBatchManagerImpl batchManager = new TableBatchManagerImpl();
        ReflectionTestUtils.setField(batchManager, "metaTableDao", manager.metaTableDao);
        ReflectionTestUtils.setField(batchManager, "metaDataCache", manager.metaDataCache);
        manager.tableBatchManager = batchManager;
        Mockito.when(database.getDBType()).thenReturn(DBType.MySql);
        Mockito.when(database.getServiceId()).thenReturn("test-resource");
        Mockito.when(database.getDatabaseCode()).thenAnswer(invocation -> poolCode);
        Mockito.when(database.getServiceUrl()).thenAnswer(invocation -> physicalUrl);
        Mockito.when(database.getDatabaseUrl()).thenAnswer(invocation -> physicalUrl);
        Mockito.when(database.getUsername()).thenReturn("sa");
        Mockito.when(database.getClearPassword()).thenReturn("");
        Mockito.when(manager.metaDataCache.getDataService("test-resource")).thenReturn(database);
        table.setTableId("draft-id");
        table.setServiceId("test-resource");
        table.setTableName("sample");
        table.setMetadataJson(JSONObject.of("columns", JSONArray.of(
                JSONObject.of("columnName", "id", "fieldType", FieldType.STRING, "maxLength", 32,
                        "primaryKey", true, "mandatory", true),
                JSONObject.of("columnName", "code", "fieldType", FieldType.STRING, "maxLength", 32)),
                "indexes", JSONArray.of(index("uq_sample_code", "UNIQUE", "code"))));
        Mockito.when(manager.tableStructDao.getObjectById("draft-id")).thenReturn(table);
    }

    private static JSONObject index(String name, String type, String... fields) {
        return JSONObject.of("indexName", name, "indexType", type, "indexFields", JSONArray.of((Object[]) fields));
    }

    @AfterEach
    void closePhysicalPool() {
        AbstractDBConnectPools.delDataSource(database);
    }

    private void existing(JSONObject physical) {
        MetaTable metadata = table.toTableInfo(DBType.MySql);
        // 发布会把草稿标识符归一为大写：库侧查找按不区分大小写模拟。
        Mockito.when(manager.metaTableDao.getMetaTableByName(Mockito.eq("test-resource"), Mockito.anyString()))
                .thenReturn(metadata);
        Mockito.when(manager.metaTableDao.fetchObjectReferences(metadata)).thenReturn(metadata);
        Mockito.when(manager.metaDataManager.verifyRealTable(Mockito.eq("test-resource"), Mockito.anyString()))
                .thenReturn(physical);
    }

    @Test
    void publishPreviewIncludesUniqueIndexAndEnforcesItInAnIsolatedDatabase() throws Exception {
        List<String> sql = manager.makePublishSqlList("draft-id");
        Assertions.assertEquals(1, sql.stream().filter(value -> value.startsWith("create unique index")).count());
        physicalUrl = "jdbc:h2:mem:publish_index;MODE=MySQL";
        poolCode = "test-publish-index";
        try (var connection = DriverManager.getConnection(physicalUrl, "sa", "");
             var statement = connection.createStatement()) {
            for (String command : sql) statement.execute(command);
            statement.execute("insert into sample(id, code) values ('1','duplicate')");
            Assertions.assertThrows(SQLException.class,
                    () -> statement.execute("insert into sample(id, code) values ('2','duplicate')"));
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertEquals(List.of(), manager.makePublishSqlList("draft-id"));
        }
    }

    @Test
    void existingTableAddsOnlyMissingIndexAndNeverDropsUnmentionedIndexes() throws Exception {
        physicalUrl = "jdbc:h2:mem:add_index;MODE=MySQL";
        poolCode = "test-add-index";
        try (var connection = DriverManager.getConnection(physicalUrl, "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("create table sample(id varchar(32) primary key, code varchar(32))");
            statement.execute("create index keep_me on sample(id)");
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            List<String> sql = manager.makePublishSqlList("draft-id");
            Assertions.assertEquals(List.of("create unique index uq_sample_code on sample (code)"), sql);
            statement.execute(sql.get(0));
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertEquals(List.of(), manager.makePublishSqlList("draft-id"));
        }
    }

    @Test
    void conflictingIndexIsRejectedInsteadOfSilentlyPassingOrDroppingIt() throws Exception {
        physicalUrl = "jdbc:h2:mem:conflict_index";
        poolCode = "test-conflict-index";
        try (var connection = DriverManager.getConnection(physicalUrl, "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("create table sample(id varchar(32) primary key, code varchar(32))");
            statement.execute("create index uq_sample_code on sample(code)");
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
        }
    }

    @Test
    void rejectsInvalidUnsupportedDuplicateAndUnknownColumnDefinitions() {
        for (JSONArray definitions : List.of(
                JSONArray.of(index("bad;drop", "UNIQUE", "code")),
                JSONArray.of(index("uq", "FULLTEXT", "code")),
                JSONArray.of(index("uq", "UNIQUE", "missing")),
                JSONArray.of(index("uq", "UNIQUE", "code", "CODE")),
                JSONArray.of(index("uq", "UNIQUE", "code"), index("UQ", "NORMAL", "id")),
                JSONArray.of(JSONObject.of("indexName", "uq", "indexType", "UNIQUE",
                        "indexFields", JSONArray.of("code"), "filter", "id > 0")),
                JSONArray.of(JSONObject.of("indexName", "uq", "indexType", "UNIQUE",
                        "indexFields", JSONArray.of("code"), "indexComment", 123)),
                JSONArray.of("not-an-index"))) {
            table.getMetadataJson().put("indexes", definitions);
            Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"), definitions.toJSONString());
        }
    }

    @Test
    void confirmedMissingTableRebuildIncludesDraftIndexes() {
        // 真正确认缺表后重建完整表与草稿索引，不能只把缺表当作"无索引"而遗漏建表。
        physicalUrl = "jdbc:h2:mem:evidence_missing;MODE=MySQL";
        poolCode = "test-evidence-missing";
        existing(null);
        List<String> sql = manager.makePublishSqlList("draft-id");
        Assertions.assertEquals(2, sql.size());
        Assertions.assertTrue(sql.get(0).startsWith("create table sample"));
        Assertions.assertEquals("create unique index uq_sample_code on sample (code)", sql.get(1));
    }

    @Test
    void noIndexesDoesNotIntroduceExtraPhysicalRead() {
        table.getMetadataJson().remove("indexes");
        Assertions.assertFalse(manager.makePublishSqlList("draft-id").isEmpty());
        Mockito.verifyNoInteractions(manager.metaDataManager);
    }

    @Test
    void preservesCompositeOrderAndRejectsUnsupportedDescendingIndex() throws Exception {
        table.getMetadataJson().put("indexes", JSONArray.of(index("pair_index", "NORMAL", "code", "id")));
        physicalUrl = "jdbc:h2:mem:composite_index";
        poolCode = "test-composite-index";
        try (var connection = DriverManager.getConnection(physicalUrl, "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("create table sample(id varchar(32) primary key, code varchar(32))");
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertEquals(List.of("create index pair_index on sample (code, id)"), manager.makePublishSqlList("draft-id"));
            statement.execute("create index pair_index on sample (code, id)");
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertEquals(List.of(), manager.makePublishSqlList("draft-id"));
            // 证据由服务端直读：同名索引物理为降序而声明为升序时必须显式拒绝，不得静默通过。
            table.getMetadataJson().put("indexes", JSONArray.of(index("ix_desc", "NORMAL", "code")));
            statement.execute("create index ix_desc on sample(code desc)");
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
        }
    }

    @Test
    void indexDefinitionOnViewCannotBeSilentlyIgnored() {
        table.setTableType("V");
        Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
    }

    @Test
    void publicationExecutesDdlOnceAndStaleReadbackNeverMarksSuccess() throws Exception {
        String url = "jdbc:h2:mem:actual_index_publish;MODE=MySQL";
        physicalUrl = url;
        poolCode = "test-actual-publish";
        try (var connection = DriverManager.getConnection(url, "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("create table sample(id varchar(32) primary key, code varchar(32))");
            JSONObject before = JdbcTableVerification.read(connection, "PUBLIC", "sample");
            existing(before);
            MetaTable metadata = manager.metaTableDao.getMetaTableByName("test-resource", "sample");
            Mockito.when(manager.metaTableDao.getObjectWithReferences(metadata.getTableId())).thenReturn(metadata);
            MetaDataManagerImpl physicalReader = new MetaDataManagerImpl();
            ReflectionTestUtils.setField(physicalReader, "metaDataCache", manager.metaDataCache);
            Mockito.when(manager.metaDataManager.getRealTableWithColumns(Mockito.eq("test-resource"), Mockito.anyString()))
                    .thenAnswer(invocation -> physicalReader.getRealTableWithColumns("test-resource", invocation.getArgument(1)));
            DataService realDatabase = new DataService() {
                @Override public String getClearPassword() { return ""; }
                @Override public DBType getDBType() { return DBType.MySql; }
            };
            realDatabase.setServiceId("test-resource");
            realDatabase.setServiceUrl(url);
            realDatabase.setUsername("sa");
            Mockito.when(manager.metaDataCache.getDataService("test-resource")).thenReturn(realDatabase);
            // 发布回执走真实独立事务：同指纹重放由回执拒绝，不依赖内存状态。
            var platform = new org.springframework.jdbc.datasource.DriverManagerDataSource(
                    "jdbc:h2:mem:publish_platform_" + java.util.UUID.randomUUID() + ";DB_CLOSE_DELAY=-1", "sa", "");
            var platformJdbc = new org.springframework.jdbc.core.JdbcTemplate(platform);
            platformJdbc.execute(
                    "create table f_table_publish_log(publish_ID varchar(64) primary key,service_id varchar(64),"
                            + "Table_ID varchar(64),change_Script clob,publish_comment clob,publisher varchar(64),"
                            + "publish_time timestamp)");
            var publishLogDao = new MetaPublishLogDao();
            publishLogDao.setDataSource(platform);
            ReflectionTestUtils.setField(manager, "metaPublishLogDao", publishLogDao);
            ReflectionTestUtils.setField(manager, "transactionManager",
                    new org.springframework.jdbc.datasource.DataSourceTransactionManager(platform));
            table.setPublishStatus("W");
            UserInfo user = new UserInfo();
            user.setUserCode("test-user");
            // 第一次发布：DDL 真实执行，但索引回读证据陈旧（无 uq_sample_code）——不得标记成功。
            Assertions.assertEquals(1, manager.publishTable(table, user).getCode());
            Assertions.assertEquals("W", table.getPublishStatus());
            Mockito.verify(manager.tableStructDao, Mockito.never()).mergeObject(table);
            statement.execute("insert into sample values ('1','same')");
            Assertions.assertThrows(SQLException.class, () -> statement.execute("insert into sample values ('2','same')"));
            // 索引已真实建成，重新预览的物理指纹改变；陈旧回读仍不得标记成功，也不得再次执行 DDL。
            var retry = manager.publishTable(table, user);
            Assertions.assertEquals(1, retry.getCode());
            Assertions.assertEquals("W", table.getPublishStatus());
            Assertions.assertEquals(2, platformJdbc.queryForObject(
                    "select count(*) from f_table_publish_log", Integer.class));
        }
    }
}
