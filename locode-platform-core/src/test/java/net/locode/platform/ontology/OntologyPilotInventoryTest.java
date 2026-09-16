package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.util.HashSet;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Read-only inventory of the pilot already recorded in model-design/todolist.md. */
class OntologyPilotInventoryTest {
    @Test
    @EnabledIfEnvironmentVariable(named = "ONTOLOGY_PILOT_READONLY_URL", matches = ".+")
    void inventoryExistingPilotWithoutChangingData() throws Exception {
        String app = "P5r46zx8";
        String module = "P5r46zx8_7jFPWQVQThagZUqYdhB9Sg";
        JSONObject report = new JSONObject().fluentPut("applicationId", app).fluentPut("moduleId", module);
        try (Connection connection = DriverManager.getConnection(System.getenv("ONTOLOGY_PILOT_READONLY_URL"),
                System.getenv("ONTOLOGY_PILOT_READONLY_USER"), System.getenv("ONTOLOGY_PILOT_READONLY_PASSWORD"))) {
            connection.setReadOnly(true);
            report.put("moduleCount", count(connection, "select count(*) from F_MODULE_INFO where APPLICATION_ID=? and MODULE_ID=?", app, module));
            assertEquals(1, report.getIntValue("moduleCount"));
            report.put("apiCount", count(connection, "select count(*) from F_OPT_API_INFO where APPLICATION_ID=? and MODULE_ID=?", app, module));
            report.put("pageCount", count(connection, "select count(*) from F_PAGE_DEFINE where APPLICATION_ID=? and MODULE_ID=?", app, module));
            report.put("publishedSnapshotCount", count(connection, "select count(*) from F_ONTOLOGY_DEFINE where APPLICATION_ID=? and MODULE_ID=?", app, module));
            HashSet<String> tables = new HashSet<>();
            int draftObjects = 0;
            try (PreparedStatement statement = connection.prepareStatement(
                    "select DOC_TYPE,DOC_CONTENT from F_APPLICATION_DOCUMENT where APPLICATION_ID=? and MODULE_ID=?")) {
                statement.setString(1, app); statement.setString(2, module);
                try (ResultSet rows = statement.executeQuery()) {
                    while (rows.next()) {
                        if (rows.getString(2) == null || !("tableDesign".equals(rows.getString(1)) || "ontology".equals(rows.getString(1)))) { continue; }
                        JSONObject document = JSONObject.parseObject(rows.getString(2));
                        if ("tableDesign".equals(rows.getString(1))) {
                            tables.addAll(TableDesignJsonUtils.extraUnifiedTableSnapshots(document).keySet());
                            var legacy = TableDesignJsonUtils.extraReferenceTables(document, "TV");
                            if (legacy != null) { tables.addAll(legacy); }
                        } else if (document.getJSONArray("objects") != null) {
                            draftObjects += document.getJSONArray("objects").size();
                        }
                    }
                }
            }
            report.put("designTableCount", tables.size()); report.put("draftObjectCount", draftObjects);
        }
        Path target = Path.of("target/ontology-pilot-inventory.json");
        Files.createDirectories(target.getParent()); Files.writeString(target, report.toJSONString());
    }

    private int count(Connection connection, String sql, String app, String module) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.setString(1, app); statement.setString(2, module);
            try (ResultSet rows = statement.executeQuery()) { rows.next(); return rows.getInt(1); }
        }
    }
}
