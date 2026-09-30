package net.locode.platform.migration.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.migration.service.MigrationFingerprint;
import net.locode.platform.migration.service.MigrationPolicy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import javax.sql.DataSource;
import java.util.Date;
import java.util.List;
import java.util.Set;

/** Independent CAS mailbox in the existing job table: never takes the migration tenant/file lock. */
@Repository
public class MigrationRunControl {
    private final JdbcTemplate jdbc;
    public MigrationRunControl(DataSource source) { jdbc = new JdbcTemplate(source); }
    private static String id(String runId) { return MigrationFingerprint.of(List.of("migration-control", runId)).substring(0, 32); }

    public void create(String runId) {
        Date now = new Date();
        JSONObject body = JSONObject.of("executorType", "tenant-migration", "kind", "CONTROL", "recordId", runId, "desired", "RUN", "commands", new JSONObject());
        jdbc.update("insert into F_DDE_JOB_RUN (RUN_ID,OPT_API_ID,DEDUPE_KEY,TOP_UNIT,APPLICATION_ID,JOB_STATE,TRIGGER_TYPE,PARENT_RUN_ID,RETRY_ATTEMPT,PROGRESS_JSON,PROGRESS_VERSION,BUSINESS_DATE,CREATE_TIME,LAST_UPDATE_TIME) values (?,?,?,?,?,'RUNNING','MANUAL',?,0,?,0,?,?,?)",
                id(runId), "0fe30eab14d738501b0f7508c3cd6ffc", "tenant-migration-control:" + runId, MigrationPolicy.TENANT, MigrationPolicy.APPLICATION,
                MigrationFingerprint.of(List.of("migration-job", runId)).substring(0, 32), body.toJSONString(), DatetimeOpt.truncateToDay(now), now, now);
    }

    public JSONObject read(String runId) {
        var rows = jdbc.query("select PROGRESS_JSON,PROGRESS_VERSION from F_DDE_JOB_RUN where RUN_ID=? and TOP_UNIT=? and APPLICATION_ID=?",
                (rs, n) -> { JSONObject body = JSONObject.parseObject(rs.getString(1)); body.put("controlVersion", rs.getLong(2)); return body; },
                id(runId), MigrationPolicy.TENANT, MigrationPolicy.APPLICATION);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public JSONObject command(String runId, String action, String commandId, long version, String actor, String runState) {
        JSONObject current = read(runId);
        if (current == null) { throw MigrationPolicy.error("control_unavailable"); }
        JSONObject commands = current.getJSONObject("commands");
        if (commands.containsKey(commandId)) {
            if (!action.equals(commands.getJSONObject(commandId).getString("action"))) { throw MigrationPolicy.error("idempotency"); }
            return current;
        }
        if (current.getLongValue("controlVersion") != version) { throw MigrationPolicy.error("control_stale"); }
        if (current.getBooleanValue("finished") || !Set.of("QUEUED", "RUNNING", "PAUSED").contains(runState)) { throw MigrationPolicy.error("control_state"); }
        String desired = current.getString("desired");
        if ("STOP".equals(desired) || "resume".equals(action) && (!"PAUSED".equals(runState) || !"PAUSE".equals(desired))
                || "pause".equals(action) && "PAUSED".equals(runState)) { throw MigrationPolicy.error("control_state"); }
        current.put("desired", switch (action) { case "pause" -> "PAUSE"; case "resume" -> "RUN"; case "stop" -> "STOP"; default -> throw MigrationPolicy.error("unsupported"); });
        current.put("requestedAt", System.currentTimeMillis()); current.put("requestedBy", actor);
        commands.put(commandId, JSONObject.of("action", action, "at", System.currentTimeMillis()));
        return save(runId, current, version);
    }

    public void finish(String runId) {
        for (int attempt = 0; attempt < 10; attempt++) {
            JSONObject value = read(runId); if (value == null || value.getBooleanValue("finished")) { return; }
            long version = value.getLongValue("controlVersion"); value.put("finished", true);
            if (cas(runId, value, version)) { return; }
        }
        throw MigrationPolicy.error("control_stale");
    }

    private JSONObject save(String runId, JSONObject body, long version) {
        if (!cas(runId, body, version)) { throw MigrationPolicy.error("control_stale"); }
        body.put("controlVersion", version + 1); return body;
    }
    private boolean cas(String runId, JSONObject body, long version) {
        JSONObject stored = new JSONObject(body); stored.remove("controlVersion");
        String state = body.getBooleanValue("finished") ? "STOP".equals(body.getString("desired")) ? "CANCELLED" : "SUCCESS" : "RUNNING";
        return jdbc.update("update F_DDE_JOB_RUN set PROGRESS_JSON=?,PROGRESS_VERSION=PROGRESS_VERSION+1,LAST_UPDATE_TIME=?,JOB_STATE=? where RUN_ID=? and TOP_UNIT=? and APPLICATION_ID=? and PROGRESS_VERSION=?",
                stored.toJSONString(), new Date(), state, id(runId), MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, version) == 1;
    }
}
