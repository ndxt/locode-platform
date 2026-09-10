package net.locode.platform.ontology.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.utils.OntologyIdentity;
import java.sql.*;
import java.util.ArrayList;
import java.util.List;

/** Explicit offline migration; never invoked by application startup. Stop ontology writes first. */
public final class OntologyIdentityMigration {
    private OntologyIdentityMigration() { }
    private static final String[] TABLES = {"F_ONTOLOGY_OBJECT_INDEX", "F_ONTOLOGY_ACTION_INDEX",
            "F_ONTOLOGY_DEPENDENCY", "F_ONTOLOGY_DEFINE"};

    public record Mapping(String oldId, String newId, int version) { }

    /** Usage: default dry-run, --apply or --rollback. Credentials are environment-only. */
    public static void main(String[] args) throws SQLException {
        String mode = args.length == 0 ? "--dry-run" : args[0];
        if (args.length > 1 || !List.of("--dry-run", "--apply", "--rollback").contains(mode)) {
            throw new IllegalArgumentException("Expected --dry-run, --apply or --rollback");
        }
        try (Connection connection = DriverManager.getConnection(System.getenv("ONTOLOGY_MIGRATION_URL"),
                System.getenv("ONTOLOGY_MIGRATION_USER"), System.getenv("ONTOLOGY_MIGRATION_PASSWORD"))) {
            if ("--dry-run".equals(mode)) {
                System.out.println("Ontology snapshots requiring migration: " + plan(connection).size());
                return;
            }
            prepare(connection);
            connection.setAutoCommit(false);
            try {
                int count = "--apply".equals(mode) ? migrate(connection) : rollback(connection);
                connection.commit();
                System.out.println("Ontology snapshots changed: " + count);
            } catch (SQLException | RuntimeException failure) {
                connection.rollback();
                throw failure;
            }
        }
    }

    /** DDL must run BEFORE the data transaction (MySQL implicitly commits DDL). */
    public static void prepare(Connection connection) throws SQLException {
        try (Statement statement = connection.createStatement()) {
            statement.execute("create table if not exists F_ONTOLOGY_ID_MIGRATION ("
                    + "OLD_ID varchar(64) not null, NEW_ID varchar(64) not null, VERSION int not null, "
                    + "primary key (OLD_ID, VERSION), unique (NEW_ID, VERSION))");
        }
    }

    public static List<Mapping> plan(Connection connection) throws SQLException {
        List<Mapping> mappings = new ArrayList<>();
        try (Statement statement = connection.createStatement(); ResultSet rows = statement.executeQuery(
                "select ONTOLOGY_ID, VERSION, TOP_UNIT, APPLICATION_ID, MODULE_ID, DEFINITION_JSON from F_ONTOLOGY_DEFINE")) {
            while (rows.next()) {
                JSONObject definition = JSONObject.parseObject(rows.getString(6));
                String slug = definition.getString("ontologyId");
                if (slug == null || !slug.matches("^[a-z][a-zA-Z0-9_-]*$")) {
                    throw new SQLException("Invalid legacy ontology slug; repair before migration");
                }
                JSONObject scope = definition.getJSONObject("scope");
                if (scope == null || !rows.getString(3).equals(scope.getString("topUnit"))
                        || !rows.getString(4).equals(scope.getString("applicationId"))
                        || !rows.getString(5).equals(scope.getString("moduleId"))) {
                    throw new SQLException("Legacy scope mismatch; migration aborted");
                }
                String id = OntologyIdentity.storageId(rows.getString(3), rows.getString(4), rows.getString(5), slug);
                if (!id.equals(rows.getString(1))) { mappings.add(new Mapping(rows.getString(1), id, rows.getInt(2))); }
            }
        }
        return mappings;
    }

    public static int migrate(Connection connection) throws SQLException {
        requireTransaction(connection);
        List<Mapping> mappings = plan(connection);
        for (Mapping mapping : mappings) {
            try (PreparedStatement statement = connection.prepareStatement(
                    "insert into F_ONTOLOGY_ID_MIGRATION (OLD_ID, NEW_ID, VERSION) values (?, ?, ?)")) {
                statement.setString(1, mapping.oldId()); statement.setString(2, mapping.newId());
                statement.setInt(3, mapping.version()); statement.executeUpdate();
            }
            rename(connection, mapping.oldId(), mapping.newId(), mapping.version());
        }
        return mappings.size();
    }

    public static int rollback(Connection connection) throws SQLException {
        requireTransaction(connection);
        List<Mapping> mappings = new ArrayList<>();
        try (Statement statement = connection.createStatement(); ResultSet rows = statement.executeQuery(
                "select OLD_ID, NEW_ID, VERSION from F_ONTOLOGY_ID_MIGRATION")) {
            while (rows.next()) { mappings.add(new Mapping(rows.getString(1), rows.getString(2), rows.getInt(3))); }
        }
        // A new publication after migration requires restoring a backup, not splitting history.
        for (Mapping mapping : mappings) {
            try (PreparedStatement statement = connection.prepareStatement(
                    "select count(*) from F_ONTOLOGY_DEFINE d where d.ONTOLOGY_ID = ? and not exists "
                    + "(select 1 from F_ONTOLOGY_ID_MIGRATION m where m.NEW_ID = d.ONTOLOGY_ID and m.VERSION = d.VERSION)")) {
                statement.setString(1, mapping.newId());
                try (ResultSet rows = statement.executeQuery()) {
                    rows.next(); if (rows.getInt(1) != 0) { throw new SQLException("New publications exist; restore backup instead"); }
                }
            }
        }
        for (Mapping mapping : mappings) { rename(connection, mapping.newId(), mapping.oldId(), mapping.version()); }
        try (Statement statement = connection.createStatement()) { statement.executeUpdate("delete from F_ONTOLOGY_ID_MIGRATION"); }
        return mappings.size();
    }

    private static void rename(Connection connection, String oldId, String newId, int version) throws SQLException {
        for (String table : TABLES) {
            try (PreparedStatement statement = connection.prepareStatement(
                    "update " + table + " set ONTOLOGY_ID = ? where ONTOLOGY_ID = ? and VERSION = ?")) {
                statement.setString(1, newId); statement.setString(2, oldId); statement.setInt(3, version);
                statement.executeUpdate();
            }
        }
    }

    private static void requireTransaction(Connection connection) throws SQLException {
        if (connection.getAutoCommit()) { throw new SQLException("Explicit transaction required"); }
    }
}
