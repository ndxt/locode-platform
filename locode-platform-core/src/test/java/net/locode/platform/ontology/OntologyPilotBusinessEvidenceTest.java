package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.po.DataService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Date;

/** Opt-in read-only evidence collector. Never reads applicant records or executes business APIs. */
class OntologyPilotBusinessEvidenceTest {
    @Test
    @EnabledIfEnvironmentVariable(named = "ONTOLOGY_PILOT_READONLY_URL", matches = ".+")
    void collectBusinessReviewEvidence() throws Exception {
        JSONObject report = new JSONObject().fluentPut("applicationId", "P5r46zx8")
                .fluentPut("collectedAt", new Date()).fluentPut("businessConfirmation", "pending");
        DriverManager.setLoginTimeout(15);
        try (Connection connection = DriverManager.getConnection(System.getenv("ONTOLOGY_PILOT_READONLY_URL"),
                System.getenv("ONTOLOGY_PILOT_READONLY_USER"), System.getenv("ONTOLOGY_PILOT_READONLY_PASSWORD"))) {
            connection.setReadOnly(true);
            report.put("businessTablesInCurrentDatabase", query(connection,
                    "select TABLE_NAME from information_schema.TABLES where TABLE_SCHEMA=database() "
                    + "and upper(TABLE_NAME) in ('OPT_BASE_INFO','OPT_APPLY_INFO','V_OPT_APPLY_INFO')"));
            report.put("roleCandidates", query(connection,
                    "select ROLE_CODE,ROLE_NAME from F_ROLE_INFO where TOP_UNIT=?", "Txuy9xgj"));
            report.put("sourceResources", query(connection,
                    "select SERVICE_ID,SERVICE_NAME,SERVICE_TYPE from F_DATA_SERVICE where TOP_UNIT=?", "Txuy9xgj"));
            // Query only structural facts. No credentials or business row values are persisted.
            report.put("tableColumns", query(connection,
                    "select TABLE_NAME,COLUMN_NAME,DATA_TYPE,IS_NULLABLE,COLUMN_KEY "
                    + "from information_schema.COLUMNS where TABLE_SCHEMA=database() "
                    + "and upper(TABLE_NAME) in ('OPT_BASE_INFO','OPT_APPLY_INFO') "
                    + "and upper(COLUMN_NAME) in ('DJ_ID','BIZSTATE','FLOWCODE','OPTID')"));
            JSONArray tables = report.getJSONArray("businessTablesInCurrentDatabase");
            boolean base = tables.stream().anyMatch(t -> "OPT_BASE_INFO".equalsIgnoreCase(((JSONObject)t).getString("TABLE_NAME")));
            boolean detail = tables.stream().anyMatch(t -> "OPT_APPLY_INFO".equalsIgnoreCase(((JSONObject)t).getString("TABLE_NAME")));
            if (base && detail) {
                report.put("baseIdentity", query(connection, "select count(*) totalRows, count(DJ_ID) nonNullKeys, count(distinct DJ_ID) distinctKeys from OPT_BASE_INFO"));
                report.put("detailIdentity", query(connection, "select count(*) totalRows, count(DJ_ID) nonNullKeys, count(distinct DJ_ID) distinctKeys from OPT_APPLY_INFO"));
                report.put("baseWithoutDetail", query(connection, "select count(*) rowCount from OPT_BASE_INFO b where not exists (select 1 from OPT_APPLY_INFO d where d.DJ_ID=b.DJ_ID)"));
                report.put("detailWithoutBase", query(connection, "select count(*) rowCount from OPT_APPLY_INFO d where not exists (select 1 from OPT_BASE_INFO b where b.DJ_ID=d.DJ_ID)"));
                report.put("stateDistribution", query(connection, "select BIZSTATE,count(*) rowCount from OPT_BASE_INFO group by BIZSTATE"));
                report.put("cardinalityEvidence", "aggregate-observed-not-business-confirmed");
            } else {
                report.put("cardinalityEvidence", "unknown-business-tables-not-in-platform-database");
                collectResourceEvidence(connection, report);
            }
        }
        Files.writeString(Path.of("target/ontology-business-review-evidence.json"), report.toJSONString());
    }

    private void collectResourceEvidence(Connection platform, JSONObject report) throws Exception {
        String resourceId = "7jFPWQVQThagZUqYdhB9Sg";
        report.put("businessResourceId", resourceId);
        try (PreparedStatement statement = platform.prepareStatement(
                "select SERVICE_URL,USERNAME,PASSWORD from F_DATA_SERVICE where SERVICE_ID=? and TOP_UNIT=?")) {
            statement.setQueryTimeout(20);
            statement.setString(1, resourceId);
            statement.setString(2, "Txuy9xgj");
            try (ResultSet rows = statement.executeQuery()) {
                if (!rows.next()) {
                    report.put("cardinalityEvidence", "unknown-resource-not-found");
                    return;
                }
                String serviceUrl = rows.getString("SERVICE_URL");
                String[] urlParts = serviceUrl.split(":", 3);
                report.put("resourceJdbcKind", urlParts.length > 1 ? urlParts[1] : "unknown");
                DataService resource = new DataService();
                resource.setPassword(rows.getString("PASSWORD"));
                java.util.Properties properties = new java.util.Properties();
                properties.setProperty("user", rows.getString("USERNAME"));
                properties.setProperty("password", resource.getClearPassword());
                properties.setProperty("oracle.net.CONNECT_TIMEOUT", "10000");
                properties.setProperty("oracle.jdbc.ReadTimeout", "20000");
                properties.setProperty("connectTimeout", "10000");
                properties.setProperty("socketTimeout", "20000");
                try (Connection business = DriverManager.getConnection(serviceUrl, properties)) {
                    business.setReadOnly(true);
                    report.put("databaseProduct", business.getMetaData().getDatabaseProductName());
                    report.put("baseIdentity", query(business, "select count(*) totalRows, count(DJ_ID) nonNullKeys, count(distinct DJ_ID) distinctKeys from OPT_BASE_INFO"));
                    report.put("detailIdentity", query(business, "select count(*) totalRows, count(DJ_ID) nonNullKeys, count(distinct DJ_ID) distinctKeys from OPT_APPLY_INFO"));
                    report.put("baseWithoutDetail", query(business, "select count(*) rowCount from OPT_BASE_INFO b where not exists (select 1 from OPT_APPLY_INFO d where d.DJ_ID=b.DJ_ID)"));
                    report.put("detailWithoutBase", query(business, "select count(*) rowCount from OPT_APPLY_INFO d where not exists (select 1 from OPT_BASE_INFO b where b.DJ_ID=d.DJ_ID)"));
                    report.put("stateDistribution", query(business, "select BIZSTATE,count(*) rowCount from OPT_BASE_INFO group by BIZSTATE"));
                    report.put("cardinalityEvidence", "aggregate-observed-not-business-confirmed");
                } catch (SQLException unavailable) {
                    // Do not emit URLs, credentials, row data or driver exception messages.
                    report.put("cardinalityEvidence", "unknown-resource-query-failed");
                    report.put("resourceSqlState", unavailable.getSQLState());
                    report.put("resourceErrorCode", unavailable.getErrorCode());
                    report.put("resourceFailureKind", unavailable.getMessage() != null
                            && unavailable.getMessage().startsWith("No suitable driver") ? "driver-unavailable" : "connection-or-query-failed");
                }
            }
        }
    }

    private JSONArray query(Connection connection, String sql, String... parameters) throws Exception {
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.setQueryTimeout(20);
            for (int i = 0; i < parameters.length; i++) statement.setString(i + 1, parameters[i]);
            try (ResultSet rows = statement.executeQuery()) {
                JSONArray result = new JSONArray();
                while (rows.next()) {
                    JSONObject row = new JSONObject();
                    for (int column = 1; column <= rows.getMetaData().getColumnCount(); column++) {
                        row.put(rows.getMetaData().getColumnLabel(column), rows.getObject(column));
                    }
                    result.add(row);
                }
                return result;
            }
        }
    }
}
