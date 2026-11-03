package net.locode.platform.resource.service.impl;

import com.centit.support.database.metadata.JdbcMetadata;
import com.centit.support.database.metadata.SimpleTableInfo;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.Mockito.*;

class MetaDataManagerH2MetadataTest {

    @Test
    void physicalDetailsUseTheExactResolvedIdentityForPatternNamesViewsAndMissingTargets() throws Exception {
        DataService resource = new DataService();
        resource.setServiceId("h2_exact_details:H2");
        resource.setServiceUrl("jdbc:h2:mem:exact_details;DB_CLOSE_DELAY=-1");
        resource.setUsername("sa");
        resource.setPassword("");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(resource.getServiceId())).thenReturn(resource);
        MetaDataManagerImpl manager = new MetaDataManagerImpl();
        ReflectionTestUtils.setField(manager, "metaDataCache", cache);
        try (Connection connection = DriverManager.getConnection(resource.getServiceUrl(), "sa", "");
             Statement statement = connection.createStatement()) {
            statement.execute("create table \"BASE_%\" (ID bigint primary key, TITLE varchar(40))");
            statement.execute("create unique index IX_BASE_TITLE on \"BASE_%\"(TITLE)");
            statement.execute("create view \"VIEW_%\" as select ID from \"BASE_%\"");
            statement.execute("create table VIEW_XX (DECOY varchar(20))");
            statement.execute("create table ABSENT_XX (DECOY varchar(20))");
            var table = manager.getRealTableDetails(resource.getServiceId(), "base_%");
            assertEquals("BASE_%", table.getString("tableName"));
            assertEquals("T", table.getString("tableType"));
            assertEquals(2, table.getJSONArray("columns").size());
            assertEquals(1, table.getJSONArray("primaryKeys").size());
            assertEquals(1, table.getJSONArray("indexes").size());
            var view = manager.getRealTableDetails(resource.getServiceId(), "view_%");
            assertEquals("VIEW_%", view.getString("tableName"));
            assertEquals("V", view.getString("tableType"));
            assertEquals(1, view.getJSONArray("columns").size());
            org.junit.jupiter.api.Assertions.assertFalse(view.getString("viewSql").isBlank());
            org.junit.jupiter.api.Assertions.assertTrue(view.getJSONArray("indexes").isEmpty());
            org.junit.jupiter.api.Assertions.assertNull(manager.getRealTableDetails(resource.getServiceId(), "ABSENT_%"));
        } finally {
            AbstractDBConnectPools.delDataSource(resource);
        }
    }

    @Test
    void selectedPhysicalReadsUseExactPatternsAndRejectAmbiguousCaseWithoutListingTheDatabase() throws Exception {
        DataService resource = new DataService();
        resource.setServiceId("selected_metadata:H2");
        resource.setServiceUrl("jdbc:h2:mem:selected_metadata;DB_CLOSE_DELAY=-1");
        resource.setUsername("sa");
        resource.setPassword("");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(resource.getServiceId())).thenReturn(resource);
        MetaDataManagerImpl manager = new MetaDataManagerImpl();
        ReflectionTestUtils.setField(manager, "metaDataCache", cache);
        try (Connection nativeConnection = DriverManager.getConnection(resource.getServiceUrl(), "sa", "");
             Statement statement = nativeConnection.createStatement()) {
            statement.execute("create table \"SELECTED_%\" (ID bigint primary key)");
            statement.execute("create table SELECTED_OTHER (DECOY varchar(20))");
            statement.execute("create table MIXED (ID bigint primary key)");
            statement.execute("create table \"mixed\" (ID bigint primary key)");
            DatabaseMetaData metadata = mock(DatabaseMetaData.class,
                    org.mockito.AdditionalAnswers.delegatesTo(nativeConnection.getMetaData()));
            doAnswer(call -> {
                org.junit.jupiter.api.Assertions.assertNotNull(call.getArgument(2),
                        "Selected reads must not enumerate every physical object");
                return nativeConnection.getMetaData().getTables(call.getArgument(0), call.getArgument(1),
                        call.getArgument(2), call.getArgument(3));
            }).when(metadata).getTables(any(), any(), any(), any());
            Connection connection = mock(Connection.class, org.mockito.AdditionalAnswers.delegatesTo(nativeConnection));
            when(connection.getMetaData()).thenReturn(metadata);
            doNothing().when(connection).close();
            try (var pools = mockStatic(AbstractDBConnectPools.class)) {
                pools.when(() -> AbstractDBConnectPools.getDbcpConnect(resource)).thenReturn(connection);
                SimpleTableInfo table = manager.getRealTableWithColumns(resource.getServiceId(), "selected_%");
                assertEquals("SELECTED_%", table.getTableName());
                assertEquals(1, table.getColumns().size());
                org.junit.jupiter.api.Assertions.assertNull(manager.getRealTableWithColumns(resource.getServiceId(), "ABSENT"));
                org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class,
                        () -> manager.getRealTableWithColumns(resource.getServiceId(), "mixed"));
                doThrow(new java.sql.SQLException("metadata unavailable"))
                        .when(metadata).getTables(any(), any(), any(), any());
                org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class,
                        () -> manager.getRealTableWithColumns(resource.getServiceId(), "ABSENT"));
            }
        }
    }

    @Test
    void readsPhysicalTablesFromTheSameResolvedResourceAsPublishing() throws Exception {
        DataService persisted = new DataService();
        persisted.setServiceId("h2_metadata_location:H2");
        persisted.setServiceUrl("jdbc:h2:mem:metadata_old_location;DB_CLOSE_DELAY=-1");
        persisted.setUsername("sa");
        persisted.setPassword("");
        DataService runtime = new DataService();
        runtime.setServiceId(persisted.getServiceId());
        runtime.setServiceUrl("jdbc:h2:mem:metadata_runtime_location;DB_CLOSE_DELAY=-1");
        runtime.setUsername("sa");
        runtime.setPassword("");
        try (Connection connection = DriverManager.getConnection(runtime.getServiceUrl(), "sa", "");
             Statement statement = connection.createStatement()) {
            statement.execute("create table RUNTIME_PUBLISHED (ID bigint primary key)");
        }
        DataServiceDao dao = mock(DataServiceDao.class);
        when(dao.getDataServiceById(persisted.getServiceId())).thenReturn(persisted);
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(runtime.getServiceId())).thenReturn(runtime);
        MetaDataManagerImpl manager = new MetaDataManagerImpl();
        ReflectionTestUtils.setField(manager, "dataServiceDao", dao);
        ReflectionTestUtils.setField(manager, "metaDataCache", cache);
        try {
            SimpleTableInfo table = manager.getRealTableWithColumns(
                runtime.getServiceId(), "RUNTIME_PUBLISHED");
            assertNotNull(table, "物理元数据必须读取发布所使用的运行时数据库");
            assertNotNull(table.findFieldByColumn("ID"));
            var evidence = manager.verifyRealTable(runtime.getServiceId(), "runtime_published");
            assertEquals("jdbc-verification", evidence.getString("source"));
            assertEquals("RUNTIME_PUBLISHED", evidence.getString("tableName"));
            assertEquals("runtime_published", evidence.getString("requestedTableName"));
            assertEquals("ID", evidence.getJSONArray("columns").getJSONObject(0).getString("columnName"));
            assertEquals(1, evidence.getJSONArray("primaryKeys").size());
        } finally {
            AbstractDBConnectPools.delDataSource(runtime);
        }
    }

    @Test
    void readsH2BaseTablesWithoutDuplicatesAndFiltersRequestedColumns() throws Exception {
        DataService resource = new DataService();
        resource.setServiceId("h2_metadata_tables:H2");
        resource.setServiceUrl("jdbc:h2:mem:locode_h2_metadata;DB_CLOSE_DELAY=-1");
        resource.setUsername("sa");
        resource.setPassword("");
        MetaDataCache cache = mock(MetaDataCache.class);
        when(cache.getDataService(resource.getServiceId())).thenReturn(resource);
        MetaTableDao tablesDao = mock(MetaTableDao.class);
        when(tablesDao.listObjectsByProperties(Map.of("serviceId", resource.getServiceId())))
                .thenReturn(List.of());
        MetaDataManagerImpl manager = new MetaDataManagerImpl();
        ReflectionTestUtils.setField(manager, "metaDataCache", cache);
        ReflectionTestUtils.setField(manager, "metaTableDao", tablesDao);
        try (Connection connection = DriverManager.getConnection(
                resource.getServiceUrl(), "sa", "");
             Statement statement = connection.createStatement()) {
            statement.execute("create table TODO_MEETING "
                    + "(MEETING_ID bigint primary key, MEETING_NAME varchar(20) not null)");
            statement.execute("create table OUT_OF_SCOPE (ID bigint primary key)");

            JdbcMetadata jdbcMetadata = new JdbcMetadata();
            jdbcMetadata.setDBConfig(connection);
            List<SimpleTableInfo> tables = jdbcMetadata.listTables(
                    true, new String[]{"TODO_MEETING"});

            assertEquals(1, tables.size());
            SimpleTableInfo table = tables.get(0);
            assertEquals("TODO_MEETING", table.getTableName());
            assertEquals("T", table.getTableType());
            assertNotNull(table.getColumns());
            assertEquals(2, table.getColumns().size());
            assertNotNull(table.findFieldByColumn("MEETING_ID"));
            assertNotNull(table.findFieldByColumn("MEETING_NAME"));
            List<SimpleTableInfo> allTables = manager.listRealTablesWithoutColumn(resource.getServiceId());
            assertEquals(List.of("OUT_OF_SCOPE", "TODO_MEETING"), allTables.stream()
                    .map(SimpleTableInfo::getTableName).sorted().toList());
            List<SimpleTableInfo> scoped = ReflectionTestUtils.invokeMethod(manager,
                    "getJdbcMetadata", resource.getServiceId(), true,
                    new String[]{"todo_meeting", "TODO_MEETING", "NOT_PRESENT"});
            assertNotNull(scoped);
            assertEquals(List.of("TODO_MEETING"), scoped.stream().map(SimpleTableInfo::getTableName).toList());
            assertEquals(2, scoped.get(0).getColumns().size());
            SimpleTableInfo selected = manager.getRealTableWithColumns(resource.getServiceId(), "TODO_MEETING");
            assertNotNull(selected);
            assertEquals("TODO_MEETING", selected.getTableName());
            assertEquals("T", selected.getTableType());
            assertEquals(2, selected.getColumns().size());
            assertNotNull(selected.findFieldByColumn("MEETING_ID"));
            assertNotNull(selected.findFieldByColumn("MEETING_NAME"));
            org.junit.jupiter.api.Assertions.assertNull(
                    manager.getRealTableWithColumns(resource.getServiceId(), "NOT_PRESENT"));
        } finally {
            AbstractDBConnectPools.delDataSource(resource);
        }
    }
}
