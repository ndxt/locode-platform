package net.locode.installation;

import org.springframework.jdbc.core.JdbcTemplate;
import java.sql.Connection;
import java.sql.SQLException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

/** Database-specific operations for the reviewed first-install manifests. */
final class BootstrapDatabase {
    private final boolean vastbase;
    BootstrapDatabase(String name) { vastbase = "vastbase".equals(name); }
    String manifest() { return vastbase ? "vastbase-pg-first-install.json" : "mysql8-first-install.json"; }

    void verify(Connection c) throws SQLException {
        if (vastbase) {
            if (!"PostgreSQL".equals(c.getMetaData().getDatabaseProductName()) || c.getCatalog() == null)
                throw new IllegalStateException("Vastbase PG installation requires a dedicated PostgreSQL-protocol database");
            try (var s = c.createStatement(); var r = s.executeQuery("SELECT current_schema(), current_setting('server_encoding')")) {
                if (!r.next() || !"public".equals(r.getString(1)) || !"UTF8".equals(r.getString(2)))
                    throw new IllegalStateException("Vastbase installation requires public schema and UTF8 encoding");
            }
            // Other schemas owned by this installation user are not a clean dedicated database.
            try (var s = c.createStatement(); var r = s.executeQuery("SELECT count(*) FROM pg_namespace n JOIN pg_roles r ON r.oid=n.nspowner WHERE r.rolname=current_user AND n.nspname <> 'public' AND n.nspname NOT LIKE 'pg_%'")) {
                if (r.next() && r.getLong(1) != 0) throw new IllegalStateException("Unexpected user-owned schema in first-install database");
            }
        } else {
            if (!"MySQL".equals(c.getMetaData().getDatabaseProductName()) || c.getMetaData().getDatabaseMajorVersion() != 8 || c.getCatalog() == null)
                throw new IllegalStateException("This first-install manifest requires a dedicated MySQL 8 database");
            try (var s = c.createStatement(); var r = s.executeQuery("SELECT @@lower_case_table_names")) {
                if (!r.next() || r.getInt(1) != 1) throw new IllegalStateException("MySQL must be initialized with lower_case_table_names=1");
            }
        }
    }

    void lock(Connection c, boolean acquire) throws SQLException {
        UUID id = UUID.nameUUIDFromBytes((c.getCatalog() + ":public").getBytes(StandardCharsets.UTF_8));
        String sql = vastbase ? (acquire ? "SELECT pg_try_advisory_lock(?)" : "SELECT pg_advisory_unlock(?)")
                : (acquire ? "SELECT GET_LOCK(?, 0)" : "SELECT RELEASE_LOCK(?)");
        try (var s = c.prepareStatement(sql)) {
            if (vastbase) s.setLong(1, id.getMostSignificantBits());
            else s.setString(1, "locode:first-install:" + id);
            try (var r = s.executeQuery()) {
                if (acquire && (!r.next() || !r.getBoolean(1))) throw new IllegalStateException("Another bootstrap process holds the database installation lock");
            }
        }
    }

    String journalDdl() {
        return "CREATE TABLE IF NOT EXISTS f_installation_bootstrap (installation_key VARCHAR(32) NOT NULL PRIMARY KEY,"
                + "INSTALLATION_ID CHAR(36) NOT NULL, BASELINE_ID VARCHAR(100) NOT NULL, STAGE VARCHAR(32) NOT NULL,"
                + "LAST_SCRIPT VARCHAR(255) NULL, UPDATED_AT " + (vastbase ? "TIMESTAMP NOT NULL)" : "DATETIME NOT NULL) ENGINE=InnoDB");
    }

    List<String> tables(JdbcTemplate jdbc) {
        return jdbc.queryForList(vastbase
                ? "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=current_schema() AND c.relkind IN ('r','v','S','m') AND NOT (c.oid < 16384 AND c.relowner=10)"
                : "SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'", String.class);
    }

    int columnCount(JdbcTemplate jdbc, String column) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE TABLE_SCHEMA="
                + (vastbase ? "current_schema()" : "DATABASE()") + " AND TABLE_NAME='f_application_version' AND COLUMN_NAME=?",
                Integer.class, vastbase ? column.toLowerCase(java.util.Locale.ROOT) : column);
    }

    String quote(String name) {
        if (!name.matches("[A-Za-z_][A-Za-z0-9_]*")) throw new IllegalArgumentException("Invalid bootstrap table name");
        return vastbase ? "\"" + name + "\"" : "`" + name + "`";
    }
}
