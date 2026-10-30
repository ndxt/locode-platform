package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import org.springframework.stereotype.Component;

import java.util.*;

/** SQL and projection maps live in published Gateway definitions, never in Java migration queries. */
@Component
public class MigrationSqlRegistry {
    public static final List<String> STAGES = List.of("4e90c31f79445e918542a66ff2570c5a", "4a63069d60d1b5f385482e33bda0d1d9", "cf918e4128eace6853fb4fd115e1153c", "748ae2e78b9be05af7defe1241054b43", "c0083455b38901e2f5548a792ee9eb4a", "03f287fcd162c2a9af118c1878b8048d");
    private final ThreadLocal<Definition> pinned = new ThreadLocal<>();
    private final OptApiInfoManager apis;
    public MigrationSqlRegistry(OptApiInfoManager apis) { this.apis = apis; }
    public record Definition(String digest, Map<String, JSONObject> nodes, JSONObject projections, List<JSONObject> stages) { }

    /** This marker belongs to guarded SQL definitions consumed by the restricted migration executor. */
    public static boolean isPlatformTransactionReference(JSONObject extra, JSONObject graph, JSONObject node) {
        JSONObject migration = extra != null && extra.get("migration") instanceof JSONObject declaredMigration ? declaredMigration : null;
        if (migration == null || !Integer.valueOf(2).equals(migration.get("schemaVersion")) || graph == null || node == null) return false;
        String id = node.getString("id");
        if (id == null || !(id.startsWith("target_") || id.startsWith("insert_") || id.startsWith("update_"))) return false;
        boolean editor = "api-gateway".equals(graph.getString("type"));
        String kind = node.getString(editor ? "kind" : "type");
        if (kind == null || !(id.startsWith("target_") ? Set.of("sql-query", "sqlQuery") : Set.of("sql-run", "sqlRun")).contains(kind)) return false;
        JSONObject config = node.get(editor ? "config" : "callParams") instanceof JSONObject nodeConfig ? nodeConfig : null;
        if (config == null || !"PLATFORM_TRANSACTION".equals(config.get("databaseId"))) return false;
        if (!(graph.get("nodes") instanceof JSONArray nodes)) return false;
        for (Object value : nodes) {
            if (!(value instanceof JSONObject guard)) continue;
            String guardKind = guard.getString(editor ? "kind" : "type");
            if (!"basic-data-migration".equals(guardKind) && !"basicDataMigration".equals(guardKind)) continue;
            JSONObject parameters = guard.get(editor ? "config" : "callParams") instanceof JSONObject guardConfig ? guardConfig : null;
            if (parameters != null && "script-definition".equals(parameters.get("action"))) return true;
        }
        return false;
    }
    public AutoCloseable pin(Definition definition) {
        Definition previous = pinned.get(); pinned.set(definition); return () -> { if (previous == null) pinned.remove(); else pinned.set(previous); };
    }
    public Definition load() {
        if (pinned.get() != null) { return pinned.get(); }
        Map<String, JSONObject> nodes = new LinkedHashMap<>(); JSONObject projections = new JSONObject(); List<JSONObject> stages = new ArrayList<>(); List<Object> fingerprints = new ArrayList<>();
        for (String id : STAGES) {
            OptApiInfo api = apis.getOptApiInfo(id);
            if (api == null || !MigrationPolicy.APPLICATION.equals(api.getApplicationId()) || !MigrationPolicy.TENANT.equals(api.getTopUnit()) || api.getPublishTime() == null || api.getDataOptDescJson() == null) { throw MigrationPolicy.error("invalid_script"); }
            JSONObject graph = api.getDataOptDescJson();
            JSONObject extra = api.getExtProps() == null ? null : api.getExtProps().getJSONObject("migration");
            if (extra == null || extra.getIntValue("schemaVersion") != 2) { throw MigrationPolicy.error("invalid_script"); }
            for (Object value : graph.getJSONArray("nodes")) {
                JSONObject node = (JSONObject) value; String name = node.getString("id");
                if (name.startsWith("source_") || name.startsWith("target_") || name.startsWith("insert_") || name.startsWith("update_")) {
                    JSONObject config = node.getJSONObject("callParams"); if (config == null || nodes.putIfAbsent(name, config) != null) { throw MigrationPolicy.error("invalid_script"); }
                }
            }
            if (extra.getJSONObject("projections") != null) { projections.putAll(extra.getJSONObject("projections")); }
            fingerprints.add(List.of(id, graph, extra));
            stages.add(JSONObject.of("apiId", id, "name", api.getOptName(), "publishedAt", api.getPublishTime(), "order", stages.size() + 1));
        }
        return new Definition(MigrationFingerprint.of(fingerprints), nodes, projections, stages);
    }
    public static String query(Definition definition, String name) {
        JSONObject node = definition.nodes().get(name);
        String sql = node == null ? null : node.getString("querySql"); validateSelect(sql); return sql;
    }
    public static void validateSelect(String sql) {
        if (sql == null || sql.length() > 20000 || sql.contains("*") || !sql.trim().toLowerCase(Locale.ROOT).startsWith("select ")
                || sql.matches("(?is).*(;|--|/\\*|\\*/|\\b(update|delete|insert|drop|alter|create|into|outfile|load_file|sleep|benchmark|password|passwd|user_pin|userpin|userpwd|token|secret)\\b).*")) {
            throw MigrationPolicy.error("invalid_script");
        }
    }
}
