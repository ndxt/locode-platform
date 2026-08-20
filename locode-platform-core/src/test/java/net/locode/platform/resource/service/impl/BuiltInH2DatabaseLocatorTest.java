package net.locode.platform.resource.service.impl;

import net.locode.platform.resource.po.DataService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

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

    @Test
    void shouldRecognizeOnlyPlatformBuiltInH2Resources() {
        String currentUrl = BuiltInH2DatabaseLocator.buildDatabaseUrl(
            tempDirectory.toString(), "P23i89ce");
        DataService builtIn = dataService(
            "P23i89ce:H2",
            "jdbc:h2:file:C:/Users/zhang/.locode/dbs/h2/P23i89ce;AUTO_SERVER=TRUE");
        DataService custom = dataService(
            "custom-h2",
            "jdbc:h2:file:C:/data/custom");

        assertEquals(currentUrl + ";AUTO_SERVER=TRUE",
            BuiltInH2DatabaseLocator.resolveRuntimeLocation(
                builtIn, tempDirectory.toString()).getServiceUrl());
        assertEquals("jdbc:h2:file:C:/data/custom",
            BuiltInH2DatabaseLocator.resolveRuntimeLocation(
                custom, tempDirectory.toString()).getServiceUrl());
    }

    private static DataService dataService(String serviceId, String serviceUrl) {
        DataService dataService = new DataService();
        dataService.setServiceId(serviceId);
        dataService.setServiceUrl(serviceUrl);
        return dataService;
    }
}
