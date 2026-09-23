package net.locode.platform.migration.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.migration.service.MigrationFingerprint;
import net.locode.platform.migration.service.MigrationPolicy;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;

/** Existing private file storage + F_DDE_JOB_RUN. No migration-specific tables or columns. */
@Repository("migrationStoreDao")
public class MigrationStoreDao {
    public enum Kind { CONFIGURATION, MAPPING, COMPARISON, COMPARISON_ITEM, RUN, RUN_ITEM }
    private final MigrationFileRepository files;
    private final JobRunManager jobs;
    public MigrationStoreDao(MigrationFileRepository files, JobRunManager jobs) { this.files = files; this.jobs = jobs; }
    private final class Session {
        MigrationFileRepository.Document head;
        JSONObject manifest;
        Map<String, JSONObject> partitions = new LinkedHashMap<>();
        Set<String> dirty = new LinkedHashSet<>();
        Session() {
            head = files.read(MigrationFileRepository.id("head"));
            manifest = head == null ? JSONObject.of("revision", 0L, "tenant", MigrationPolicy.TENANT, "source", MigrationPolicy.SOURCE, "partitions", new JSONObject()) : head.content();
        }
        JSONObject partition(String name) {
            return partitions.computeIfAbsent(name, key -> {
                String fileId = manifest.getJSONObject("partitions").getString(key);
                if (fileId == null) { return new JSONObject(); }
                var value = files.read(fileId); if (value == null) { throw MigrationPolicy.error("state_storage"); }
                return value.content();
            });
        }
        void flush() {
            if (dirty.isEmpty()) { return; }
            for (String name : dirty) { manifest.getJSONObject("partitions").put(name, files.write(partition(name)).id()); }
            manifest.put("revision", manifest.getLongValue("revision") + 1);
            files.replaceHead(head, files.write(manifest));
        }
    }
    private Session session(boolean write) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            if (write) { throw MigrationPolicy.error("transaction_required"); }
            return new Session();
        }
        boolean readOnly = TransactionSynchronizationManager.isCurrentTransactionReadOnly();
        if (write && readOnly) { throw MigrationPolicy.error("transaction_required"); }
        Session current = (Session) TransactionSynchronizationManager.getResource(this);
        if (current != null) { return current; }
        // Lock before taking the snapshot: a waiting writer must never operate on a stale head.
        if (!readOnly) { files.lockTenant(); }
        Session created = new Session(); TransactionSynchronizationManager.bindResource(this, created);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override public void beforeCommit(boolean readOnly) { if (!readOnly) { created.flush(); } }
            @Override public void suspend() { TransactionSynchronizationManager.unbindResource(MigrationStoreDao.this); }
            @Override public void resume() { TransactionSynchronizationManager.bindResource(MigrationStoreDao.this, created); }
            @Override public void afterCompletion(int status) { TransactionSynchronizationManager.unbindResourceIfPossible(MigrationStoreDao.this); }
        });
        return created;
    }
    private static JSONObject copy(JSONObject value) { return value == null ? null : JSON.parseObject(JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue)); }
    private String partition(Kind kind, String parent, JSONObject data) {
        if (kind == Kind.MAPPING) {
            String type = data == null ? null : data.getString("objectType");
            return kind + ":" + (Set.of("ROLE", "USER_ROLE").contains(Objects.toString(type, "")) ? MigrationPolicy.APPLICATION + ":" : "") + Objects.toString(type, "UNKNOWN");
        }
        return kind + ":" + (kind == Kind.CONFIGURATION ? "tenant" : MigrationPolicy.APPLICATION) + ":" + Objects.toString(parent, "root");
    }
    private Set<String> names(Session s, Kind kind) {
        Set<String> names = new LinkedHashSet<>(s.manifest.getJSONObject("partitions").keySet()); names.addAll(s.partitions.keySet());
        names.removeIf(name -> !name.startsWith(kind + ":") || (kind != Kind.MAPPING && kind != Kind.CONFIGURATION && !name.startsWith(kind + ":" + MigrationPolicy.APPLICATION + ":"))
                || kind == Kind.MAPPING && (name.contains(":ROLE") || name.contains(":USER_ROLE")) && !name.startsWith(kind + ":" + MigrationPolicy.APPLICATION + ":"));
        return names;
    }
    private static boolean batchItem(Kind kind) { return kind == Kind.COMPARISON_ITEM || kind == Kind.RUN_ITEM; }
    public JSONObject read(Kind kind, String id, String parent) {
        if (!batchItem(kind) || parent == null) { return read(kind, id); }
        return copy(session(false).partition(partition(kind, parent, null)).getJSONObject(id));
    }
    public JSONObject read(Kind kind, String id) {
        Session s = session(false);
        List<String> partitions = new ArrayList<>(names(s, kind)); Collections.reverse(partitions);
        for (String name : partitions) { JSONObject value = s.partition(name).getJSONObject(id); if (value != null) { return copy(value); } }
        return null;
    }
    public List<JSONObject> list(Kind kind, String parent) {
        Session s = session(false); List<JSONObject> rows = new ArrayList<>();
        for (String name : batchItem(kind) && parent != null ? Set.of(partition(kind, parent, null)) : names(s, kind)) {
            for (Object object : s.partition(name).values()) {
                JSONObject row = (JSONObject) object;
                if (parent == null || parent.equals(row.getString("parentId"))) { rows.add(copy(row)); }
            }
        }
        rows.sort(Comparator.comparingLong((JSONObject r) -> r.getLongValue("createdAt")).thenComparing(r -> r.getString("id")));
        return rows;
    }
    public void insert(Kind kind, String id, String parent, String key, String state, JSONObject data) {
        Session s = session(true); String name = partition(kind, parent, data); JSONObject p = s.partition(name);
        // Batch item identities are namespaced by comparison/run; do not read unrelated history.
        if ((batchItem(kind) ? p.containsKey(id) : read(kind, id) != null) || p.values().stream().map(r -> (JSONObject) r).anyMatch(r -> Objects.equals(key, r.getString("recordKey")))) { throw MigrationPolicy.error("stale"); }
        JSONObject row = JSONObject.of("id", id, "version", 1L, "state", state, "data", copy(data), "parentId", parent, "recordKey", key, "createdAt", System.currentTimeMillis());
        p.put(id, row); s.dirty.add(name); mirrorJob(kind, row, true);
    }
    public void update(Kind kind, JSONObject envelope, String state, JSONObject data) {
        Session s = session(true); JSONObject current = read(kind, envelope.getString("id"), envelope.getString("parentId"));
        if (current == null || current.getLongValue("version") != envelope.getLongValue("version")) { throw MigrationPolicy.error("stale"); }
        String name = partition(kind, current.getString("parentId"), current.getJSONObject("data"));
        current.put("version", current.getLongValue("version") + 1); current.put("state", state); current.put("data", copy(data));
        s.partition(name).put(current.getString("id"), current); s.dirty.add(name); mirrorJob(kind, current, false);
    }
    /** Clearing an unused root binding must not leave its target identity in the next plan. */
    public void removeUncommittedMapping(String id) {
        Session s = session(true); JSONObject row = read(Kind.MAPPING, id);
        if (row == null) { return; }
        if (row.getJSONObject("data").get("sourceBaseline") != null) { throw MigrationPolicy.error("root_in_use"); }
        String name = partition(Kind.MAPPING, null, row.getJSONObject("data"));
        s.partition(name).remove(id); s.dirty.add(name);
    }
    public JSONObject archive(String key) {
        Session s = session(false); JSONObject archives = s.manifest.getJSONObject("archives");
        if (archives == null || archives.getString(key) == null) { return null; }
        var document = files.read(archives.getString(key));
        if (document == null) { throw MigrationPolicy.error("state_storage"); }
        return document.content();
    }
    public void archive(String key, JSONObject payload) {
        Session s = session(true);
        if (archive(key) != null) { throw MigrationPolicy.error("stale"); }
        var body = files.write(payload); var verified = files.read(body.id());
        if (verified == null || !MigrationFingerprint.of(payload).equals(MigrationFingerprint.of(verified.content()))) { throw MigrationPolicy.error("state_storage"); }
        JSONObject archives = s.manifest.getJSONObject("archives");
        if (archives == null) { archives = new JSONObject(); s.manifest.put("archives", archives); }
        archives.put(key, body.id()); s.dirty.add("ARCHIVE:index");
    }
    public void importRecord(Kind kind, JSONObject record) {
        Session s = session(true);
        if (read(kind, record.getString("id"), record.getString("parentId")) != null) { throw MigrationPolicy.error("stale"); }
        String name = partition(kind, record.getString("parentId"), record.getJSONObject("data"));
        s.partition(name).put(record.getString("id"), copy(record)); s.dirty.add(name); mirrorJob(kind, record, true);
    }
    public void stageJob(String runId, int step, String state, JSONObject progress) {
        session(true);
        String parent = MigrationFingerprint.of(List.of("migration-job", runId)).substring(0, 32);
        String id = MigrationFingerprint.of(List.of("migration-stage", runId, step)).substring(0, 32);
        JSONObject value = copy(progress); value.put("executorType", "tenant-migration"); value.put("recordId", runId); value.put("stage", step); value.put("state", state);
        if (jobs.getJobRun(id) == null) { jobs.createJobRun(id, net.locode.platform.migration.service.MigrationSqlRegistry.STAGES.get(step - 1), MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, new Date(), "MANUAL", parent, 0, null, "tenant-migration:" + id, value); }
        else { jobs.updateProgress(id, value); }
        if (Set.of("RUNNING", "PAUSED").contains(state)) { jobs.markRunning(id); }
        else if (Set.of("COMPLETED", "COMPLETED_WITH_ISSUES").contains(state)) { jobs.markSuccess(id); }
        else if ("STOPPED".equals(state)) { jobs.markCancelled(id); }
        else { jobs.markFailed(id, state); }
    }
    public JSONObject lockConfiguration() {
        session(true); JSONObject config = read(Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        if (config == null) { throw MigrationPolicy.error("configuration_required"); } return config;
    }
    private void mirrorJob(Kind kind, JSONObject row, boolean create) {
        if (kind != Kind.RUN && kind != Kind.COMPARISON) { return; }
        String id = MigrationFingerprint.of(List.of("migration-job", row.getString("id"))).substring(0, 32);
        JSONObject progress = JSONObject.of("executorType", "tenant-migration", "recordId", row.getString("id"), "kind", kind.name(), "state", row.getString("state"), "version", row.getLongValue("version"), "headFileId", MigrationFileRepository.id("head"));
        for (String field : List.of("owner", "heartbeatAt", "summary", "counts", "completedAt", "stage", "completed", "total", "requestFingerprint")) {
            if (row.getJSONObject("data").containsKey(field)) { progress.put(field, row.getJSONObject("data").get(field)); }
        }
        if (create) { jobs.createJobRun(id, kind == Kind.RUN ? "0fe30eab14d738501b0f7508c3cd6ffc" : "6e163e7e03a702957ba230a762fa3642", MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, new Date(), "MANUAL", null, 0, null, "tenant-migration:" + id, progress); }
        else { jobs.updateProgress(id, progress); }
        switch (row.getString("state")) {
            case "RUNNING" -> jobs.markRunning(id);
            case "READY", "COMPLETED", "COMPLETED_WITH_ISSUES" -> jobs.markSuccess(id);
            case "STALE", "STOPPED" -> jobs.markCancelled(id);
            case "FAILED", "INTERRUPTED", "PARTIAL" -> jobs.markFailed(id, Objects.toString(row.getJSONObject("data").get("errorCode"), row.getString("state")));
            default -> { }
        }
    }
}
