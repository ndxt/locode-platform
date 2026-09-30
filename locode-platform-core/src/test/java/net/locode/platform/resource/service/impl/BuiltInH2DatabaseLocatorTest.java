package net.locode.platform.resource.service.impl;

import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.dao.DataServiceDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class BuiltInH2DatabaseLocatorTest {

    @TempDir
    Path tempDirectory;

    @Test
    void shouldBuildPortableFileUrlAndCreateH2Database() throws Exception {
        Path databaseDirectory = tempDirectory.resolve("locode data").resolve("dbs");
        String url = BuiltInH2DatabaseLocator.buildDatabaseUrl(
            databaseDirectory.toString(), "P23i89ce");

        try (var connection = DriverManager.getConnection(url, "sa", "")) {
            assertTrue(connection.isValid(1));
        }

        assertTrue(url.endsWith("/locode data/dbs/h2/P23i89ce"));
        assertTrue(Files.exists(databaseDirectory.resolve("h2").resolve("P23i89ce.mv.db")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"P23i89ce:H2", "P23i89ce_H2", "opaque-resource-id"})
    void shouldLoadSavedResourceByExactIdWithoutRewritingConnection(String serviceId) {
        String savedUrl = "jdbc:h2:file:C:/data/explicit-database;AUTO_SERVER=TRUE";
        DataService saved = dataService(serviceId, savedUrl);
        DataServiceDao dao = Mockito.mock(DataServiceDao.class);
        Mockito.when(dao.getDataServiceById(serviceId)).thenReturn(saved);
        MetaDataCacheImpl cache = new MetaDataCacheImpl();
        ReflectionTestUtils.setField(cache, "dataServiceDao", dao);

        DataService loaded = cache.getDataService(serviceId);

        Assertions.assertSame(saved, loaded);
        assertEquals(serviceId, loaded.getServiceId());
        assertEquals(savedUrl, loaded.getServiceUrl());
        Mockito.verify(dao).getDataServiceById(serviceId);
    }

    private static DataService dataService(String serviceId, String serviceUrl) {
        DataService dataService = new DataService();
        dataService.setServiceId(serviceId);
        dataService.setServiceUrl(serviceUrl);
        return dataService;
    }
}
