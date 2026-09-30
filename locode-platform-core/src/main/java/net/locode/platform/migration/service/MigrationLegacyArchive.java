package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dao.MigrationStoreDao;
import net.locode.platform.migration.dto.MigrationObjectType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Explicit one-off upgrade. Read-only access to obsolete tables; no DDL and no source-database access. */
@Component

public class MigrationLegacyArchive implements ApplicationRunner {
    @Value("${locode.migration.archive-v1:false}") private boolean enabled;
    public static final String ARCHIVE_KEY = "v1-tables";
    private final JdbcTemplate jdbc;
    private final MigrationStoreDao store;
    private final TransactionTemplate tx;
    public MigrationLegacyArchive(DataSource source, MigrationStoreDao store, PlatformTransactionManager transactions) {
        this.jdbc = new JdbcTemplate(source); this.store = store; this.tx = new TransactionTemplate(transactions);
    }
    @Override public void run(ApplicationArguments arguments) { if (enabled) { archive(); } }
    public JSONObject archive() {
        return tx.execute(status -> {
            JSONObject previous = store.archive(ARCHIVE_KEY); if (previous != null) { return previous.getJSONObject("counts"); }
            JSONObject tables = new JSONObject(), counts = new JSONObject();
            for (MigrationStoreDao.Kind kind : MigrationStoreDao.Kind.values()) {
                String table = "F_MIGRATION_" + kind.name();
                List<JSONObject> rows = jdbc.query("select ID,APPLICATION_ID,TOP_UNIT,PARENT_ID,RECORD_KEY,STATE,VERSION,PAYLOAD,CREATE_TIME,LAST_UPDATE_TIME from " + table,
                        (rs, row) -> {
                            JSONObject result = new JSONObject();
                            for (int i = 1; i <= rs.getMetaData().getColumnCount(); i++) { result.put(rs.getMetaData().getColumnLabel(i).toUpperCase(Locale.ROOT), "PAYLOAD".equalsIgnoreCase(rs.getMetaData().getColumnLabel(i)) ? rs.getString(i) : rs.getObject(i)); }
                            return result;
                        });
                for (JSONObject row : rows) {
                    if (!MigrationPolicy.TENANT.equals(row.getString("TOP_UNIT")) || !MigrationPolicy.APPLICATION.equals(row.getString("APPLICATION_ID"))) { throw MigrationPolicy.error("scope_or_dependency"); }
                    if ((kind == MigrationStoreDao.Kind.RUN || kind == MigrationStoreDao.Kind.COMPARISON) && Set.of("QUEUED", "RUNNING").contains(row.getString("STATE"))) { throw MigrationPolicy.error("busy"); }
                }
                tables.put(kind.name(), rows); counts.put(table, rows.size());
            }
            JSONObject archive = JSONObject.of("schemaVersion", 1, "tenant", MigrationPolicy.TENANT, "source", MigrationPolicy.SOURCE, "application", MigrationPolicy.APPLICATION, "counts", counts, "tables", tables, "archivedAt", new Date());
            store.archive(ARCHIVE_KEY, archive);
            for (MigrationStoreDao.Kind kind : MigrationStoreDao.Kind.values()) {
                for (JSONObject raw : tables.getJSONArray(kind.name()).toJavaList(JSONObject.class)) {
                    JSONObject data = JSONObject.parseObject(raw.getString("PAYLOAD"));
                    String id = raw.getString("ID"), state = raw.getString("STATE");
                    if (kind == MigrationStoreDao.Kind.MAPPING) {
                        id = MigrationProjection.mappingKey(MigrationObjectType.valueOf(data.getString("objectType")), data.getString("sourceKey"));
                    }
                    if (kind == MigrationStoreDao.Kind.COMPARISON) { state = "STALE"; data.put("schemaVersion", 1); }
                    if (kind == MigrationStoreDao.Kind.CONFIGURATION) { data.remove("activeRun"); state = "READY"; }
                    JSONObject record = JSONObject.of("id", id, "version", raw.getLongValue("VERSION"), "state", state,
                            "data", data, "parentId", raw.get("PARENT_ID"), "recordKey", kind == MigrationStoreDao.Kind.MAPPING ? id : raw.get("RECORD_KEY"), "createdAt", raw.getDate("CREATE_TIME").getTime());
                    store.importRecord(kind, record);
                }
            }
            return counts;
        });
    }
}
