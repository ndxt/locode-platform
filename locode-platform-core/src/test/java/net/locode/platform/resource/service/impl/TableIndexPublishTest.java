package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaPublishLogDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.utils.JdbcTableVerification;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;

class TableIndexPublishTest {
    private final TableStructManagerImpl manager = new TableStructManagerImpl();
    private final DataService database = Mockito.mock(DataService.class);
    private final TableStruct table = new TableStruct();

    TableIndexPublishTest() {
        manager.metaTableDao = Mockito.mock(MetaTableDao.class);
        manager.tableStructDao = Mockito.mock(TableStructDao.class);
        manager.metaDataCache = Mockito.mock(MetaDataCache.class);
        manager.metaDataManager = Mockito.mock(MetaDataManager.class);
        Mockito.when(database.getDBType()).thenReturn(DBType.MySql);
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

    private void existing(JSONObject physical) {
        MetaTable metadata = table.toTableInfo(DBType.MySql);
        Mockito.when(manager.metaTableDao.getMetaTableByName("test-resource", "sample")).thenReturn(metadata);
        Mockito.when(manager.metaTableDao.fetchObjectReferences(metadata)).thenReturn(metadata);
        Mockito.when(manager.metaDataManager.verifyRealTable("test-resource", "sample")).thenReturn(physical);
    }

    @Test
    void publishPreviewIncludesUniqueIndexAndEnforcesItInAnIsolatedDatabase() throws Exception {
        List<String> sql = manager.makePublishSqlList("draft-id");
        Assertions.assertEquals(1, sql.stream().filter(value -> value.startsWith("create unique index")).count());
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:publish_index;MODE=MySQL");
             var statement = connection.createStatement()) {
            for (String command : sql) statement.execute(command);
            statement.execute("insert into sample(id, code) values ('1','duplicate')");
            Assertions.assertThrows(SQLException.class,
                    () -> statement.execute("insert into sample(id, code) values ('2','duplicate')"));
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertEquals(List.of(), manager.makePublishSqlList("draft-id"));
            Mockito.verify(manager.metaDataManager).verifyRealTable("test-resource", "sample");
        }
    }

    @Test
    void existingTableAddsOnlyMissingIndexAndNeverDropsUnmentionedIndexes() throws Exception {
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:add_index;MODE=MySQL");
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
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:conflict_index");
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
    void existingTableRequiresFreshCompletePhysicalEvidence() {
        existing(null);
        Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
        existing(JSONObject.of("tableName", "sample", "unquotedIdentifierCase", "upper"));
        Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
    }

    @Test
    void noIndexesDoesNotIntroduceExtraPhysicalRead() {
        table.getMetadataJson().remove("indexes");
        Assertions.assertFalse(manager.makePublishSqlList("draft-id").isEmpty());
        Mockito.verifyNoInteractions(manager.metaDataManager);
    }

    @Test
    void preservesCompositeOrderAndRejectsDescendingFilteredOrIncompleteEvidence() throws Exception {
        table.getMetadataJson().put("indexes", JSONArray.of(index("pair_index", "NORMAL", "code", "id")));
        try (var connection = DriverManager.getConnection("jdbc:h2:mem:composite_index");
             var statement = connection.createStatement()) {
            statement.execute("create table sample(id varchar(32) primary key, code varchar(32))");
            existing(JdbcTableVerification.read(connection, "PUBLIC", "sample"));
            Assertions.assertEquals(List.of("create index pair_index on sample (code, id)"), manager.makePublishSqlList("draft-id"));
            statement.execute("create index pair_index on sample (code, id)");
            JSONObject physical = JdbcTableVerification.read(connection, "PUBLIC", "sample");
            existing(physical);
            Assertions.assertEquals(List.of(), manager.makePublishSqlList("draft-id"));
            JSONObject row = physical.getJSONArray("indexes").toJavaList(JSONObject.class).stream()
                    .filter(value -> "PAIR_INDEX".equals(value.getString("name"))).findFirst().orElseThrow();
            for (JSONObject change : List.of(JSONObject.of("direction", "D"),
                    JSONObject.of("filter", "id > 0"), JSONObject.of("columnName", "ID"),
                    JSONObject.of("sequence", 4), JSONObject.of("type", DatabaseMetaData.tableIndexHashed))) {
                JSONObject changed = JSONObject.parseObject(physical.toJSONString());
                JSONObject changedRow = changed.getJSONArray("indexes").toJavaList(JSONObject.class).stream()
                        .filter(value -> "PAIR_INDEX".equals(value.getString("name")) && value.getIntValue("sequence") == 1)
                        .findFirst().orElseThrow();
                changedRow.putAll(change);
                existing(changed);
                Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
            }
            row.remove("unique");
            existing(physical);
            Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
        }
    }

    @Test
    void indexDefinitionOnViewCannotBeSilentlyIgnored() {
        table.setTableType("V");
        Assertions.assertThrows(ObjectException.class, () -> manager.makePublishSqlList("draft-id"));
    }

    @Test
    void publicationDoesNotMarkSuccessOnStaleReadbackAndRetryReadsBeforeAnyDdl() throws Exception {
        String url = "jdbc:h2:mem:actual_index_publish;MODE=MySQL";
        try (var connection = DriverManager.getConnection(url, "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("create table sample(id varchar(32) primary key, code varchar(32))");
            JSONObject before = JdbcTableVerification.read(connection, "PUBLIC", "sample");
            existing(before);
            DataService realDatabase = new DataService() {
                @Override public String getClearPassword() { return ""; }
            };
            realDatabase.setServiceId("test-resource");
            realDatabase.setServiceUrl(url);
            realDatabase.setUsername("sa");
            Mockito.when(manager.metaDataCache.getDataService("test-resource")).thenReturn(realDatabase);
            manager.metaColumnDao = Mockito.mock(MetaColumnDao.class);
            manager.metaPublishLogDao = Mockito.mock(MetaPublishLogDao.class);
            table.setPublishStatus("W");
            UserInfo user = new UserInfo();
            user.setUserCode("test-user");
            Assertions.assertEquals(1, manager.publishTable(table, user).getCode());
            Assertions.assertEquals("W", table.getPublishStatus());
            Mockito.verify(manager.tableStructDao, Mockito.never()).mergeObject(table);
            statement.execute("insert into sample values ('1','same')");
            Assertions.assertThrows(SQLException.class, () -> statement.execute("insert into sample values ('2','same')"));
            JSONObject after = JdbcTableVerification.read(connection, "PUBLIC", "sample");
            existing(after);
            MetaTable metadata = manager.metaTableDao.getMetaTableByName("test-resource", "sample");
            Mockito.when(manager.metaTableDao.getMetaTableWithColumnsById("draft-id")).thenReturn(metadata);
            Assertions.assertEquals(2, manager.publishTable(table, user).getCode());
            Assertions.assertEquals("S", table.getPublishStatus());
            // Only the first call executed DDL. The second call independently reconciled it.
            Mockito.verify(manager.metaPublishLogDao, Mockito.times(1)).saveNewObject(Mockito.any());
            Mockito.verify(manager.metaDataManager, Mockito.times(3)).verifyRealTable("test-resource", "sample");
        }
    }
}
