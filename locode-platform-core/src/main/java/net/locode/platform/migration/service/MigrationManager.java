package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import jakarta.annotation.PreDestroy;
import net.locode.platform.migration.dao.MigrationStoreDao;
import net.locode.platform.migration.dto.MigrationObjectType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;

/** Durable manual migration coordinator. API requests enqueue work, never own its lifetime. */
@Service
public class MigrationManager {
    private final MigrationStoreDao store;
    private final LegacyMigrationReader source;
    private final MigrationNativeAdapter target;
    private final MigrationAccess access;
    private final TransactionTemplate tx;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread thread = new Thread(r, "basic-data-migration"); thread.setDaemon(true); return thread;
    });
    private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread thread = new Thread(r, "basic-data-migration-heartbeat"); thread.setDaemon(true); return thread;
    });
    private final String owner = UuidOpt.getUuidAsString22();

    public MigrationManager(MigrationStoreDao store, LegacyMigrationReader source, MigrationNativeAdapter target,
                            MigrationAccess access, PlatformTransactionManager transactions) {
        this.store = store; this.source = source; this.target = target; this.access = access;
        tx = new TransactionTemplate(transactions);
        tx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        heartbeat.scheduleWithFixedDelay(this::renewLease, 15, 15, TimeUnit.SECONDS);
    }

    @PreDestroy public void close() { worker.shutdownNow(); heartbeat.shutdownNow(); }

    public JSONObject execute(String action, JSONObject input, String tenant, String application, String actor) {
        authorize(tenant, application, actor);
        JSONObject request = input == null ? new JSONObject() : input;
        // The server owns tenant, application, data source and SQL, regardless of Gateway document contents.
        for (String forbidden : List.of("tenant", "topUnit", "applicationId", "sourceId", "dataSource", "sql")) {
            if (request.containsKey(forbidden)) { throw MigrationPolicy.error("scope_or_dependency"); }
        }
        return switch (action) {
            case "overview" -> overview();
            case "configure" -> configure(request, actor);
            case "compare" -> beginComparison(actor);
            case "differences" -> list(MigrationStoreDao.Kind.COMPARISON_ITEM, required(request, "comparisonId"), request);
            case "detail" -> detail(required(request, "itemId"));
            case "decide" -> decide(request, actor);
            case "preview" -> preview(request);
            case "synchronize" -> beginRun(request, actor);
            case "runs" -> list(MigrationStoreDao.Kind.RUN, null, request);
            case "run" -> requiredRecord(MigrationStoreDao.Kind.RUN, required(request, "runId"));
            case "results" -> list(MigrationStoreDao.Kind.RUN_ITEM, required(request, "runId"), request);
            case "retry" -> retry(request, actor);
            default -> throw MigrationPolicy.error("unsupported");
        };
    }

    private void authorize(String tenant, String application, String actor) {
        access.authorize(tenant, application, actor);
    }

    private JSONObject overview() {
        recoverInterrupted();
        JSONObject result = new JSONObject();
        result.put("applicationId", MigrationPolicy.APPLICATION); result.put("topUnit", MigrationPolicy.TENANT);
        result.put("sourceName", "商务厅行政审批库");
        result.put("configuration", store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION));
        List<JSONObject> comparisons = store.list(MigrationStoreDao.Kind.COMPARISON, null);
        result.put("latestComparison", comparisons.isEmpty() ? null : comparisons.get(comparisons.size() - 1));
        List<JSONObject> runs = store.list(MigrationStoreDao.Kind.RUN, null);
        result.put("latestRun", runs.isEmpty() ? null : runs.get(runs.size() - 1));
        result.put("targetUnits", target.read(MigrationObjectType.UNIT));
        JSONObject sourceUnits = source.read().get(LegacyMigrationReader.Table.UNIT);
        result.put("sourceUnits", sourceUnits);
        if (!comparisons.isEmpty()) {
            String latestId = comparisons.get(comparisons.size() - 1).getString("id");
            Map<String, Map<String, Integer>> totals = new LinkedHashMap<>();
            for (JSONObject item : store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, latestId)) {
                String type = item.getJSONObject("data").getString("objectType");
                totals.computeIfAbsent(type, ignored -> new LinkedHashMap<>()).merge(item.getString("state"), 1, Integer::sum);
            }
            result.put("objectCounts", totals);
        }
        return result;
    }

    private JSONObject detail(String itemId) {
        JSONObject record = requiredRecord(MigrationStoreDao.Kind.COMPARISON_ITEM, itemId);
        JSONObject data = record.getJSONObject("data");
        MigrationObjectType type = MigrationObjectType.valueOf(data.getString("objectType"));
        List<JSONObject> options = new ArrayList<>();
        for (var candidate : target.read(type).entrySet()) {
            JSONObject fields = candidate.getValue();
            String label = fields.values().stream().filter(value -> value instanceof String)
                    .map(Object::toString).filter(value -> !value.isBlank()).limit(3).reduce((left, right) -> left + " / " + right).orElse(candidate.getKey());
            options.add(JSONObject.of("key", candidate.getKey(), "label", label + " (" + candidate.getKey() + ")"));
        }
        data.put("targetOptions", options);
        return record;
    }

    private JSONObject configure(JSONObject request, String actor) {
        JSONObject roots = request.getJSONObject("roots");
        if (roots == null || roots.isEmpty()) { throw MigrationPolicy.error("configuration_required"); }
        Map<String, JSONObject> units = target.read(MigrationObjectType.UNIT);
        for (String root : roots.keySet()) { if (!units.containsKey(roots.getString(root))) { throw MigrationPolicy.error("scope_or_dependency"); } }
        return transaction(() -> {
            JSONObject existing = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            JSONObject data = JSONObject.of("roots", roots, "operator", actor);
            if (existing == null) {
                store.insert(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION, null, MigrationPolicy.APPLICATION, "READY", data);
            } else {
                existing = store.lockConfiguration(); ensureIdle(existing);
                requireVersion(existing, request, "version");
                // Changing a root already used by successful mappings would invalidate descendant identities.
                JSONObject oldRoots = existing.getJSONObject("data").getJSONObject("roots");
                if (!Objects.equals(oldRoots, roots) && !store.list(MigrationStoreDao.Kind.RUN, null).isEmpty()) {
                    throw MigrationPolicy.error("root_in_use");
                }
                store.update(MigrationStoreDao.Kind.CONFIGURATION, existing, "READY", data);
            }
            for (String root : roots.keySet()) {
                String id = MigrationProjection.mappingKey(MigrationObjectType.UNIT, root);
                JSONObject mapping = store.read(MigrationStoreDao.Kind.MAPPING, id);
                JSONObject binding = JSONObject.of("objectType", "UNIT", "sourceKey", root, "targetKey", roots.getString(root), "operator", actor);
                if (mapping == null) { store.insert(MigrationStoreDao.Kind.MAPPING, id, null, id, "BOUND", binding); }
                else if (!Objects.equals(mapping.getJSONObject("data").getString("targetKey"), roots.getString(root))) {
                    store.update(MigrationStoreDao.Kind.MAPPING, mapping, "BOUND", binding);
                }
            }
            return store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        });
    }

    private JSONObject beginComparison(String actor) {
        String id = UuidOpt.getUuidAsString22();
        transaction(() -> {
            JSONObject configuration = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            if (configuration != null) { ensureIdle(store.lockConfiguration()); }
            store.insert(MigrationStoreDao.Kind.COMPARISON, id, null, id, "RUNNING", JSONObject.of("operator", actor, "owner", owner));
            return null;
        });
        worker.submit(() -> compare(id));
        return JSONObject.of("comparisonId", id, "version", 1);
    }

    private void compare(String comparisonId) {
        try {
            JSONObject configuration = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            JSONObject config = configuration == null ? JSONObject.of("roots", new JSONObject()) : configuration.getJSONObject("data");
            Map<String, JSONObject> mappings = mappings();
            var sourceSnapshot = source.read(); var targets = target.read();
            List<JSONObject> records = MigrationProjection.project(sourceSnapshot, mappings, config);
            Map<MigrationObjectType, Set<String>> seen = new EnumMap<>(MigrationObjectType.class);
            for (MigrationObjectType type : MigrationObjectType.values()) { seen.put(type, new HashSet<>()); }
            Map<String, Integer> counts = new LinkedHashMap<>();
            transaction(() -> {
                for (JSONObject record : records) {
                    MigrationObjectType type = MigrationObjectType.valueOf(record.getString("objectType"));
                    JSONObject diff = MigrationComparison.compare(record, targets.get(type), mappings);
                    if (type == MigrationObjectType.USER) {
                        List<JSONObject> initialRelations = records.stream().filter(r -> "USER_UNIT".equals(r.getString("objectType"))
                                && Objects.equals(r.getJSONObject("extra").getString("usercode"), record.getString("sourceKey"))).toList();
                        diff.put("initialRelations", initialRelations);
                        if (diff.getString("targetKey") == null && "NEW".equals(diff.getString("status"))) {
                            JSONObject userMapping = mappings.get(MigrationProjection.mappingKey(type, record.getString("sourceKey")));
                            if (userMapping == null || userMapping.getJSONObject("data").getString("initialRelationKey") == null) {
                                diff.put("status", "DEPENDENCY"); diff.put("problem", "INITIAL_UNIT_CONFIRMATION");
                            }
                            String login = record.getJSONObject("source").getString("loginName");
                            if (login != null && target.isForeignLogin(login)) { diff.put("status", "CONFLICT"); diff.put("problem", "CROSS_TENANT_LOGIN"); }
                        }
                    }
                    String targetKey = diff.getString("targetKey"); if (targetKey != null) { seen.get(type).add(targetKey); }
                    String itemId = MigrationFingerprint.of(List.of(comparisonId, type, diff.getString("sourceKey")));
                    diff.put("comparisonId", comparisonId); diff.put("configurationFingerprint", MigrationFingerprint.of(config.get("roots")));
                    store.insert(MigrationStoreDao.Kind.COMPARISON_ITEM, itemId, comparisonId, itemId, diff.getString("status"), diff);
                    counts.merge(type + ":" + diff.getString("status"), 1, Integer::sum);
                }
                for (MigrationObjectType type : MigrationObjectType.values()) {
                    for (var entry : targets.get(type).entrySet()) {
                        if (seen.get(type).contains(entry.getKey())) { continue; }
                        String id = MigrationFingerprint.of(List.of(comparisonId, type, "TARGET", entry.getKey()));
                        JSONObject data = JSONObject.of("comparisonId", comparisonId, "objectType", type.name(), "targetKey", entry.getKey(),
                                "target", entry.getValue(), "status", "TARGET_ONLY");
                        store.insert(MigrationStoreDao.Kind.COMPARISON_ITEM, id, comparisonId, id, "TARGET_ONLY", data);
                    }
                }
                // A disappeared source row is recorded explicitly; never synthesize an executable delete.
                for (JSONObject mapping : mappings.values()) {
                    JSONObject data = mapping.getJSONObject("data"); String type = data.getString("objectType"); String key = data.getString("sourceKey");
                    boolean missing = records.stream().noneMatch(r -> type.equals(r.getString("objectType")) && key.equals(r.getString("sourceKey")));
                    boolean unreadable = records.stream().anyMatch(r -> type.equals(r.getString("objectType")) && "READ_FAILED".equals(r.getString("problem")));
                    if (missing && !unreadable) {
                        String id = MigrationFingerprint.of(List.of(comparisonId, type, "REMOVED", key));
                        JSONObject removed = JSONObject.of("comparisonId", comparisonId, "objectType", type, "sourceKey", key,
                                "targetKey", data.getString("targetKey"), "status", "HISTORICAL", "problem", "SOURCE_REMOVED");
                        store.insert(MigrationStoreDao.Kind.COMPARISON_ITEM, id, comparisonId, id, "HISTORICAL", removed);
                    }
                }
                JSONObject batch = requiredRecord(MigrationStoreDao.Kind.COMPARISON, comparisonId);
                JSONObject data = batch.getJSONObject("data"); data.put("counts", counts); data.put("completedAt", new Date());
                store.update(MigrationStoreDao.Kind.COMPARISON, batch, "READY", data);
                return null;
            });
        } catch (Exception failure) { failBatch(MigrationStoreDao.Kind.COMPARISON, comparisonId, "COMPARISON_FAILED", failure); }
    }

    private JSONObject decide(JSONObject request, String actor) {
        return transaction(() -> {
            JSONObject configuration = store.lockConfiguration(); ensureIdle(configuration);
            JSONObject item = requiredRecord(MigrationStoreDao.Kind.COMPARISON_ITEM, required(request, "itemId"));
            requireVersion(item, request, "version");
            JSONObject diff = item.getJSONObject("data");
            MigrationObjectType type = MigrationObjectType.valueOf(diff.getString("objectType"));
            if (diff.getString("sourceKey") == null || diff.getJSONObject("source") == null) { throw MigrationPolicy.error("unsupported"); }
            String disposition = required(request, "disposition");
            if (!Set.of("BIND", "CREATE", "IGNORE", "RESOLVE").contains(disposition)) { throw MigrationPolicy.error("unsupported"); }
            JSONObject freshTargets = new JSONObject(target.read(type));
            String targetKey = "BIND".equals(disposition) ? required(request, "targetKey") : diff.getString("targetKey");
            if (targetKey != null && !freshTargets.containsKey(targetKey)) { throw MigrationPolicy.error("scope_or_dependency"); }
            if (type == MigrationObjectType.POSITION) {
                String[] identity = com.alibaba.fastjson2.JSON.parseObject(diff.getString("sourceKey"), String[].class);
                if (identity.length == 1) {
                    String nativeKey = MigrationNativeAdapter.key(MigrationProjection.catalog(identity[0]));
                    if ("CREATE".equals(disposition) || "BIND".equals(disposition) && !nativeKey.equals(targetKey)) {
                        throw MigrationPolicy.error("scope_or_dependency");
                    }
                }
            }
            String id = MigrationProjection.mappingKey(type, diff.getString("sourceKey"));
            JSONObject mapping = store.read(MigrationStoreDao.Kind.MAPPING, id);
            JSONObject data = mapping == null ? new JSONObject() : mapping.getJSONObject("data");
            if ("CREATE".equals(disposition) && targetKey != null) { throw MigrationPolicy.error("unsupported"); }
            if ("BIND".equals(disposition) && data.get("sourceBaseline") != null && !Objects.equals(data.getString("targetKey"), targetKey)) {
                throw MigrationPolicy.error("root_in_use");
            }
            JSONObject fields = request.getJSONObject("fields");
            if (fields != null) { for (String field : fields.keySet()) {
                if (!diff.getJSONObject("source").containsKey(field) || !Set.of("SOURCE", "TARGET").contains(fields.getString(field))) {
                    throw MigrationPolicy.error("unsupported");
                }
            } }
            data.put("objectType", type.name()); data.put("sourceKey", diff.getString("sourceKey")); data.put("targetKey", targetKey);
            data.put("disposition", disposition); data.put("operator", actor); data.put("fields", fields);
            JSONObject fieldPolicy = data.getJSONObject("fieldPolicy"); if (fieldPolicy == null) { fieldPolicy = new JSONObject(); }
            if (fields != null) { for (String field : fields.keySet()) {
                if ("TARGET".equals(fields.getString(field))) { fieldPolicy.put(field, "TARGET"); } else { fieldPolicy.remove(field); }
            } }
            data.put("fieldPolicy", fieldPolicy);
            JSONObject semantics = request.getJSONObject("semantics");
            if (semantics != null) {
                if (!"DICTIONARY_STATUS_SEMANTICS".equals(diff.getString("problem")) || semantics.size() != 1
                        || !Set.of("T", "F").contains(semantics.getString("dataStatus"))) { throw MigrationPolicy.error("unsupported"); }
                data.put("semantics", semantics); data.put("semanticSourceFingerprint", diff.getString("semanticSourceFingerprint"));
            }
            data.put("decisionFingerprint", MigrationFingerprint.of(List.of(diff.getString("sourceFingerprint"), MigrationFingerprint.of(freshTargets.get(targetKey)))));
            if (request.containsKey("initialRelationKey")) { data.put("initialRelationKey", request.getString("initialRelationKey")); }
            if (mapping == null) { store.insert(MigrationStoreDao.Kind.MAPPING, id, null, id, "CONFIRMED", data); }
            else { store.update(MigrationStoreDao.Kind.MAPPING, mapping, "CONFIRMED", data); }
            // Explicit decisions always require a fresh comparison before execution.
            JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, diff.getString("comparisonId"));
            store.update(MigrationStoreDao.Kind.COMPARISON, comparison, "RECOMPARE_REQUIRED", comparison.getJSONObject("data"));
            return JSONObject.of("requiresComparison", true);
        });
    }

    private JSONObject preview(JSONObject request) {
        JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, required(request, "comparisonId"));
        requireVersion(comparison, request, "comparisonVersion");
        if (!"READY".equals(comparison.getString("state"))) { throw MigrationPolicy.error("stale"); }
        List<JSONObject> items = selected(request);
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (JSONObject item : items) { counts.merge(item.getString("state"), 1, Integer::sum); }
        long executable = items.stream().filter(item -> executable(item, request.getBooleanValue("includeInactive"))).count();
        return JSONObject.of("counts", counts, "executable", executable, "skipped", items.size() - executable, "total", items.size(), "comparisonId", comparison.getString("id"), "comparisonVersion", comparison.getLongValue("version"));
    }

    private JSONObject beginRun(JSONObject request, String actor) {
        String key = required(request, "idempotencyKey");
        String id = MigrationFingerprint.of(List.of(MigrationPolicy.APPLICATION, key));
        String requestHash = MigrationFingerprint.of(request);
        JSONObject response = transaction(() -> {
            JSONObject configuration = store.lockConfiguration();
            JSONObject previous = store.read(MigrationStoreDao.Kind.RUN, id);
            if (previous != null) {
                if (!requestHash.equals(previous.getJSONObject("data").getString("requestFingerprint"))) { throw MigrationPolicy.error("idempotency"); }
                return JSONObject.of("runId", id, "existing", true);
            }
            ensureIdle(configuration); JSONObject scope = preview(request);
            JSONObject data = JSONObject.of("operator", actor, "owner", owner, "request", request,
                    "requestFingerprint", requestHash, "summary", scope, "createdAt", new Date(), "heartbeatAt", System.currentTimeMillis());
            store.insert(MigrationStoreDao.Kind.RUN, id, null, id, "QUEUED", data);
            JSONObject config = configuration.getJSONObject("data"); config.put("activeRun", id);
            store.update(MigrationStoreDao.Kind.CONFIGURATION, configuration, "RUNNING", config);
            return JSONObject.of("runId", id, "existing", false);
        });
        if (!response.getBooleanValue("existing")) { worker.submit(() -> run(id)); }
        return response;
    }

    private void run(String runId) {
        try {
            JSONObject batch = requiredRecord(MigrationStoreDao.Kind.RUN, runId);
            JSONObject request = batch.getJSONObject("data").getJSONObject("request");
            String actor = batch.getJSONObject("data").getString("operator");
            authorize(MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, actor);
            transaction(() -> { JSONObject current = requiredRecord(MigrationStoreDao.Kind.RUN, runId); store.update(MigrationStoreDao.Kind.RUN, current, "RUNNING", current.getJSONObject("data")); return null; });
            List<JSONObject> items = new ArrayList<>(selected(request));
            Map<String, Integer> depths = new HashMap<>();
            for (JSONObject item : items) { depths.put(item.getString("id"), dependencyDepth(item.getJSONObject("data"), items)); }
            items.sort(Comparator.comparingInt((JSONObject i) -> MigrationObjectType.valueOf(i.getJSONObject("data").getString("objectType")).ordinal())
                    .thenComparingInt(i -> depths.get(i.getString("id"))));
            for (JSONObject item : items) {
                if (Thread.currentThread().isInterrupted()) { throw new InterruptedException(); }
                String resultId = MigrationFingerprint.of(List.of(runId, item.getString("id")));
                try {
                    // Source reads happen outside the target transaction; target/mapping are checked inside it.
                    var currentSource = executable(item, request.getBooleanValue("includeInactive")) ? source.readFor(item.getJSONObject("data")) : Map.<LegacyMigrationReader.Table, JSONObject>of();
                    transaction(() -> { executeItem(runId, resultId, item, currentSource, actor, request.getBooleanValue("includeInactive")); return null; });
                } catch (Exception failure) {
                    transaction(() -> {
                        if (store.read(MigrationStoreDao.Kind.RUN_ITEM, resultId) == null) {
                            store.insert(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId, resultId, "FAILED",
                                    JSONObject.of("itemId", item.getString("id"), "objectType", item.getJSONObject("data").getString("objectType"), "sourceKey", item.getJSONObject("data").get("sourceKey"), "errorCode", "ITEM_RECOMPARE_REQUIRED", "failureType", failure.getClass().getSimpleName(), "failureReason", failure instanceof com.centit.support.common.ObjectException ? failure.getMessage() : "NATIVE_WRITE_FAILED"));
                        }
                        return null;
                    });
                }
                transaction(() -> {
                    store.lockConfiguration();
                    JSONObject progress = requiredRecord(MigrationStoreDao.Kind.RUN, runId); JSONObject progressData = progress.getJSONObject("data");
                    var results = store.list(MigrationStoreDao.Kind.RUN_ITEM, runId);
                    Map<String, Integer> counts = new LinkedHashMap<>();
                    for (JSONObject result : results) { counts.merge(result.getString("state"), 1, Integer::sum); }
                    progressData.put("completed", results.size()); progressData.put("total", items.size()); progressData.put("counts", counts);
                    store.update(MigrationStoreDao.Kind.RUN, progress, "RUNNING", progressData); return null;
                });
            }
            transaction(() -> {
                JSONObject completed = requiredRecord(MigrationStoreDao.Kind.RUN, runId); JSONObject data = completed.getJSONObject("data");
                data.put("completedAt", new Date());
                boolean failed = store.list(MigrationStoreDao.Kind.RUN_ITEM, runId).stream().anyMatch(r -> "FAILED".equals(r.getString("state")));
                store.update(MigrationStoreDao.Kind.RUN, completed, failed ? "PARTIAL" : "COMPLETED", data);
                release(runId); return null;
            });
        } catch (Exception failure) { failBatch(MigrationStoreDao.Kind.RUN, runId, "RUN_INTERRUPTED", failure); transaction(() -> { release(runId); return null; }); }
    }

    private void executeItem(String runId, String resultId, JSONObject item,
                             Map<LegacyMigrationReader.Table, JSONObject> currentSource, String actor, boolean includeInactive) {
        authorize(MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, actor);
        JSONObject configuration = store.lockConfiguration();
        if (!runId.equals(configuration.getJSONObject("data").getString("activeRun"))) { throw MigrationPolicy.error("stale"); }
        if (store.read(MigrationStoreDao.Kind.RUN_ITEM, resultId) != null) { return; }
        JSONObject old = item.getJSONObject("data");
        MigrationObjectType type = MigrationObjectType.valueOf(old.getString("objectType"));
        JSONObject outcome = JSONObject.of("itemId", item.getString("id"), "objectType", type.name(), "sourceKey", old.getString("sourceKey"), "before", old.get("target"));
        if (!executable(item, includeInactive)) {
            outcome.put("reason", item.getString("state")); store.insert(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId, resultId, "SKIPPED", outcome); return;
        }
        target.lock(type, old.getString("targetKey"), old.getJSONObject("source"));
        var mappings = mappings();
        JSONObject projected = MigrationProjection.project(currentSource, mappings, configuration.getJSONObject("data")).stream()
                .filter(p -> type.name().equals(p.getString("objectType")) && Objects.equals(p.getString("sourceKey"), old.getString("sourceKey")))
                .findFirst().orElseThrow(() -> MigrationPolicy.error("stale"));
        JSONObject fresh = MigrationComparison.compare(projected, target.read(type), mappings);
        JSONObject currentMapping = mappings.get(MigrationProjection.mappingKey(type, old.getString("sourceKey")));
        boolean mappedInThisRun = currentMapping != null && runId.equals(currentMapping.getJSONObject("data").getString("runId"));
        for (String field : List.of("sourceFingerprint", "targetFingerprint", "mappingVersion")) {
            if (!MigrationDiff.same(old.get(field), fresh.get(field)) && (!mappedInThisRun || "sourceFingerprint".equals(field))) {
                throw MigrationPolicy.error(switch (field) { case "sourceFingerprint" -> "source_changed"; case "targetFingerprint" -> "target_changed"; default -> "mapping_changed"; });
            }
        }
        if (mappedInThisRun && !Set.of("EQUAL", "TARGET_PRESERVED").contains(fresh.getString("status"))) { throw MigrationPolicy.error("stale"); }
        if (!Objects.equals(old.get("configurationFingerprint"), MigrationFingerprint.of(configuration.getJSONObject("data").get("roots")))) { throw MigrationPolicy.error("stale"); }
        if (!Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(fresh.getString("status"))) { throw MigrationPolicy.error("stale"); }
        String targetKey = fresh.getString("targetKey");
        String mappingId = MigrationProjection.mappingKey(type, old.getString("sourceKey"));
        JSONObject mapping = mappings.get(mappingId);
        JSONObject mapData = mapping == null ? new JSONObject() : mapping.getJSONObject("data");
        JSONObject initial = null;
        if (type == MigrationObjectType.USER && targetKey == null) {
            String initialKey = mapData.getString("initialRelationKey");
            JSONObject relation = MigrationProjection.project(currentSource, mappings, configuration.getJSONObject("data")).stream()
                    .filter(p -> "USER_UNIT".equals(p.getString("objectType")) && Objects.equals(initialKey, p.getString("sourceKey"))
                            && Objects.equals(p.getJSONObject("extra").getString("usercode"), old.getString("sourceKey")))
                    .findFirst().orElseThrow(() -> MigrationPolicy.error("initial_unit"));
            if (relation.getString("problem") != null && !"DEPENDENCY".equals(relation.getString("problem"))) { throw MigrationPolicy.error("initial_unit"); }
            initial = relation.getJSONObject("source"); initial.remove("userCode");
            if (initial.containsValue(null)) { throw MigrationPolicy.error("initial_unit"); }
        }
        if (type == MigrationObjectType.DICTIONARY || type == MigrationObjectType.POSITION) {
            if (targetKey == null) {
                String[] legacy = JSONObject.parseObject(old.getString("sourceKey"), String[].class);
                if (legacy.length == 1) {
                    if (MigrationProjection.catalog(legacy[0]) != null) { throw MigrationPolicy.error("scope_or_dependency"); }
                    targetKey = MigrationNativeAdapter.key(UuidOpt.getUuidAsString22());
                }
                else {
                    String parent = MigrationProjection.mapped(mappings, type, MigrationNativeAdapter.key(legacy[0]));
                    String code = parent == null ? MigrationProjection.catalog(legacy[0]) : com.alibaba.fastjson2.JSON.parseArray(parent).getString(0);
                    if (code == null) { throw MigrationPolicy.error("scope_or_dependency"); }
                    targetKey = MigrationNativeAdapter.key(code, legacy[1]);
                }
            }
        }
        if (!Set.of("EQUAL", "TARGET_PRESERVED").contains(fresh.getString("status"))) {
            targetKey = target.apply(type, targetKey, fresh.getJSONObject("patch"), actor, initial);
        }
        if ((type == MigrationObjectType.DICTIONARY || type == MigrationObjectType.POSITION)
                && com.alibaba.fastjson2.JSON.parseArray(targetKey).size() == 1) {
            target.associateCatalog(com.alibaba.fastjson2.JSON.parseArray(targetKey).getString(0), actor);
        }
        JSONObject after = target.read(type).get(targetKey);
        mapData.put("runId", runId);
        mapData.put("objectType", type.name()); mapData.put("sourceKey", old.getString("sourceKey")); mapData.put("targetKey", targetKey);
        JSONObject nextSourceBaseline = JSONObject.from(fresh.getJSONObject("source"));
        JSONObject nextTargetBaseline = after == null ? new JSONObject() : JSONObject.from(after);
        JSONObject fieldDiffs = fresh.getJSONObject("fields");
        if (fieldDiffs != null) {
            for (String field : fieldDiffs.keySet()) {
                JSONObject fieldDiff = fieldDiffs.getJSONObject(field);
                if ("PRESERVED".equals(fieldDiff.getString("status"))) {
                    if (mapData.getJSONObject("sourceBaseline") != null) { nextSourceBaseline.put(field, mapData.getJSONObject("sourceBaseline").get(field)); }
                    if (mapData.getJSONObject("targetBaseline") != null) { nextTargetBaseline.put(field, mapData.getJSONObject("targetBaseline").get(field)); }
                }
            }
        }
        mapData.put("sourceBaseline", nextSourceBaseline); mapData.put("targetBaseline", nextTargetBaseline); mapData.put("extra", projected.get("extra"));
        mapData.remove("fields"); mapData.remove("decisionFingerprint");
        if (mapping == null) { store.insert(MigrationStoreDao.Kind.MAPPING, mappingId, null, mappingId, "SYNCED", mapData); }
        else { store.update(MigrationStoreDao.Kind.MAPPING, mapping, "SYNCED", mapData); }
        if (initial != null) {
            String initialKey = mapData.getString("initialRelationKey");
            var freshMappings = mappings();
            JSONObject relation = MigrationProjection.project(currentSource, freshMappings, configuration.getJSONObject("data")).stream()
                    .filter(p -> "USER_UNIT".equals(p.getString("objectType")) && initialKey.equals(p.getString("sourceKey"))).findFirst().orElseThrow();
            JSONObject relationSource = relation.getJSONObject("source");
            Map<String, JSONObject> nativeRelations = target.read(MigrationObjectType.USER_UNIT);
            var matches = nativeRelations.entrySet().stream().filter(e -> relationSource.entrySet().stream()
                    .allMatch(field -> MigrationDiff.same(field.getValue(), e.getValue().get(field.getKey())))).toList();
            if (matches.size() != 1) { throw MigrationPolicy.error("initial_unit"); }
            String relationMapId = MigrationProjection.mappingKey(MigrationObjectType.USER_UNIT, initialKey);
            JSONObject relationMapping = store.read(MigrationStoreDao.Kind.MAPPING, relationMapId);
            JSONObject relationData = JSONObject.of("objectType", "USER_UNIT", "sourceKey", initialKey, "targetKey", matches.get(0).getKey(),
                    "sourceBaseline", relationSource, "targetBaseline", matches.get(0).getValue(), "extra", relation.get("extra"), "runId", runId);
            if (relationMapping == null) { store.insert(MigrationStoreDao.Kind.MAPPING, relationMapId, null, relationMapId, "SYNCED", relationData); }
            else { store.update(MigrationStoreDao.Kind.MAPPING, relationMapping, "SYNCED", relationData); }
            outcome.put("initialRelation", matches.get(0).getKey());
        }
        outcome.put("after", after); outcome.put("targetKey", targetKey);
        store.insert(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId, resultId, "SUCCESS", outcome);
    }

    private static int dependencyDepth(JSONObject item, List<JSONObject> items) {
        String type = item.getString("objectType");
        if ("DICTIONARY".equals(type) || "POSITION".equals(type)) {
            String key = item.getString("sourceKey");
            int depth = key == null || !key.startsWith("[") ? 0 : com.alibaba.fastjson2.JSON.parseArray(key).size();
            if (depth != 2 || !item.getBooleanValue("treeDictionary")) { return depth; }
            Set<String> visited = new HashSet<>(); String parent = item.getJSONObject("extra").getString("extracode");
            while (parent != null && !parent.isBlank() && visited.add(parent)) {
                String parentKey = MigrationNativeAdapter.key(item.getJSONObject("extra").getString("catalogcode"), parent);
                JSONObject found = items.stream().map(i -> i.getJSONObject("data"))
                        .filter(i -> type.equals(i.getString("objectType")) && parentKey.equals(i.getString("sourceKey"))).findFirst().orElse(null);
                parent = found == null ? null : found.getJSONObject("extra").getString("extracode");
            }
            return depth + visited.size();
        }
        if (!"UNIT".equals(type) || item.getJSONObject("extra") == null) { return 0; }
        Set<String> visited = new HashSet<>(); String parent = item.getJSONObject("extra").getString("parentunit");
        while (parent != null && visited.add(parent)) {
            String current = parent;
            JSONObject found = items.stream().map(i -> i.getJSONObject("data"))
                    .filter(i -> "UNIT".equals(i.getString("objectType")) && current.equals(i.getString("sourceKey")))
                    .findFirst().orElse(null);
            parent = found == null || found.getJSONObject("extra") == null ? null : found.getJSONObject("extra").getString("parentunit");
        }
        return visited.size();
    }

    private JSONObject retry(JSONObject request, String actor) {
        JSONObject oldRun = requiredRecord(MigrationStoreDao.Kind.RUN, required(request, "previousRunId"));
        if (Set.of("QUEUED", "RUNNING").contains(oldRun.getString("state"))) { throw MigrationPolicy.error("busy"); }
        if (Objects.equals(required(request, "comparisonId"), oldRun.getJSONObject("data").getJSONObject("request").getString("comparisonId"))) {
            throw MigrationPolicy.error("stale");
        }
        Set<String> succeeded = new HashSet<>();
        for (JSONObject result : store.list(MigrationStoreDao.Kind.RUN_ITEM, oldRun.getString("id"))) {
            if ("SUCCESS".equals(result.getString("state"))) { succeeded.add(result.getJSONObject("data").getString("itemId")); }
        }
        Set<String> unfinished = new HashSet<>();
        for (JSONObject item : selected(oldRun.getJSONObject("data").getJSONObject("request"))) {
            JSONObject data = item.getJSONObject("data");
            if (!succeeded.contains(item.getString("id")) && data.getString("sourceKey") != null) {
                unfinished.add(MigrationProjection.mappingKey(MigrationObjectType.valueOf(data.getString("objectType")), data.getString("sourceKey")));
            }
        }
        List<String> retryItems = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, required(request, "comparisonId")).stream()
                .filter(item -> item.getJSONObject("data").getString("sourceKey") != null)
                .filter(item -> unfinished.contains(MigrationProjection.mappingKey(MigrationObjectType.valueOf(item.getJSONObject("data").getString("objectType")), item.getJSONObject("data").getString("sourceKey"))))
                .map(item -> item.getString("id")).toList();
        if (retryItems.isEmpty()) { throw MigrationPolicy.error("not_found"); }
        JSONObject retryRequest = JSONObject.parseObject(request.toJSONString()); retryRequest.put("itemIds", retryItems);
        return beginRun(retryRequest, actor);
    }

    private static boolean executable(JSONObject item, boolean includeInactive) {
        return Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED", "DEPENDENCY").contains(item.getString("state"))
                && (item.getJSONObject("data").getBooleanValue("active") || includeInactive);
    }

    private List<JSONObject> selected(JSONObject request) {
        Set<String> ids = request.getJSONArray("itemIds") == null ? Set.of() : new HashSet<>(request.getJSONArray("itemIds").toJavaList(String.class));
        String type = request.getString("objectType");
        if (type != null) { MigrationObjectType.valueOf(type); }
        List<JSONObject> selected = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, required(request, "comparisonId")).stream()
                .filter(i -> ids.isEmpty() || ids.contains(i.getString("id")))
                .filter(i -> type == null || type.equals(i.getJSONObject("data").getString("objectType"))).toList();
        if (!ids.isEmpty() && selected.size() != ids.size()) { throw MigrationPolicy.error("invalid_request"); }
        return selected;
    }
    private JSONObject list(MigrationStoreDao.Kind kind, String parent, JSONObject request) {
        int page = Math.max(1, request.getIntValue("pageNo", 1)); int size = Math.max(1, Math.min(200, request.getIntValue("pageSize", 20)));
        String status = request.getString("status"); String type = request.getString("objectType"); String query = request.getString("query");
        List<JSONObject> rows = store.list(kind, parent).stream().filter(r -> status == null || status.equals(r.getString("state")))
                .filter(r -> type == null || type.equals(r.getJSONObject("data").getString("objectType")))
                .filter(r -> query == null || r.getJSONObject("data").toJSONString().contains(query)).toList();
        int from = (int) Math.min((long) (page - 1) * size, rows.size()); int to = Math.min(from + size, rows.size());
        return JSONObject.of("objList", rows.subList(from, to), "pageDesc", JSONObject.of("pageNo", page, "pageSize", size, "totalRows", rows.size()));
    }
    private Map<String, JSONObject> mappings() {
        Map<String, JSONObject> result = new HashMap<>();
        for (JSONObject mapping : store.list(MigrationStoreDao.Kind.MAPPING, null)) { result.put(mapping.getString("id"), mapping); }
        return result;
    }
    private void renewLease() {
        try {
            JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            if (config == null || config.getJSONObject("data").getString("activeRun") == null) { return; }
            transaction(() -> {
                JSONObject locked = store.lockConfiguration(); String id = locked.getJSONObject("data").getString("activeRun");
                if (id == null) { return null; }
                JSONObject run = requiredRecord(MigrationStoreDao.Kind.RUN, id); JSONObject data = run.getJSONObject("data");
                if (owner.equals(data.getString("owner")) && Set.of("QUEUED", "RUNNING").contains(run.getString("state"))) {
                    data.put("heartbeatAt", System.currentTimeMillis()); store.update(MigrationStoreDao.Kind.RUN, run, run.getString("state"), data);
                }
                return null;
            });
        } catch (Exception unavailable) { /* Schema may not have been installed; never initialize it in the source. */ }
    }
    private void recoverInterrupted() {
        JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        if (config == null || config.getJSONObject("data").getString("activeRun") == null) { return; }
        transaction(() -> {
            JSONObject locked = store.lockConfiguration(); String id = locked.getJSONObject("data").getString("activeRun");
            if (id == null) { return null; }
            JSONObject run = requiredRecord(MigrationStoreDao.Kind.RUN, id); JSONObject data = run.getJSONObject("data");
            if (!owner.equals(data.getString("owner")) && System.currentTimeMillis() - data.getLongValue("heartbeatAt") > 90000) {
                data.put("errorCode", "PROCESS_INTERRUPTED_RECOMPARE_REQUIRED");
                store.update(MigrationStoreDao.Kind.RUN, run, "INTERRUPTED", data); release(id);
            }
            return null;
        });
    }

    private void release(String runId) {
        JSONObject config = store.lockConfiguration(); JSONObject data = config.getJSONObject("data");
        if (runId.equals(data.getString("activeRun"))) { data.remove("activeRun"); store.update(MigrationStoreDao.Kind.CONFIGURATION, config, "READY", data); }
    }
    private void ensureIdle(JSONObject config) {
        if (config.getJSONObject("data").getString("activeRun") != null) { throw MigrationPolicy.error("busy"); }
    }
    private void failBatch(MigrationStoreDao.Kind kind, String id, String reason, Exception failure) {
        transaction(() -> { JSONObject batch = requiredRecord(kind, id); JSONObject data = batch.getJSONObject("data");
            data.put("errorCode", reason); data.put("failureType", failure.getClass().getName());
            data.put("failureLocation", Arrays.stream(failure.getStackTrace()).limit(8).map(Object::toString).toList());
            store.update(kind, batch, "FAILED", data); return null; });
    }
    private JSONObject requiredRecord(MigrationStoreDao.Kind kind, String id) {
        JSONObject result = store.read(kind, id); if (result == null) { throw MigrationPolicy.error("not_found"); } return result;
    }
    private static String required(JSONObject input, String field) {
        String value = input.getString(field); if (value == null || value.isBlank() || value.length() > 512) { throw MigrationPolicy.error("invalid_request"); } return value;
    }
    private static void requireVersion(JSONObject record, JSONObject request, String field) {
        if (!request.containsKey(field) || record.getLongValue("version") != request.getLongValue(field)) { throw MigrationPolicy.error("stale"); }
    }
    private <T> T transaction(Supplier<T> work) { return tx.execute(status -> work.get()); }
}
