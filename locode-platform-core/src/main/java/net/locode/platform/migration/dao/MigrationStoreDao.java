package net.locode.platform.migration.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.migration.po.MigrationConfiguration;
import net.locode.platform.migration.service.MigrationPolicy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.util.List;

/** All statements use the platform DataSource and participate in its Spring transaction. */
@Repository("migrationStoreDao")
public class MigrationStoreDao extends BaseDaoImpl<MigrationConfiguration, String> {
    public enum Kind {
        CONFIGURATION, MAPPING, COMPARISON, COMPARISON_ITEM, RUN, RUN_ITEM;
        String table() { return "F_MIGRATION_" + name(); }
    }

    private final JdbcTemplate jdbc;

    public MigrationStoreDao(DataSource dataSource) { jdbc = new JdbcTemplate(dataSource); }

    public JSONObject read(Kind kind, String id) {
        List<JSONObject> rows = jdbc.query("select ID, VERSION, STATE, PAYLOAD from " + kind.table()
                        + " where APPLICATION_ID=? and TOP_UNIT=? and ID=?",
                (rs, n) -> envelope(rs.getString(1), rs.getLong(2), rs.getString(3), rs.getString(4)),
                MigrationPolicy.APPLICATION, MigrationPolicy.TENANT, id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public List<JSONObject> list(Kind kind, String parent) {
        String sql = "select ID, VERSION, STATE, PAYLOAD from " + kind.table()
                + " where APPLICATION_ID=? and TOP_UNIT=?";
        Object[] args = {MigrationPolicy.APPLICATION, MigrationPolicy.TENANT};
        if (parent != null) {
            sql += " and PARENT_ID=?";
            args = new Object[]{MigrationPolicy.APPLICATION, MigrationPolicy.TENANT, parent};
        }
        return jdbc.query(sql + " order by CREATE_TIME, ID",
                (rs, n) -> envelope(rs.getString(1), rs.getLong(2), rs.getString(3), rs.getString(4)), args);
    }

    public void insert(Kind kind, String id, String parent, String key, String state, JSONObject data) {
        Timestamp now = new Timestamp(System.currentTimeMillis());
        jdbc.update("insert into " + kind.table()
                        + " (ID,APPLICATION_ID,TOP_UNIT,PARENT_ID,RECORD_KEY,STATE,VERSION,PAYLOAD,CREATE_TIME,LAST_UPDATE_TIME)"
                        + " values (?,?,?,?,?,?,1,?,?,?)", id, MigrationPolicy.APPLICATION, MigrationPolicy.TENANT,
                parent, key, state, com.alibaba.fastjson2.JSON.toJSONString(data, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue), now, now);
    }

    public void update(Kind kind, JSONObject envelope, String state, JSONObject data) {
        int changed = jdbc.update("update " + kind.table()
                        + " set STATE=?,VERSION=VERSION+1,PAYLOAD=?,LAST_UPDATE_TIME=?"
                        + " where ID=? and APPLICATION_ID=? and TOP_UNIT=? and VERSION=?",
                state, com.alibaba.fastjson2.JSON.toJSONString(data, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue), new Timestamp(System.currentTimeMillis()),
                envelope.getString("id"), MigrationPolicy.APPLICATION, MigrationPolicy.TENANT,
                envelope.getLongValue("version"));
        if (changed != 1) { throw MigrationPolicy.error("stale"); }
    }

    /** Caller must hold a platform transaction until all dependent changes commit. */
    public JSONObject lockConfiguration() {
        List<String> ids = jdbc.queryForList("select ID from F_MIGRATION_CONFIGURATION"
                        + " where APPLICATION_ID=? and TOP_UNIT=? for update", String.class,
                MigrationPolicy.APPLICATION, MigrationPolicy.TENANT);
        if (ids.size() != 1) { throw MigrationPolicy.error("configuration_required"); }
        return read(Kind.CONFIGURATION, ids.get(0));
    }

    private static JSONObject envelope(String id, long version, String state, String payload) {
        JSONObject result = new JSONObject();
        result.put("id", id);
        result.put("version", version);
        result.put("state", state);
        result.put("data", JSON.parseObject(payload));
        return result;
    }
}
