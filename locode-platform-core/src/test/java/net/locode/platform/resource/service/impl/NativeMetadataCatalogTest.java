package net.locode.platform.resource.service.impl;

import com.centit.support.database.metadata.JdbcMetadata;
import net.locode.platform.resource.po.DataService;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class NativeMetadataCatalogTest {
    @Test void postgresDoesNotUseDatabaseNameAsTableCatalogButMysqlRetainsIt() throws Exception {
        Connection connection = mock(Connection.class); DatabaseMetaData jdbc = mock(DatabaseMetaData.class);
        when(connection.getMetaData()).thenReturn(jdbc); when(connection.getCatalog()).thenReturn("business");
        when(connection.getSchema()).thenReturn("public");
        DataService resource = new DataService(); resource.setServiceUrl("jdbc:postgresql://127.0.0.1/business");
        JdbcMetadata postgres = ReflectionTestUtils.invokeMethod(new MetaDataManagerImpl(), "jdbcMetadata", resource, connection);
        assertNotNull(postgres); assertNull(postgres.getDBCatalog()); assertEquals("public", postgres.getDBSchema());
        when(jdbc.supportsCatalogsInTableDefinitions()).thenReturn(true);
        JdbcMetadata mysql = ReflectionTestUtils.invokeMethod(new MetaDataManagerImpl(), "jdbcMetadata", resource, connection);
        assertNotNull(mysql); assertEquals("business", mysql.getDBCatalog());
    }
}
