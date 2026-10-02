package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import jakarta.annotation.PreDestroy;
import net.locode.platform.migration.dao.MigrationRunControl;
import net.locode.platform.migration.dao.MigrationStoreDao;
import net.locode.platform.migration.dto.MigrationObjectType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/** Durable manual migration coordinator. API requests enqueue work, never own its lifetime. */
@Service
public class MigrationManager {
    private final MigrationStoreDao store;
    private final LegacyMigrationReader source;
    private final MigrationNativeAdapter target;
    private final MigrationAccess access;
    private final MigrationRunControl controls;
    private final TransactionTemplate tx;
    private final TransactionTemplate readTx;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread thread = new Thread(r, "basic-data-migration"); thread.setDaemon(true); return thread;
    });
    private final ScheduledExecutorService heartbeat = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread thread = new Thread(r, "basic-data-migration-heartbeat"); thread.setDaemon(true); return thread;
    });
    private final String owner = UuidOpt.getUuidAsString22();

    public MigrationManager(MigrationStoreDao store, LegacyMigrationReader source, MigrationNativeAdapter target,
                            MigrationAccess access, PlatformTransactionManager transactions, MigrationRunControl controls) {
        this.store = store; this.source = source; this.target = target; this.access = access;
        this.controls = controls;
        tx = new TransactionTemplate(transactions);
        tx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        readTx = new TransactionTemplate(transactions);
        readTx.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        readTx.setReadOnly(true);
        heartbeat.scheduleWithFixedDelay(this::renewLease, 15, 15, TimeUnit.SECONDS);
    }

    @PreDestroy public void close() { worker.shutdownNow(); heartbeat.shutdownNow(); }

    public JSONObject execute(String action, JSONObject input, String tenant, String application, String actor) {
        authorize(tenant, application, actor);
        JSONObject request = input == null ? new JSONObject() : input;
        // The server owns tenant, application, data source and SQL, regardless of Gateway document contents.
        for (String forbidden : List.of("tenant", "topUnit", "applicationId", "sourceId", "dataSource", "sql", "resolvedItemIds", "scopeBlocked")) {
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
            case "run" -> runView(required(request, "runId"));
            case "pause", "resume", "stop" -> control(action, request, actor);
            case "results" -> list(MigrationStoreDao.Kind.RUN_ITEM, required(request, "runId"), request);
            case "retry" -> retry(request, actor);
            case "workspace" -> workspace(request);
            case "effects" -> effects(request);
            case "rulesPreview" -> batchRules(request, actor, false);
            case "rulesSave" -> batchRules(request, actor, true);
            case "groups" -> groups(request);
            case "groupPreview" -> groupDecision(request, actor, false);
            case "groupDecide" -> groupDecision(request, actor, true);
            case "report" -> report(request);
            case "script-definition" -> throw MigrationPolicy.error("forbidden");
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
        result.put("latestRun", runs.isEmpty() ? null : runView(runs.get(runs.size() - 1).getString("id")));
        result.put("targetUnits", target.read(MigrationObjectType.UNIT));
        JSONObject sourceUnits = source.read().get(LegacyMigrationReader.Table.UNIT);
        result.put("sourceUnits", sourceUnits);
        if (!comparisons.isEmpty()) {
            String latestId = comparisons.get(comparisons.size() - 1).getString("id");
            Map<String, Map<String, Integer>> totals = new LinkedHashMap<>();
            Map<String, Map<String, Integer>> activeTotals = new LinkedHashMap<>();
            for (JSONObject item : store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, latestId)) {
                String type = item.getJSONObject("data").getString("objectType");
                totals.computeIfAbsent(type, ignored -> new LinkedHashMap<>()).merge(item.getString("state"), 1, Integer::sum);
                String activeState = !item.getJSONObject("data").getBooleanValue("active") && Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(item.getString("state")) ? "HISTORICAL" : item.getString("state");
                activeTotals.computeIfAbsent(type, ignored -> new LinkedHashMap<>()).merge(activeState, 1, Integer::sum);
            }
            List<JSONObject> all = comparisonRows(latestId, false);
            result.put("dictionarySummary", MigrationEffects.summary(all.stream().filter(r -> MigrationScope.stage(r) == 1).toList(), false));
            result.put("preparation", MigrationPreparation.summarize(all, JSONObject.of("kind", "ALL"), mappings(), false));
            result.put("preparationIncludingInactive", MigrationPreparation.summarize(comparisonRows(latestId, true), JSONObject.of("kind", "ALL"), mappings(), true));
            result.put("objectCounts", totals);
            result.put("activeObjectCounts", activeTotals);
        }
        result.put("stages", MigrationWorkbench.stages(result.getJSONObject("objectCounts")));
        result.put("activeStages", MigrationWorkbench.stages(result.getJSONObject("activeObjectCounts")));
        try { var definition = source.definition(); if (definition != null) { result.put("scripts", definition.stages()); result.put("scriptDigest", definition.digest()); } }
        catch (Exception unavailable) { result.put("scriptStatus", "UNAVAILABLE"); }
        return result;
    }

    private static JSONObject withoutActiveRun(JSONObject config) {
        JSONObject result = snapshotCopy(config); result.remove("activeRun"); return result;
    }

    private JSONObject detail(String itemId) {
        JSONObject stored = requiredRecord(MigrationStoreDao.Kind.COMPARISON_ITEM, itemId);
        List<JSONObject> all = comparisonRows(stored.getJSONObject("data").getString("comparisonId"), false);
        JSONObject record = all.stream().filter(r -> itemId.equals(r.getString("id"))).findFirst().orElse(stored);
        JSONObject data = record.getJSONObject("data");
        if ("USER".equals(data.getString("objectType"))) {
            List<JSONObject> options = new ArrayList<>();
            for (JSONObject relation : all) {
                JSONObject d = relation.getJSONObject("data"), extra = d.getJSONObject("extra");
                if (!"USER_UNIT".equals(d.getString("objectType")) || extra == null || !Objects.equals(extra.getString("usercode"), data.getString("sourceKey"))) { continue; }
                List<JSONObject> dependencies = d.getJSONArray("dependencyDetails") == null ? List.of() : d.getJSONArray("dependencyDetails").toJavaList(JSONObject.class).stream().filter(v -> !"USER".equals(v.getString("objectType"))).toList();
                String problem = d.getString("problem");
                boolean allowed = problem == null || "DEPENDENCY".equals(problem) || MigrationInitialRelation.CHOICE_PROBLEMS.contains(problem);
                options.add(JSONObject.of("key", d.get("sourceKey"), "source", d.get("sourceDisplay"), "extra", extra, "dependencies", dependencies,
                        "problem", problem, "available", allowed && dependencies.stream().allMatch(v -> Set.of("READY", "AUTO_INCLUDED").contains(v.getString("status")))));
            }
            data.put("initialRelationOptions", options);
        }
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

    private JSONObject ensureConfiguration() {
        if (store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION) == null) {
            store.insert(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION, null, MigrationPolicy.APPLICATION, "READY", JSONObject.of("roots", new JSONObject()));
        }
        return store.lockConfiguration();
    }

    private JSONObject configure(JSONObject request, String actor) {
        JSONObject roots = request.getJSONObject("roots") == null ? new JSONObject() : request.getJSONObject("roots");
        Map<String, JSONObject> units = target.read(MigrationObjectType.UNIT);
        for (String root : roots.keySet()) { if (!units.containsKey(roots.getString(root))) { throw MigrationPolicy.error("scope_or_dependency"); } }
        return transaction(() -> {
            JSONObject existing = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            JSONObject data = existing == null ? new JSONObject() : snapshotCopy(existing.getJSONObject("data"));
            JSONObject placements = request.containsKey("rootPlacements") ? request.getJSONObject("rootPlacements") : data.getJSONObject("rootPlacements");
            if (placements == null) { placements = new JSONObject(); }
            if (roots.isEmpty() && placements.isEmpty()) { throw MigrationPolicy.error("configuration_required"); }
            for (String key : placements.keySet()) {
                JSONObject placement = placements.getJSONObject(key);
                if (key.isBlank() || roots.containsKey(key) || placement == null) { throw MigrationPolicy.error("scope_or_dependency"); }
                String mode = placement.getString("mode"), parent = placement.getString("parentUnit");
                if (!("ROOT".equals(mode) && parent == null || "PARENT".equals(mode) && parent != null && units.containsKey(parent))) {
                    throw MigrationPolicy.error("scope_or_dependency");
                }
            }
            data.put("roots", roots); data.put("rootPlacements", placements); data.put("operator", actor);
            if (request.containsKey("initialRelationRule")) { data.put("initialRelationRule", request.getBooleanValue("initialRelationRule")); }
            if (existing == null) {
                store.insert(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION, null, MigrationPolicy.APPLICATION, "READY", data);
            } else {
                existing = store.lockConfiguration(); ensureIdle(existing);
                requireVersion(existing, request, "version");
                // Changing a root already used by successful mappings would invalidate descendant identities.
                JSONObject oldRoots = existing.getJSONObject("data").getJSONObject("roots");
                JSONObject oldPlacements = existing.getJSONObject("data").getJSONObject("rootPlacements");
                if ((!Objects.equals(oldRoots, roots) || !Objects.equals(oldPlacements == null ? new JSONObject() : oldPlacements, placements)) && store.list(MigrationStoreDao.Kind.MAPPING, null).stream().anyMatch(m -> "UNIT".equals(m.getJSONObject("data").getString("objectType")) && m.getJSONObject("data").get("sourceBaseline") != null)) {
                    throw MigrationPolicy.error("root_in_use");
                }
                store.update(MigrationStoreDao.Kind.CONFIGURATION, existing, "READY", data);
                if (oldRoots != null) {
                    for (String oldRoot : oldRoots.keySet()) {
                        if (!roots.containsKey(oldRoot)) { store.removeUncommittedMapping(MigrationProjection.mappingKey(MigrationObjectType.UNIT, oldRoot)); }
                    }
                }
            }
            for (String root : roots.keySet()) {
                String id = MigrationProjection.mappingKey(MigrationObjectType.UNIT, root);
                JSONObject mapping = store.read(MigrationStoreDao.Kind.MAPPING, id);
                boolean changedTarget = mapping != null && !Objects.equals(mapping.getJSONObject("data").getString("targetKey"), roots.getString(root));
                JSONObject binding = mapping == null || changedTarget
                        ? JSONObject.of("objectType", "UNIT", "sourceKey", root, "targetKey", roots.getString(root), "operator", actor)
                        : snapshotCopy(mapping.getJSONObject("data"));
                if (request.getBooleanValue("preserveRootAttributes")) {
                    // Explicit anchor binding must not overwrite the native tenant/root profile.
                    JSONObject policy = binding.getJSONObject("fieldPolicy");
                    if (policy == null) { policy = new JSONObject(); }
                    JSONObject decisions = binding.getJSONObject("fields");
                    if (decisions == null) { decisions = new JSONObject(); }
                    for (String field : List.of("parentUnit", "unitName", "unitShortName", "unitDesc", "unitType", "unitOrder", "unitStatus", "depNo")) {
                        policy.put(field, "TARGET"); decisions.put(field, "TARGET");
                    }
                    binding.put("fieldPolicy", policy); binding.put("fields", decisions);
                    binding.put("rootAttributesPreserved", true); binding.put("operator", actor);
                }
                if (mapping == null) { store.insert(MigrationStoreDao.Kind.MAPPING, id, null, id, "BOUND", binding); }
                else if (changedTarget || !MigrationDiff.same(mapping.getJSONObject("data"), binding)) {
                    store.update(MigrationStoreDao.Kind.MAPPING, mapping, changedTarget ? "BOUND" : mapping.getString("state"), binding);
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
            String scriptDigest = source.scriptDigest();
            List<JSONObject> evaluated = MigrationEvaluation.evaluate(comparisonId, scriptDigest, sourceSnapshot, mappings, config, targets, target);
            Map<String, Integer> counts = new LinkedHashMap<>();
            transaction(() -> {
                for (JSONObject row : evaluated) {
                    String id = row.getString("id"); JSONObject diff = row.getJSONObject("data");
                    store.insert(MigrationStoreDao.Kind.COMPARISON_ITEM, id, comparisonId, id, row.getString("state"), diff);
                    counts.merge(diff.getString("objectType") + ":" + row.getString("state"), 1, Integer::sum);
                }
                JSONObject batch = requiredRecord(MigrationStoreDao.Kind.COMPARISON, comparisonId);
                JSONObject data = batch.getJSONObject("data"); data.put("counts", counts); data.put("completedAt", new Date()); data.put("scriptDigest", scriptDigest);
                data.put("schemaVersion", 8); data.put("configurationFingerprint", MigrationFingerprint.of(config));
                store.update(MigrationStoreDao.Kind.COMPARISON, batch, "READY", data);
                return null;
            });
        } catch (Exception failure) { failBatch(MigrationStoreDao.Kind.COMPARISON, comparisonId, "COMPARISON_FAILED", failure); }
    }

    private JSONObject decide(JSONObject request, String actor) {
        JSONObject result = transaction(() -> decideInside(request, actor));
        if ("INITIAL_RELATION".equals(request.getString("decisionType"))) { result.putAll(beginComparison(actor)); }
        return result;
    }

    private JSONObject chooseInitialRelation(JSONObject request, String actor) {
        JSONObject configuration = ensureConfiguration(); ensureIdle(configuration);
        JSONObject item = requiredRecord(MigrationStoreDao.Kind.COMPARISON_ITEM, required(request, "itemId"));
        requireVersion(item, request, "version");
        JSONObject diff = item.getJSONObject("data");
        if (!"USER".equals(diff.getString("objectType"))) { throw MigrationPolicy.error("unsupported"); }
        JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, diff.getString("comparisonId"));
        if (!"READY".equals(comparison.getString("state")) || comparison.getJSONObject("data").getIntValue("schemaVersion") < 8) { throw MigrationPolicy.error("stale"); }
        JSONObject config = withoutActiveRun(configuration.getJSONObject("data"));
        if (!Objects.equals(diff.get("configurationFingerprint"), MigrationFingerprint.of(config))) { throw MigrationPolicy.error("stale"); }
        var definition = source.definition();
        try (AutoCloseable pinned = source.pin(definition)) {
            var snapshot = source.read(); var targets = target.read(); var maps = mappings();
            if (snapshot.values().stream().anyMatch(v -> !"READY".equals(v.getString("status")))) { throw MigrationPolicy.error("source_changed"); }
            if (!Objects.equals(diff.get("scriptDigest"), source.scriptDigest())) { throw MigrationPolicy.error("script_changed"); }
            var evaluated = MigrationEvaluation.evaluate(comparison.getString("id"), source.scriptDigest(), snapshot, maps, config, targets, target);
            JSONObject fresh = evaluated.stream().filter(r -> item.getString("id").equals(r.getString("id"))).findFirst().orElseThrow(() -> MigrationPolicy.error("source_changed")).getJSONObject("data");
            for (String field : List.of("sourceFingerprint", "targetFingerprint", "mappingVersion", "initialRelationSourceFingerprint")) {
                if (!MigrationDiff.same(diff.get(field), fresh.get(field))) { throw MigrationPolicy.error("stale"); }
            }
            JSONObject planned = fresh.getJSONObject("plannedMapping");
            if (planned == null || !planned.getJSONObject("data").getBooleanValue("planned") || fresh.get("target") != null
                    || !Set.of("INITIAL_UNIT_CONFIRMATION", "INITIAL_RELATION_REQUIRED", "INITIAL_RELATION_DEPENDENCY", "INITIAL_RELATION_STALE", "MULTIPLE_PRIMARY", "MULTIPLE_PRIMARY_STATIONS", "DEPENDENCY", "").contains(Objects.toString(fresh.getString("problem"), ""))) { throw MigrationPolicy.error("scope_or_dependency"); }
            String selected = required(request, "initialRelationKey");
            JSONObject relation = fresh.getJSONArray("initialRelations").toJavaList(JSONObject.class).stream()
                    .filter(r -> selected.equals(r.getString("sourceKey")) && diff.getString("sourceKey").equals(r.getJSONObject("extra").getString("usercode")))
                    .findFirst().orElseThrow(() -> MigrationPolicy.error("initial_unit"));
            Map<String, JSONObject> plannedMaps = MigrationEvaluation.copyMappings(maps);
            evaluated.forEach(r -> { JSONObject m = r.getJSONObject("data").getJSONObject("plannedMapping"); if (m != null) { plannedMaps.put(m.getString("id"), m); } });
            List<JSONObject> projected = MigrationProjection.project(snapshot, plannedMaps, config);
            if (!MigrationInitialRelation.available(relation, projected, plannedMaps, targets)) { throw MigrationPolicy.error("initial_unit"); }
            String id = MigrationProjection.mappingKey(MigrationObjectType.USER, diff.getString("sourceKey"));
            JSONObject existing = maps.get(id), data = snapshotCopy(existing == null ? planned.getJSONObject("data") : existing.getJSONObject("data"));
            data.put("initialRelationKey", selected); data.put("initialRelationSourceFingerprint", fresh.get("initialRelationSourceFingerprint"));
            data.put("operator", actor);
            if (existing == null) { store.insert(MigrationStoreDao.Kind.MAPPING, id, null, id, "CONFIRMED", data); }
            else { store.update(MigrationStoreDao.Kind.MAPPING, existing, "CONFIRMED", data); }
            store.update(MigrationStoreDao.Kind.COMPARISON, comparison, "RECOMPARE_REQUIRED", comparison.getJSONObject("data"));
            return JSONObject.of("requiresComparison", true);
        } catch (RuntimeException failure) { throw failure; }
        catch (Exception failure) { throw MigrationPolicy.error("source_changed"); }
    }

    private JSONObject decideInside(JSONObject request, String actor) { return decideInside(request, actor, true); }

    private JSONObject decideInside(JSONObject request, String actor, boolean invalidate) {
            if ("INITIAL_RELATION".equals(request.getString("decisionType"))) { return chooseInitialRelation(request, actor); }
            JSONObject configuration = ensureConfiguration(); ensureIdle(configuration);
            JSONObject item = requiredRecord(MigrationStoreDao.Kind.COMPARISON_ITEM, required(request, "itemId"));
            requireVersion(item, request, "version");
            JSONObject diff = item.getJSONObject("data");
            MigrationObjectType type = MigrationObjectType.valueOf(diff.getString("objectType"));
            if (diff.getString("sourceKey") == null || diff.getJSONObject("source") == null) { throw MigrationPolicy.error("unsupported"); }
            String disposition = required(request, "disposition");
            if (!Set.of("BIND", "CREATE", "IGNORE", "RESOLVE").contains(disposition)) { throw MigrationPolicy.error("unsupported"); }
            JSONObject freshTargets = new JSONObject(target.read(type));
            String targetKey = "BIND".equals(disposition) ? required(request, "targetKey") : diff.getString("targetKey");
            if (!"IGNORE".equals(disposition) && targetKey != null && !freshTargets.containsKey(targetKey)) { throw MigrationPolicy.error("scope_or_dependency"); }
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
            if (invalidate) { store.update(MigrationStoreDao.Kind.COMPARISON, comparison, "RECOMPARE_REQUIRED", comparison.getJSONObject("data")); }
            return JSONObject.of("requiresComparison", true);

    }

    private JSONObject groups(JSONObject request) {
        JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, required(request, "comparisonId"));
        var rows = comparisonRows(comparison.getString("id"), request.getBooleanValue("includeInactive"));
        var groups = MigrationWorkbench.groups(rows.stream().filter(r -> !"EXCLUDED".equals(r.getJSONObject("data").getJSONObject("preparation").getString("status"))).toList());
        Map<String, JSONObject> byId = new HashMap<>(); Map<String, String> dependencyNames = new HashMap<>();
        rows.forEach(row -> { byId.put(row.getString("id"), row); JSONObject d = row.getJSONObject("data");
            if (d.getString("sourceKey") != null) { dependencyNames.put(MigrationProjection.mappingKey(MigrationObjectType.valueOf(d.getString("objectType")), d.getString("sourceKey")), Objects.toString(d.get("label"), d.getString("sourceKey"))); }
        });
        var targets = target.read();
        for (JSONObject group : groups) {
            List<JSONObject> members = rows.stream().filter(r -> group.getString("groupId").equals(MigrationWorkbench.groupId(r)) && MigrationEvaluation.issue(r)).toList();
            group.put("summary", MigrationEffects.summary(members, false));
            Set<String> blockers = new LinkedHashSet<>();
            for (JSONObject row : members) {
                JSONObject d = row.getJSONObject("data");
                if (d.getJSONArray("dependencyBlockers") != null) { d.getJSONArray("dependencyBlockers").toJavaList(JSONObject.class).forEach(v -> blockers.add(Objects.toString(v.get("label"), v.getString("reason")))); }
            }
            group.put("blockers", blockers);
            List<JSONObject> candidates = new ArrayList<>();
            for (JSONObject member : members) {
                JSONObject d = member.getJSONObject("data"); var type = MigrationObjectType.valueOf(d.getString("objectType"));
                if (!"CATALOG".equals(d.getString("entityKind")) || d.getJSONArray("candidates") == null) { continue; }
                for (String key : d.getJSONArray("candidates").toJavaList(String.class)) {
                    JSONObject t = targets.get(type).get(key); if (t == null) { continue; }
                    String catalog = MigrationEffects.parts(key)[0];
                    List<JSONObject> children = rows.stream().filter(r -> Objects.equals(r.getJSONObject("data").getString("catalogKey"), d.getString("catalogKey")) && "ITEM".equals(r.getJSONObject("data").getString("entityKind")) && r.getJSONObject("data").get("source") != null).toList();
                    long conflicts = children.stream().filter(r -> {
                        JSONObject child = r.getJSONObject("data"); String[] parts = MigrationEffects.parts(child.getString("sourceKey"));
                        JSONObject current = targets.get(type).get(MigrationNativeAdapter.key(catalog, parts[1]));
                        return current != null && !MigrationDiff.same(child.getJSONObject("source").get("dataValue"), current.get("dataValue"));
                    }).count();
                    candidates.add(JSONObject.of("sourceKey", d.get("sourceKey"), "targetKey", key, "name", t.get("catalogName"), "catalogType", t.get("catalogType"),
                            "compatible", Objects.equals(d.getJSONObject("source").get("catalogType"), t.get("catalogType")), "meaningConflicts", conflicts));
                }
            }
            group.put("candidateDetails", candidates);
        }
        JSONObject configuration = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        return JSONObject.of("comparisonId", comparison.get("id"), "comparisonVersion", comparison.get("version"), "groups", groups,
                "dictionaryConfiguration", configuration == null ? new JSONObject() : configuration.getJSONObject("data"),
                "dictionarySummary", MigrationEffects.summary(rows.stream().filter(r -> MigrationScope.stage(r) == 1).toList(), false));
    }
    private JSONObject groupDecision(JSONObject request, String actor, boolean save) {
        return transaction(() -> groupDecisionInside(request, actor, save, true));
    }
    private JSONObject groupDecisionInside(JSONObject request, String actor, boolean save, boolean invalidate) {
            JSONObject configuration = save ? ensureConfiguration() : store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            if (configuration != null) { ensureIdle(configuration); }
            JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, required(request, "comparisonId"));
            requireVersion(comparison, request, "comparisonVersion");
            if (!"READY".equals(comparison.getString("state"))) { throw MigrationPolicy.error("stale"); }
            List<JSONObject> items = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, comparison.getString("id")).stream()
                    .filter(row -> required(request, "groupId").equals(MigrationWorkbench.groupId(row)))
                    .filter(row -> Set.of("CONFLICT", "MATCH_REQUIRED", "DEPENDENCY").contains(row.getString("state"))).toList();
            if (items.isEmpty()) { throw MigrationPolicy.error("not_found"); }
            String action = required(request, "decision");
            if (!Set.of("IGNORE", "BIND_UNIQUE", "SOURCE", "TARGET", "NEW_ID", "STATUS_T", "STATUS_F", "ROOT_PARENT").contains(action)) { throw MigrationPolicy.error("unsupported"); }
            String receipt = MigrationFingerprint.of(List.of(comparison.getString("id"), comparison.getLongValue("version"), items.stream().map(i -> i.getString("id")).sorted().toList(), action));
            if (!save) { return JSONObject.of("count", items.size(), "decision", action, "receipt", receipt, "samples", items.stream().limit(5).map(i -> i.getJSONObject("data")).toList()); }
            if (!receipt.equals(request.getString("receipt"))) { throw MigrationPolicy.error("stale"); }
            if (!Objects.equals(comparison.getJSONObject("data").getString("scriptDigest"), source.scriptDigest())) { throw MigrationPolicy.error("script_changed"); }
            if (action.startsWith("STATUS_") || "ROOT_PARENT".equals(action)) {
                JSONObject configRow = store.lockConfiguration(); JSONObject configData = configRow.getJSONObject("data");
                JSONObject rules = configData.getJSONObject("dictionaryRules"); if (rules == null) { rules = new JSONObject(); configData.put("dictionaryRules", rules); }
                for (JSONObject item : items) {
                    JSONObject data = item.getJSONObject("data"), extra = data.getJSONObject("extra");
                    String reason = data.getString("problem");
                    if (action.startsWith("STATUS_") && !"DICTIONARY_STATUS_SEMANTICS".equals(reason)
                            || "ROOT_PARENT".equals(action) && !Set.of("DICTIONARY_PARENT_MISSING", "DICTIONARY_CYCLE").contains(reason)) { throw MigrationPolicy.error("unsupported"); }
                    String kind = action.startsWith("STATUS_") ? "status" : "root";
                    rules.put(MigrationProjection.ruleKey(extra.getString("catalogcode"), kind, MigrationWorkbench.ruleValue(data)), JSONObject.of("catalog", extra.get("catalogcode"), "rawValue", MigrationWorkbench.ruleValue(data), "value", action.startsWith("STATUS_") ? action.substring(7) : "ROOT", "operator", actor, "comparisonId", comparison.getString("id")));
                }
                store.update(MigrationStoreDao.Kind.CONFIGURATION, configRow, "READY", configData);
            }
            for (JSONObject item : items) {
                if ("ROOT_PARENT".equals(action)) { continue; }
                JSONObject data = item.getJSONObject("data");
                JSONObject decision = JSONObject.of("itemId", item.get("id"), "version", item.get("version"), "disposition", "RESOLVE");
                if ("IGNORE".equals(action)) { decision.put("disposition", "IGNORE"); }
                else if ("BIND_UNIQUE".equals(action)) {
                    if (data.getJSONArray("candidates") == null || data.getJSONArray("candidates").size() != 1) { throw MigrationPolicy.error("scope_or_dependency"); }
                    decision.put("disposition", "BIND"); decision.put("targetKey", data.getJSONArray("candidates").getString(0));
                } else if (action.startsWith("STATUS_")) {
                    if (!"DICTIONARY_STATUS_SEMANTICS".equals(data.getString("problem"))) { throw MigrationPolicy.error("unsupported"); }
                    decision.put("semantics", JSONObject.of("dataStatus", action.substring(7)));
                } else if ("NEW_ID".equals(action)) {
                    if (!Set.of("PRIMARY_KEY_OCCUPIED", "INVALID_PRIMARY_KEY", "PRIMARY_KEY_EQUIVALENT").contains(Objects.toString(data.getString("problem"), ""))) { throw MigrationPolicy.error("unsupported"); }
                    MigrationObjectType type = MigrationObjectType.valueOf(data.getString("objectType"));
                    if (!Set.of(MigrationObjectType.USER, MigrationObjectType.UNIT, MigrationObjectType.ROLE, MigrationObjectType.DICTIONARY).contains(type)) { throw MigrationPolicy.error("unsupported"); }
                    String mapId = MigrationProjection.mappingKey(type, data.getString("sourceKey"));
                    JSONObject existing = store.read(MigrationStoreDao.Kind.MAPPING, mapId);
                    if (existing != null && existing.getJSONObject("data").get("sourceBaseline") != null) { throw MigrationPolicy.error("root_in_use"); }
                    String nextKey = UuidOpt.getUuidAsString22();
                    if (type == MigrationObjectType.DICTIONARY) {
                        String[] parts = com.alibaba.fastjson2.JSON.parseObject(data.getString("sourceKey"), String[].class);
                        String catalogKey = MigrationNativeAdapter.key(parts[0]);
                        String catalogMapId = MigrationProjection.mappingKey(type, catalogKey);
                        JSONObject catalogMap = store.read(MigrationStoreDao.Kind.MAPPING, catalogMapId);
                        boolean catalogCollision = "PRIMARY_KEY_OCCUPIED".equals(data.getString("problem")) || items.stream().anyMatch(i -> {
                            JSONObject d = i.getJSONObject("data");
                            return "DICTIONARY".equals(d.getString("objectType")) && com.alibaba.fastjson2.JSON.parseArray(d.getString("sourceKey")).size() == 1;
                        });
                        if (catalogCollision) {
                            if (catalogMap != null && catalogMap.getJSONObject("data").get("sourceBaseline") != null) { throw MigrationPolicy.error("root_in_use"); }
                            String catalog = catalogMap == null ? nextKey : com.alibaba.fastjson2.JSON.parseArray(catalogMap.getJSONObject("data").getString("targetKey")).getString(0);
                            if (catalogMap == null && parts.length == 2) {
                                store.insert(MigrationStoreDao.Kind.MAPPING, catalogMapId, null, catalogMapId, "PLANNED", JSONObject.of("objectType", type.name(), "sourceKey", catalogKey, "targetKey", MigrationNativeAdapter.key(catalog), "planned", true, "operator", actor));
                            }
                            nextKey = parts.length == 1 ? MigrationNativeAdapter.key(catalog) : MigrationNativeAdapter.key(catalog, parts[1]);
                        } else {
                            String catalog = catalogMap == null ? parts[0] : com.alibaba.fastjson2.JSON.parseArray(catalogMap.getJSONObject("data").getString("targetKey")).getString(0);
                            nextKey = MigrationNativeAdapter.key(catalog, nextKey);
                        }
                    }
                    JSONObject mapping = JSONObject.of("objectType", type.name(), "sourceKey", data.get("sourceKey"), "targetKey", nextKey, "planned", true, "operator", actor);
                    if (existing == null) { store.insert(MigrationStoreDao.Kind.MAPPING, mapId, null, mapId, "PLANNED", mapping); }
                    else { store.update(MigrationStoreDao.Kind.MAPPING, existing, "PLANNED", mapping); }
                    continue;
                } else {
                    if (data.get("target") == null) { throw MigrationPolicy.error("unsupported"); }
                    JSONObject fields = new JSONObject();
                    for (String field : data.getJSONObject("source").keySet()) { fields.put(field, action); }
                    decision.put("fields", fields);
                    if (data.getJSONObject("plannedMapping") != null && data.getJSONObject("plannedMapping").getLongValue("version") == 0) {
                        decision.put("disposition", "BIND"); decision.put("targetKey", data.get("targetKey"));
                    }
                }
                decideInside(decision, actor, false);
            }
            JSONObject latest = requiredRecord(MigrationStoreDao.Kind.COMPARISON, comparison.getString("id"));
            if (invalidate) { store.update(MigrationStoreDao.Kind.COMPARISON, latest, "STALE", latest.getJSONObject("data")); }
            return JSONObject.of("changed", items.size(), "requiresComparison", true);
    }
    private JSONObject batchRules(JSONObject request, String actor, boolean save) {
        // Preview takes no write locks and never persists provisional identities or configuration.
        Supplier<JSONObject> operation = () -> {
            JSONObject configuration = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            if (configuration != null) { ensureIdle(configuration); }
            JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, required(request, "comparisonId"));
            requireVersion(comparison, request, "comparisonVersion");
            if (!"READY".equals(comparison.getString("state")) || comparison.getJSONObject("data").getIntValue("schemaVersion") < 8) { throw MigrationPolicy.error("stale"); }
            JSONObject config = configuration == null ? JSONObject.of("roots", new JSONObject()) : configuration.getJSONObject("data");
            var originalMaps = mappings();
            var definition = source.definition();
            try (AutoCloseable pinned = source.pin(definition)) {
                var snapshot = source.read(); var targets = target.read(); String digest = source.scriptDigest();
                if (snapshot.values().stream().anyMatch(t -> !"READY".equals(t.getString("status")))) { throw MigrationPolicy.error("source_changed"); }
                if (!Objects.equals(comparison.getJSONObject("data").getString("scriptDigest"), digest)) { throw MigrationPolicy.error("script_changed"); }
                var originalRows = comparisonRows(comparison.getString("id"), request.getBooleanValue("includeInactive"));
                var freshRows = MigrationEvaluation.evaluate(comparison.getString("id"), digest, snapshot, originalMaps, config, targets, target);
                Map<String, JSONObject> freshById = new HashMap<>(); freshRows.forEach(r -> freshById.put(r.getString("id"), r));
                // Reject a changed source/target/mapping instead of applying a decision to an old sample.
                for (JSONObject old : originalRows) {
                    JSONObject od = old.getJSONObject("data"), fresh = freshById.get(old.getString("id"));
                    if (od.getString("sourceKey") == null || "SOURCE_REMOVED".equals(od.getString("problem"))) { continue; }
                    if (fresh == null) { throw MigrationPolicy.error("source_changed"); }
                    JSONObject fd = fresh.getJSONObject("data");
                    for (String field : List.of("sourceFingerprint", "targetFingerprint", "mappingVersion")) {
                        if (!MigrationDiff.same(od.get(field), fd.get(field))) { throw MigrationPolicy.error("stale"); }
                    }
                }
                var applied = MigrationRuleSimulation.apply(request, originalRows, config, originalMaps, targets, actor);
                var after = MigrationEvaluation.evaluate(comparison.getString("id"), digest, snapshot, applied.mappings(), applied.config(), targets, target);
                JSONObject requestBody = snapshotCopy(request); requestBody.remove("receipt");
                String receipt = MigrationFingerprint.of(Arrays.asList(requestBody, configuration, originalMaps, snapshot, targets, digest,
                        applied.config(), applied.mappings()));
                after = MigrationPreparation.decorate(MigrationEffects.decorate(after, request.getBooleanValue("includeInactive")), request.getBooleanValue("includeInactive"));
                JSONObject summary = ruleEffects(originalRows, after, applied, request.getBooleanValue("includeInactive"));
                summary.put("receipt", receipt);
                if (!save) { return summary; }
                if (!Objects.equals(receipt, request.getString("receipt"))) { throw MigrationPolicy.error("stale"); }
                JSONObject locked = ensureConfiguration(); ensureIdle(locked);
                if (configuration != null && locked.getLongValue("version") != configuration.getLongValue("version")) { throw MigrationPolicy.error("stale"); }
                store.update(MigrationStoreDao.Kind.CONFIGURATION, locked, "READY", applied.config());
                for (String id : applied.touched()) {
                    JSONObject existing = originalMaps.get(id), data = applied.mappings().get(id).getJSONObject("data");
                    if (existing == null) { store.insert(MigrationStoreDao.Kind.MAPPING, id, null, id, "CONFIRMED", data); }
                    else { store.update(MigrationStoreDao.Kind.MAPPING, existing, "CONFIRMED", data); }
                }
                store.update(MigrationStoreDao.Kind.COMPARISON, comparison, "STALE", comparison.getJSONObject("data"));
                summary.put("changed", applied.direct().size()); summary.put("requiresComparison", true);
                return summary;
            } catch (RuntimeException failure) { throw failure; }
            catch (Exception failure) { throw MigrationPolicy.error("source_changed"); }
        };
        // Join native manager reads in one read-only transaction instead of opening one per item.
        JSONObject result = save ? transaction(operation) : readTx.execute(status -> operation.get());
        if (save) { result.putAll(beginComparison(actor)); }
        return result;
    }
    private JSONObject ruleEffects(List<JSONObject> before, List<JSONObject> after, MigrationRuleSimulation.Result applied, boolean inactive) {
        List<JSONObject> beforeDict = before.stream().filter(r -> MigrationScope.stage(r) == 1).toList();
        List<JSONObject> afterDict = after.stream().filter(r -> MigrationScope.stage(r) == 1).toList();
        Set<String> beforeIssues = new HashSet<>(), afterIssues = new HashSet<>();
        beforeDict.stream().filter(MigrationEvaluation::issue).forEach(r -> beforeIssues.add(r.getString("id")));
        afterDict.stream().filter(MigrationEvaluation::issue).forEach(r -> afterIssues.add(r.getString("id")));
        long direct = beforeIssues.stream().filter(id -> !afterIssues.contains(id) && applied.direct().contains(id)).count();
        long linked = beforeIssues.stream().filter(id -> !afterIssues.contains(id) && !applied.direct().contains(id)).count();
        long newIssues = afterIssues.stream().filter(id -> !beforeIssues.contains(id)).count();
        Map<String, JSONObject> prior = new HashMap<>(); beforeDict.forEach(r -> prior.put(r.getString("id"), r));
        long changedReason = afterDict.stream().filter(MigrationEvaluation::issue).filter(r -> {
            JSONObject old = prior.get(r.getString("id")); return old != null && MigrationEvaluation.issue(old)
                    && !Objects.equals(old.getJSONObject("data").getOrDefault("problem", old.getString("state")), r.getJSONObject("data").getOrDefault("problem", r.getString("state")));
        }).count();
        List<JSONObject> affected = before.stream().filter(r -> applied.direct().contains(r.getString("id"))).toList();
        List<JSONObject> remaining = MigrationWorkbench.groups(afterDict);
        // Samples in the rule UI contain dictionary metadata only, not unrestricted configuration values.
        remaining.forEach(g -> g.remove("samples"));
        List<JSONObject> byStage = new ArrayList<>();
        for (int i = 1; i <= 6; i++) {
            final int stage = i;
            List<JSONObject> b = before.stream().filter(r -> MigrationScope.stage(r) == stage).toList(), a = after.stream().filter(r -> MigrationScope.stage(r) == stage).toList();
            Set<String> oldIssues = new HashSet<>(), newProblems = new HashSet<>();
            b.stream().filter(r -> MigrationEffects.issue(r, inactive)).forEach(r -> oldIssues.add(r.getString("id")));
            a.stream().filter(r -> MigrationEffects.issue(r, inactive)).forEach(r -> newProblems.add(r.getString("id")));
            byStage.add(JSONObject.of("stageId", stage, "before", MigrationEffects.summary(b, inactive), "after", MigrationEffects.summary(a, inactive),
                    "preparation", MigrationPreparation.summarize(after, JSONObject.of("kind", "STAGE", "stageId", stage), applied.mappings(), inactive),
                    "resolved", oldIssues.stream().filter(id -> !newProblems.contains(id)).count(), "newIssues", newProblems.stream().filter(id -> !oldIssues.contains(id)).count()));
        }
        return JSONObject.of("byStage", byStage, "count", applied.direct().size(), "groups", applied.groups(), "before", MigrationEffects.summary(beforeDict, inactive),
                "after", MigrationEffects.summary(afterDict, inactive), "affected", MigrationEffects.summary(affected, inactive),
                "directResolved", direct, "dependencyResolved", linked, "newIssues", newIssues, "changedReason", changedReason, "remainingGroups", remaining);
    }
    private JSONObject report(JSONObject request) {
        JSONObject run = requiredRecord(MigrationStoreDao.Kind.RUN, required(request, "runId"));
        return JSONObject.of("run", run, "results", store.list(MigrationStoreDao.Kind.RUN_ITEM, run.getString("id")), "exportedAt", new Date());
    }

    private List<JSONObject> comparisonRows(String id, boolean inactive) {
        return MigrationPreparation.decorate(MigrationEffects.decorate(store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, id), inactive), inactive);
    }
    private JSONObject normalizedScope(JSONObject request) {
        if (request.getJSONObject("scope") != null) { return request.getJSONObject("scope"); }
        if (request.containsKey("itemIds")) { return JSONObject.of("kind", "ITEMS", "itemIds", request.get("itemIds")); }
        String type = request.getString("objectType");
        if (type == null) { return JSONObject.of("kind", "ALL"); }
        MigrationObjectType.valueOf(type);
        return JSONObject.of("kind", "FILTER", "stageId", switch(type) { case "DICTIONARY", "POSITION" -> 1; case "UNIT" -> 2; case "USER" -> 3; case "ROLE" -> 4; case "USER_UNIT" -> 5; default -> 6; }, "filter", JSONObject.of("objectType", type));
    }
    private MigrationScope.Plan resolve(JSONObject request) {
        return MigrationScope.resolve(comparisonRows(required(request, "comparisonId"), request.getBooleanValue("includeInactive")), normalizedScope(request), mappings(), request.getBooleanValue("includeInactive"));
    }
    private JSONObject workspace(JSONObject request) {
        JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, required(request, "comparisonId"));
        int stage = request.getIntValue("stageId"); if (stage < 1 || stage > 6) { throw MigrationPolicy.error("invalid_request"); }
        boolean inactive = request.getBooleanValue("includeInactive");
        List<JSONObject> all = comparisonRows(comparison.getString("id"), inactive);
        List<JSONObject> rows = all.stream().filter(r -> MigrationScope.stage(r) == stage).toList();
        List<JSONObject> units = all.stream().filter(r -> MigrationScope.stage(r) == 2).toList();
        List<JSONObject> groupRows = rows;
        if (request.getJSONObject("filter") != null && !request.getJSONObject("filter").isEmpty()) { groupRows = MigrationScope.select(all, JSONObject.of("kind", "FILTER", "stageId", stage, "filter", request.getJSONObject("filter"))); }
        return JSONObject.of("comparisonId", comparison.get("id"), "comparisonVersion", comparison.get("version"), "stageId", stage,
                "summary", MigrationEffects.summary(rows, inactive), "rangeSummary", MigrationEffects.summary(groupRows, inactive),
                "collections", MigrationEffects.collections(all, stage, inactive), "rangeCollections", MigrationEffects.collections(groupRows, stage, inactive), "units", units, "groups", MigrationWorkbench.groups(groupRows.stream().filter(r -> !"EXCLUDED".equals(r.getJSONObject("data").getJSONObject("preparation").getString("status"))).toList()),
                "preparation", MigrationPreparation.summarize(all, JSONObject.of("kind", request.getJSONObject("filter") == null || request.getJSONObject("filter").isEmpty() ? "STAGE" : "FILTER", "stageId", stage, "filter", request.getJSONObject("filter")), mappings(), inactive),
                "stagePreparation", MigrationPreparation.summarize(all, JSONObject.of("kind", "STAGE", "stageId", stage), mappings(), inactive));
    }
    private JSONObject effects(JSONObject request) {
        List<JSONObject> rows;
        boolean actual = request.getString("runId") != null;
        if (actual) {
            String runId = required(request, "runId"); requiredRecord(MigrationStoreDao.Kind.RUN, runId);
            rows = store.list(MigrationStoreDao.Kind.RUN_ITEM, runId);
            for (JSONObject row : rows) { row.getJSONObject("data").put("action", MigrationEffects.action(row, true)); }
        } else {
            requiredRecord(MigrationStoreDao.Kind.COMPARISON, required(request, "comparisonId"));
            rows = comparisonRows(request.getString("comparisonId"), request.getBooleanValue("includeInactive"));
        }
        List<JSONObject> selected = MigrationScope.select(rows, normalizedScope(request));
        String entityKind = request.getString("entityKind");
        if (entityKind != null) { selected = selected.stream().filter(r -> entityKind.equals(r.getJSONObject("data").getString("entityKind"))).toList(); }
        JSONObject response = page(selected, request);
        if (actual) {
            Map<String, JSONObject> facets = new LinkedHashMap<>();
            for (JSONObject row : rows) {
                JSONObject d = row.getJSONObject("data"); int stage = MigrationScope.stage(row);
                String key = stage == 1 ? d.getString("catalogKey") : stage == 5 ? d.getString("userKey") : stage == 6 ? d.getString("roleKey") : null;
                if (key != null) { facets.putIfAbsent(stage + ":" + key, JSONObject.of("stageId", stage, "key", key, "name", stage == 1 ? d.getString("catalogName") : d.getOrDefault("groupName", key))); }
            }
            response.put("facets", facets.values());
        }
        return response;
    }
    private JSONObject preview(JSONObject request) {
        JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, required(request, "comparisonId"));
        requireVersion(comparison, request, "comparisonVersion");
        if (!"READY".equals(comparison.getString("state")) || comparison.getJSONObject("data").getIntValue("schemaVersion") < 8) { throw MigrationPolicy.error("stale"); }
        if (!Objects.equals(comparison.getJSONObject("data").getString("scriptDigest"), source.scriptDigest())) { throw MigrationPolicy.error("script_changed"); }
        JSONObject configRow = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        JSONObject config = configRow == null ? JSONObject.of("roots", new JSONObject()) : withoutActiveRun(configRow.getJSONObject("data"));
        MigrationScope.Plan plan = resolve(request);
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (JSONObject item : plan.rows()) {
            counts.merge(item.getString("state"), 1, Integer::sum);
            if (plan.blocked().containsKey(item.getString("id"))) { item.getJSONObject("data").put("scopeBlockReason", plan.blocked().get(item.getString("id"))); }
            String fingerprint = item.getJSONObject("data").getString("configurationFingerprint");
            if (fingerprint != null && !fingerprint.equals(MigrationFingerprint.of(config))) { throw MigrationPolicy.error("stale"); }
        }
        boolean inactive = request.getBooleanValue("includeInactive");
        JSONObject actions = MigrationEffects.summary(plan.rows(), inactive).getJSONObject("actions");
        long executable = plan.rows().stream().filter(i -> MigrationScope.executable(i, inactive) && !plan.blocked().containsKey(i.getString("id"))).count();
        String digest = MigrationFingerprint.of(Arrays.asList(comparison.getString("id"), comparison.getLongValue("version"), source.scriptDigest(), config, normalizedScope(request), inactive,
                plan.rows().stream().map(i -> i.getString("id") + ":" + i.getLongValue("version")).sorted().toList(), plan.blocked()));
        List<JSONObject> stages = new ArrayList<>();
        for (int step = 1; step <= 6; step++) { int stage = step; List<JSONObject> rows = plan.rows().stream().filter(r -> MigrationScope.stage(r) == stage).toList(); if (!rows.isEmpty()) { stages.add(JSONObject.of("stageId", stage, "summary", MigrationEffects.summary(rows, inactive))); } }
        return JSONObject.of("counts", counts, "actions", actions, "executable", executable, "skipped", plan.rows().size() - executable, "total", plan.rows().size(),
                "directCount", plan.directIds().size(), "dependencyCount", plan.rows().size() - plan.directIds().size(), "blocked", plan.blocked(),
                "stages", stages, "catalogs", MigrationEffects.collections(plan.rows(), 1, inactive), "scope", normalizedScope(request), "planDigest", digest,
                "comparisonId", comparison.getString("id"), "comparisonVersion", comparison.getLongValue("version"),
                "preparation", MigrationPreparation.summarize(comparisonRows(comparison.getString("id"), inactive), normalizedScope(request), mappings(), inactive));
    }

    private JSONObject beginRun(JSONObject request, String actor) {
        String key = required(request, "idempotencyKey");
        String id = MigrationFingerprint.of(List.of(MigrationPolicy.APPLICATION, key));
        String requestHash = MigrationFingerprint.of(request);
        JSONObject response = transaction(() -> {
            JSONObject configuration = ensureConfiguration();
            JSONObject previous = store.read(MigrationStoreDao.Kind.RUN, id);
            if (previous != null) {
                if (!requestHash.equals(previous.getJSONObject("data").getString("requestFingerprint"))) { throw MigrationPolicy.error("idempotency"); }
                return JSONObject.of("runId", id, "existing", true);
            }
            ensureIdle(configuration); JSONObject scope = preview(request);
            if ((request.containsKey("scope") || request.containsKey("planDigest")) && !Objects.equals(scope.getString("planDigest"), request.getString("planDigest"))) { throw MigrationPolicy.error("stale"); }
            if (request.containsKey("scope") && scope.getLongValue("executable") == 0) { throw MigrationPolicy.error("not_found"); }
            MigrationScope.Plan resolved = resolve(request);
            JSONObject data = JSONObject.of("operator", actor, "owner", owner, "request", request,
                    "requestFingerprint", requestHash, "summary", scope, "createdAt", new Date(), "heartbeatAt", System.currentTimeMillis());
            data.put("targetAppGeneration", target.captureTargetProjectGeneration(actor));
            data.put("resolvedItemIds", resolved.rows().stream().map(i -> i.getString("id")).toList()); data.put("scopeBlocked", resolved.blocked());
            data.put("total", resolved.rows().size()); data.put("completed", 0);
            store.insert(MigrationStoreDao.Kind.RUN, id, null, id, "QUEUED", data);
            controls.create(id);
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
            if (!Set.of("QUEUED", "RUNNING", "PAUSED").contains(batch.getString("state")) || checkpoint(runId)) { return; }
            JSONObject request = batch.getJSONObject("data").getJSONObject("request");
            String actor = batch.getJSONObject("data").getString("operator");
            authorize(MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, actor);
            transaction(() -> { JSONObject current = requiredRecord(MigrationStoreDao.Kind.RUN, runId); JSONObject data = current.getJSONObject("data"); data.put("owner", owner); data.put("heartbeatAt", System.currentTimeMillis()); store.update(MigrationStoreDao.Kind.RUN, current, "RUNNING", data); return null; });
            Set<String> resolved = batch.getJSONObject("data").getJSONArray("resolvedItemIds") == null ? null : new HashSet<>(batch.getJSONObject("data").getJSONArray("resolvedItemIds").toJavaList(String.class));
            List<JSONObject> items = resolved == null ? new ArrayList<>(selected(request)) : new ArrayList<>(comparisonRows(required(request, "comparisonId"), request.getBooleanValue("includeInactive")).stream().filter(i -> resolved.contains(i.getString("id"))).toList());
            JSONObject blocked = batch.getJSONObject("data").getJSONObject("scopeBlocked");
            if (blocked != null) { for (JSONObject item : items) { if (blocked.containsKey(item.getString("id"))) { item.getJSONObject("data").put("scopeBlockReason", blocked.get(item.getString("id"))); } } }
            Map<String, Integer> depths = new HashMap<>();
            for (JSONObject item : items) { depths.put(item.getString("id"), dependencyDepth(item.getJSONObject("data"), items)); }
            items.sort(Comparator.comparingInt((JSONObject i) -> MigrationObjectType.valueOf(i.getJSONObject("data").getString("objectType")).ordinal())
                    .thenComparingInt(i -> depths.get(i.getString("id"))));
            for (int offset = 0; offset < items.size();) {
                if (Thread.currentThread().isInterrupted()) { throw new InterruptedException(); }
                if (checkpoint(runId)) { return; }
                int step = stageNumber(items.get(offset)); int end = offset;
                while (end < items.size() && end < offset + 200 && stageNumber(items.get(end)) == step) { end++; }
                List<JSONObject> chunk = new ArrayList<>(items.subList(offset, end).stream().filter(i -> store.read(MigrationStoreDao.Kind.RUN_ITEM, MigrationFingerprint.of(List.of(runId, i.getString("id"))), runId) == null).toList());
                if (chunk.isEmpty()) { offset = end; continue; }
                transaction(() -> { updateProgress(runId, items.size(), step); store.stageJob(runId, step, "RUNNING", JSONObject.of("owner", owner, "heartbeatAt", System.currentTimeMillis())); return null; });
                var definition = source.definition();
                try (AutoCloseable scope = source.pin(definition)) {
                    var snapshot = source.read();
                    if (snapshot.values().stream().anyMatch(table -> !"READY".equals(table.getString("status")))) { throw new org.springframework.dao.DataAccessResourceFailureException(MigrationPolicy.error("source_changed").getMessage()); }
                    if (executeChunk(runId, chunk, snapshot, actor, request.getBooleanValue("includeInactive"), items.size(), step)) { return; }
                }
                if (checkpoint(runId)) { return; }
                if (end == items.size() || stageNumber(items.get(end)) != step) {
                    transaction(() -> {
                        List<JSONObject> results = store.list(MigrationStoreDao.Kind.RUN_ITEM, runId);
                        boolean failed = results.stream().anyMatch(result -> "FAILED".equals(result.getString("state")) && stageNumber(result) == step);
                        store.stageJob(runId, step, failed ? "PARTIAL" : "COMPLETED", JSONObject.of("heartbeatAt", System.currentTimeMillis())); return null;
                    });
                }
                offset = end;
            }
            String refreshId = transaction(() -> {
                JSONObject completed = requiredRecord(MigrationStoreDao.Kind.RUN, runId); JSONObject data = completed.getJSONObject("data");
                data.put("completedAt", new Date());
                boolean failed = store.list(MigrationStoreDao.Kind.RUN_ITEM, runId).stream().anyMatch(r -> "FAILED".equals(r.getString("state")));
                boolean issues = data.getIntValue("issueSkipped") > 0;
                store.update(MigrationStoreDao.Kind.RUN, completed, failed ? "PARTIAL" : issues ? "COMPLETED_WITH_ISSUES" : "COMPLETED", data);
                controls.finish(runId); release(runId); return scheduleComparison(runId);
            });
            worker.submit(() -> compare(refreshId));
        } catch (Exception failure) {
            failBatch(MigrationStoreDao.Kind.RUN, runId, "RUN_INTERRUPTED", failure);
            String refreshId = transaction(() -> { controls.finish(runId); release(runId); return scheduleComparison(runId); });
            if (!worker.isShutdown()) { worker.submit(() -> compare(refreshId)); }
        }
    }

    private static JSONObject snapshotCopy(JSONObject value) {
        return JSONObject.parseObject(com.alibaba.fastjson2.JSON.toJSONString(value, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
    }

    private static boolean issueSkipped(JSONObject result) {
        JSONObject data = result.getJSONObject("data");
        return "SKIPPED".equals(result.getString("state")) && !"PRESERVE".equals(data.getString("action"))
                && !Set.of("INACTIVE_EXCLUDED", "IGNORED", "HISTORICAL", "NEW").contains(Objects.toString(data.getString("reason"), ""));
    }

    private JSONObject runView(String id) {
        JSONObject run = requiredRecord(MigrationStoreDao.Kind.RUN, id); JSONObject data = run.getJSONObject("data");
        JSONObject control = controls.read(id);
        if (control != null) {
            // Commands and operator details stay server-side; only actionable control state is public.
            data.put("controlVersion", control.getLongValue("controlVersion"));
            data.put("controlRequestedAt", control.get("requestedAt"));
            if (!control.getBooleanValue("finished") && Set.of("QUEUED", "RUNNING", "PAUSED").contains(run.getString("state"))) {
                if ("STOP".equals(control.getString("desired"))) { run.put("state", "STOPPING"); }
                else if ("PAUSE".equals(control.getString("desired")) && !"PAUSED".equals(run.getString("state"))) { run.put("state", "PAUSING"); }
                else if ("RUN".equals(control.getString("desired")) && "PAUSED".equals(run.getString("state"))) { run.put("state", "RESUMING"); }
            }
        }
        data.put("controlAvailable", control != null);
        if (!data.containsKey("issueSkipped")) {
            var results = store.list(MigrationStoreDao.Kind.RUN_ITEM, id);
            data.put("issueSkipped", results.stream().filter(MigrationManager::issueSkipped).count());
            data.put("excluded", results.stream().filter(r -> Set.of("INACTIVE_EXCLUDED", "NEW").contains(Objects.toString(r.getJSONObject("data").getString("reason"), ""))).count());
        }
        data.put("remaining", Math.max(0, data.getIntValue("total") - data.getIntValue("completed")));
        if (data.getString("refreshComparisonId") != null) {
            JSONObject comparison = store.read(MigrationStoreDao.Kind.COMPARISON, data.getString("refreshComparisonId"));
            data.put("refreshComparisonState", comparison == null ? "FAILED" : comparison.getString("state"));
        }
        return run;
    }

    private JSONObject control(String action, JSONObject request, String actor) {
        String id = required(request, "runId"), commandId = required(request, "commandId");
        if (!request.containsKey("controlVersion")) { throw MigrationPolicy.error("invalid_request"); }
        JSONObject run = requiredRecord(MigrationStoreDao.Kind.RUN, id);
        JSONObject previous = controls.read(id);
        boolean repeat = previous != null && previous.getJSONObject("commands").containsKey(commandId);
        if ("resume".equals(action) && !repeat) { validateResume(run); }
        transaction(() -> controls.command(id, action, commandId, request.getLongValue("controlVersion"), actor, run.getString("state")));
        if (!repeat && "resume".equals(action)) { worker.submit(() -> run(id)); }
        if ("stop".equals(action)) { worker.submit(() -> checkpoint(id)); }
        return runView(id);
    }

    private void validateResume(JSONObject run) {
        if (!"PAUSED".equals(run.getString("state"))) { throw MigrationPolicy.error("control_state"); }
        JSONObject request = run.getJSONObject("data").getJSONObject("request");
        JSONObject comparison = requiredRecord(MigrationStoreDao.Kind.COMPARISON, request.getString("comparisonId"));
        JSONObject config = requiredRecord(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        if (!Objects.equals(comparison.getJSONObject("data").get("scriptDigest"), source.scriptDigest())
                || !Objects.equals(comparison.getJSONObject("data").get("configurationFingerprint"), MigrationFingerprint.of(withoutActiveRun(config.getJSONObject("data"))))) { throw MigrationPolicy.error("resume_changed"); }
        var snapshot = source.read();
        if (snapshot.values().stream().anyMatch(v -> !"READY".equals(v.getString("status")))) { throw MigrationPolicy.error("resume_changed"); }
        Set<String> selected = new HashSet<>(run.getJSONObject("data").getJSONArray("resolvedItemIds").toJavaList(String.class));
        List<JSONObject> rows = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, comparison.getString("id"));
        var currentMappings = mappings(); var targets = target.read();
        for (JSONObject row : rows) {
            JSONObject data = row.getJSONObject("data"); JSONObject planned = data.getJSONObject("plannedMapping");
            if (planned != null) { currentMappings.putIfAbsent(planned.getString("id"), snapshotCopy(planned)); }
        }
        Map<String, JSONObject> projected = new HashMap<>();
        for (JSONObject row : MigrationProjection.project(snapshot, currentMappings, config.getJSONObject("data"))) {
            projected.put(MigrationProjection.mappingKey(MigrationObjectType.valueOf(row.getString("objectType")), row.getString("sourceKey")), row);
        }
        for (JSONObject row : rows) {
            if (!selected.contains(row.getString("id")) || !executable(row, request.getBooleanValue("includeInactive"))
                    || store.read(MigrationStoreDao.Kind.RUN_ITEM, MigrationFingerprint.of(List.of(run.getString("id"), row.getString("id"))), run.getString("id")) != null) { continue; }
            JSONObject old = row.getJSONObject("data"); MigrationObjectType type = MigrationObjectType.valueOf(old.getString("objectType"));
            String key = MigrationProjection.mappingKey(type, old.getString("sourceKey")); JSONObject current = projected.get(key);
            if (current == null) { throw MigrationPolicy.error("resume_changed"); }
            JSONObject fresh = MigrationComparison.compare(current, targets.get(type), currentMappings);
            JSONObject mapping = currentMappings.get(key);
            boolean inRun = mapping != null && run.getString("id").equals(mapping.getJSONObject("data").getString("runId"));
            if (!MigrationDiff.same(old.get("sourceFingerprint"), fresh.get("sourceFingerprint"))
                    || !inRun && (!MigrationDiff.same(old.get("targetFingerprint"), fresh.get("targetFingerprint")) || !MigrationDiff.same(old.get("mappingVersion"), fresh.get("mappingVersion")))
                    || inRun && !Set.of("EQUAL", "TARGET_PRESERVED").contains(fresh.getString("status"))) { throw MigrationPolicy.error("resume_changed"); }
        }
    }

    /** Returns true only after acknowledging the command at a committed batch boundary. */
    private boolean checkpoint(String id) {
        JSONObject control = controls.read(id);
        if (control == null || control.getBooleanValue("finished") || "RUN".equals(control.getString("desired"))) { return false; }
        String next = "STOP".equals(control.getString("desired")) ? "STOPPED" : "PAUSED";
        String refreshId = transaction(() -> {
            JSONObject run = requiredRecord(MigrationStoreDao.Kind.RUN, id);
            if (!Set.of("QUEUED", "RUNNING", "PAUSED").contains(run.getString("state"))) { return null; }
            JSONObject data = run.getJSONObject("data"); data.put("controlAcknowledgedAt", new Date());
            if ("PAUSED".equals(next) && "PAUSED".equals(run.getString("state"))) { return null; }
            if ("STOPPED".equals(next)) { data.put("completedAt", new Date()); }
            store.update(MigrationStoreDao.Kind.RUN, run, next, data);
            if (data.getIntValue("stage") > 0) { store.stageJob(id, data.getIntValue("stage"), next, JSONObject.of("completed", data.get("completed"))); }
            if ("STOPPED".equals(next)) { controls.finish(id); release(id); return scheduleComparison(id); }
            return null;
        });
        if (refreshId != null) { worker.submit(() -> compare(refreshId)); }
        return true;
    }

    /** The final result, stale marker and linked refresh are committed together, once per run. */
    private String scheduleComparison(String runId) {
        JSONObject run = requiredRecord(MigrationStoreDao.Kind.RUN, runId); JSONObject data = run.getJSONObject("data");
        if (data.getString("refreshComparisonId") != null) { return data.getString("refreshComparisonId"); }
        String id = UuidOpt.getUuidAsString22();
        JSONObject old = requiredRecord(MigrationStoreDao.Kind.COMPARISON, data.getJSONObject("request").getString("comparisonId"));
        JSONObject oldData = old.getJSONObject("data"); oldData.put("staleAfterRunId", runId);
        store.update(MigrationStoreDao.Kind.COMPARISON, old, "STALE", oldData);
        store.insert(MigrationStoreDao.Kind.COMPARISON, id, null, id, "RUNNING", JSONObject.of("operator", data.get("operator"), "owner", owner, "afterRunId", runId));
        data.put("refreshComparisonId", id); store.update(MigrationStoreDao.Kind.RUN, run, run.getString("state"), data);
        return id;
    }

    private static int stageNumber(JSONObject item) {
        return switch (MigrationObjectType.valueOf(item.getJSONObject("data").getString("objectType"))) {
            case DICTIONARY, POSITION -> 1; case UNIT -> 2; case USER -> 3; case ROLE -> 4; case USER_UNIT -> 5; case USER_ROLE -> 6;
        };
    }
    private boolean executeChunk(String runId, List<JSONObject> items, Map<LegacyMigrationReader.Table, JSONObject> snapshot,
                              String actor, boolean includeInactive, int total, int step) {
        if (checkpoint(runId)) { return true; }
        JSONObject runData = requiredRecord(MigrationStoreDao.Kind.RUN, runId).getJSONObject("data");
        String expectedGeneration = runData.get("targetAppGeneration") instanceof String value ? value : null;
        if (step == 1 && (expectedGeneration == null || !expectedGeneration.matches("0|[1-9][0-9]*")))
            throw MigrationPolicy.error("project_generation_required");
        try {
            transaction(() -> {
                Supplier<Void> work = () -> {
                    for (JSONObject item : items) {
                        String resultId = MigrationFingerprint.of(List.of(runId, item.getString("id")));
                        executeItem(runId, resultId, item, snapshot, actor, includeInactive);
                    }
                    updateProgress(runId, total, step); return null;
                };
                return step == 1 ? target.withResourceConfiguration(expectedGeneration, actor, work) : work.get();
            });
        } catch (RuntimeException failure) {
            if (failure instanceof org.springframework.dao.TransientDataAccessException
                    || failure instanceof org.springframework.dao.DataAccessResourceFailureException
                    || failure instanceof org.springframework.transaction.TransactionException) { throw failure; }
            if (items.size() > 1) {
                int mid = items.size() / 2;
                if (executeChunk(runId, items.subList(0, mid), snapshot, actor, includeInactive, total, step)) { return true; }
                return executeChunk(runId, items.subList(mid, items.size()), snapshot, actor, includeInactive, total, step);
            }
            transaction(() -> {
                JSONObject item = items.get(0); String resultId = MigrationFingerprint.of(List.of(runId, item.getString("id")));
                if (store.read(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId) == null) {
                    store.insert(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId, resultId, "FAILED", JSONObject.of("itemId", item.getString("id"), "objectType", item.getJSONObject("data").getString("objectType"), "sourceKey", item.getJSONObject("data").get("sourceKey"), "action", "FAILED", "label", item.getJSONObject("data").get("label"), "catalogKey", item.getJSONObject("data").get("catalogKey"), "category", item.getJSONObject("data").get("category"), "entityKind", item.getJSONObject("data").get("entityKind"), "unitKey", item.getJSONObject("data").get("unitKey"), "userKey", item.getJSONObject("data").get("userKey"), "roleKey", item.getJSONObject("data").get("roleKey"), "before", item.getJSONObject("data").get("target"), "beforeDisplay", item.getJSONObject("data").get("targetDisplay"), "errorCode", failure instanceof org.springframework.dao.DuplicateKeyException ? "PRIMARY_KEY_EQUIVALENT" : failure instanceof com.centit.support.common.ObjectException ? "ITEM_RECOMPARE_REQUIRED" : "NATIVE_WRITE_FAILED", "failureType", failure.getClass().getSimpleName(), "failureReason", failure instanceof com.centit.support.common.ObjectException ? failure.getMessage() : "NATIVE_WRITE_FAILED"));
                }
                updateProgress(runId, total, step); return null;
            });
        }
        return checkpoint(runId);
    }
    private void updateProgress(String runId, int total, int step) {
        store.lockConfiguration(); JSONObject progress = requiredRecord(MigrationStoreDao.Kind.RUN, runId); JSONObject data = progress.getJSONObject("data");
        var results = store.list(MigrationStoreDao.Kind.RUN_ITEM, runId); Map<String, Integer> counts = new LinkedHashMap<>();
        for (JSONObject result : results) { counts.merge(result.getString("state"), 1, Integer::sum); }
        data.put("completed", results.size()); data.put("total", total); data.put("counts", counts); JSONObject actions = new JSONObject(); for (JSONObject result : results) { String action = MigrationEffects.action(result, true); actions.put(action, actions.getIntValue(action) + 1); } data.put("actions", actions); data.put("stage", step); data.put("heartbeatAt", System.currentTimeMillis());
        data.put("issueSkipped", results.stream().filter(MigrationManager::issueSkipped).count());
        data.put("excluded", results.stream().filter(r -> "INACTIVE_EXCLUDED".equals(r.getJSONObject("data").getString("reason"))).count());
        data.put("remaining", Math.max(0, total - results.size()));
        store.update(MigrationStoreDao.Kind.RUN, progress, "RUNNING", data);
    }

    private void executeItem(String runId, String resultId, JSONObject item,
                             Map<LegacyMigrationReader.Table, JSONObject> currentSource, String actor, boolean includeInactive) {
        authorize(MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, actor);
        JSONObject configuration = store.lockConfiguration();
        if (!runId.equals(configuration.getJSONObject("data").getString("activeRun"))) { throw MigrationPolicy.error("stale"); }
        if (store.read(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId) != null) { return; }
        // Transaction rollback cannot undo mutations to Java objects retained by the split/retry loop.
        JSONObject old = snapshotCopy(item.getJSONObject("data"));
        MigrationObjectType type = MigrationObjectType.valueOf(old.getString("objectType"));
        JSONObject outcome = JSONObject.of("itemId", item.getString("id"), "objectType", type.name(), "sourceKey", old.getString("sourceKey"), "before", old.get("target"));
        for (String field : List.of("label", "identityLabel", "entityKind", "catalogKey", "catalogCode", "catalogName", "category", "unitKey", "userKey", "roleKey", "groupName", "createdWithUser")) { outcome.put(field, old.get(field)); }
        outcome.put("source", old.get("source")); outcome.put("beforeDisplay", old.get("targetDisplay"));
        outcome.put("action", MigrationEffects.action(item, includeInactive));
        if (!executable(item, includeInactive) || old.getString("scopeBlockReason") != null) {
            outcome.put("action", "TARGET_ONLY".equals(item.getString("state")) ? "PRESERVE" : "SKIP");
            outcome.put("reason", old.getString("scopeBlockReason") != null ? old.getString("scopeBlockReason") : old.getString("problem") != null ? old.getString("problem") : !includeInactive && !old.getBooleanValue("active") && !"TARGET_ONLY".equals(item.getString("state")) ? "INACTIVE_EXCLUDED" : item.getString("state"));
            outcome.put("problem", old.get("problem")); outcome.put("dependencies", old.get("dependencies"));
            store.insert(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId, resultId, "SKIPPED", outcome); return;
        }
        var completedMappings = mappings();
        if (old.getJSONArray("dependencies") != null) {
            for (String dependency : old.getJSONArray("dependencies").toJavaList(String.class)) {
                JSONObject linked = completedMappings.get(dependency);
                if (linked == null || linked.getJSONObject("data").getBooleanValue("planned")) {
                    outcome.put("action", "SKIP"); outcome.put("reason", "DEPENDENCY_NOT_COMPLETED"); outcome.put("dependency", dependency);
                    store.insert(MigrationStoreDao.Kind.RUN_ITEM, resultId, runId, resultId, "SKIPPED", outcome); return;
                }
            }
        }
        target.lock(type, old.getString("targetKey"), old.getJSONObject("source"));
        var mappings = completedMappings;
        JSONObject plannedMapping = old.getJSONObject("plannedMapping");
        String ownMappingId = MigrationProjection.mappingKey(type, old.getString("sourceKey"));
        if (!mappings.containsKey(ownMappingId) && plannedMapping != null) { mappings.put(ownMappingId, plannedMapping); }
        if (!Objects.equals(old.getString("scriptDigest"), source.scriptDigest())) { throw MigrationPolicy.error("script_changed"); }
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
        if (!Objects.equals(old.get("configurationFingerprint"), MigrationFingerprint.of(withoutActiveRun(configuration.getJSONObject("data"))))) { throw MigrationPolicy.error("stale"); }
        if (!Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(fresh.getString("status"))) { throw MigrationPolicy.error("stale"); }
        outcome.put("before", fresh.get("target"));
        if (mappedInThisRun) { outcome.put("beforeDisplay", fresh.get("target")); }
        String targetKey = fresh.getString("targetKey");
        String mappingId = MigrationProjection.mappingKey(type, old.getString("sourceKey"));
        JSONObject mapping = mappings.get(mappingId);
        JSONObject mapData = mapping == null ? new JSONObject() : mapping.getJSONObject("data");
        JSONObject initial = null;
        if (type == MigrationObjectType.USER && (targetKey == null || mapData.getBooleanValue("planned"))) {
            String initialKey = mapData.getString("initialRelationKey");
            JSONObject currentUser = MigrationProjection.rows(currentSource, LegacyMigrationReader.Table.USER).stream().filter(r -> Objects.equals(r.get("usercode"), old.get("sourceKey"))).findFirst().orElseThrow(() -> MigrationPolicy.error("source_changed"));
            List<JSONObject> memberships = MigrationProjection.rows(currentSource, LegacyMigrationReader.Table.USER_UNIT).stream().filter(r -> Objects.equals(r.get("usercode"), old.get("sourceKey"))).toList();
            if (!Objects.equals(mapData.getString("initialRelationSourceFingerprint"), MigrationInitialRelation.fingerprint(currentUser, memberships))) { throw MigrationPolicy.error("source_changed"); }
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
            JSONObject runData = requiredRecord(MigrationStoreDao.Kind.RUN, runId).getJSONObject("data");
            String expectedGeneration = runData.get("targetAppGeneration") instanceof String value ? value : null;
            if (expectedGeneration == null) throw MigrationPolicy.error("project_generation_required");
            target.associateCatalog(com.alibaba.fastjson2.JSON.parseArray(targetKey).getString(0), actor, expectedGeneration);
        }
        JSONObject after = target.read(type).get(targetKey);
        mapData.remove("planned"); mapData.put("runId", runId);
        mapData.put("objectType", type.name()); mapData.put("sourceKey", old.getString("sourceKey")); mapData.put("targetKey", targetKey);
        JSONObject nextSourceBaseline = snapshotCopy(fresh.getJSONObject("source"));
        JSONObject nextTargetBaseline = after == null ? new JSONObject() : snapshotCopy(after);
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
        if (mapping == null || mapping.getLongValue("version") == 0) { store.insert(MigrationStoreDao.Kind.MAPPING, mappingId, null, mappingId, "SYNCED", mapData); }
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
            outcome.put("initialRelation", matches.get(0).getKey()); outcome.put("initialRelationAfter", matches.get(0).getValue());
        }
        outcome.put("after", after); outcome.put("targetKey", targetKey);
        outcome.put("action", switch(fresh.getString("status")) { case "NEW" -> "CREATE"; case "UPDATE" -> "UPDATE"; case "TARGET_PRESERVED" -> "PRESERVE"; default -> "UNCHANGED"; });
        if (after == null) { throw MigrationPolicy.error("target_changed"); }
        JSONObject afterDisplay = snapshotCopy(after); afterDisplay.keySet().removeIf(k -> k.startsWith("_"));
        for (String field : List.of("parentUnit", "unitCode", "userCode", "roleCode", "userStation", "userRank", "unitType")) {
            if (old.getJSONObject("expectedAfter") != null && old.getJSONObject("expectedDisplay") != null && MigrationDiff.same(after.get(field), old.getJSONObject("expectedAfter").get(field)) && after.containsKey(field)) {
                afterDisplay.put(field, old.getJSONObject("expectedDisplay").get(field));
            }
        }
        if (outcome.getJSONObject("initialRelationAfter") != null) { afterDisplay.put("initialRelations", List.of(outcome.getJSONObject("initialRelationAfter"))); }
        outcome.put("afterDisplay", afterDisplay);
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
        if (Set.of("QUEUED", "RUNNING", "PAUSED").contains(oldRun.getString("state"))) { throw MigrationPolicy.error("busy"); }
        if (Objects.equals(required(request, "comparisonId"), oldRun.getJSONObject("data").getJSONObject("request").getString("comparisonId"))) {
            throw MigrationPolicy.error("stale");
        }
        Set<String> succeeded = new HashSet<>();
        for (JSONObject result : store.list(MigrationStoreDao.Kind.RUN_ITEM, oldRun.getString("id"))) {
            if ("SUCCESS".equals(result.getString("state"))) { succeeded.add(result.getJSONObject("data").getString("itemId")); }
        }
        Set<String> unfinished = new HashSet<>();
        JSONObject oldRequest = oldRun.getJSONObject("data").getJSONObject("request");
        var frozenIds = oldRun.getJSONObject("data").getJSONArray("resolvedItemIds");
        List<JSONObject> oldItems = frozenIds == null ? selected(oldRequest) : store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, oldRequest.getString("comparisonId")).stream().filter(i -> frozenIds.contains(i.getString("id"))).toList();
        for (JSONObject item : oldItems) {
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
        if (request.containsKey("scope") || request.containsKey("planDigest")) { retryRequest.put("scope", JSONObject.of("kind", "ITEMS", "itemIds", retryItems)); }
        retryRequest.remove("previewOnly");
        if (request.getBooleanValue("previewOnly")) { return preview(retryRequest); }
        return beginRun(retryRequest, actor);
    }

    private static boolean executable(JSONObject item, boolean includeInactive) {
        return Set.of("NEW", "UPDATE", "EQUAL", "TARGET_PRESERVED").contains(item.getString("state"))
                && (item.getJSONObject("data").getBooleanValue("active") || includeInactive);
    }

    private List<JSONObject> selected(JSONObject request) {
        return resolve(request).rows();
    }
    private static JSONObject page(List<JSONObject> rows, JSONObject request) {
        int page = Math.max(1, request.getIntValue("pageNo", 1)); int size = Math.max(1, Math.min(200, request.getIntValue("pageSize", 20)));
        int from = (int) Math.min((long) (page - 1) * size, rows.size()); int to = Math.min(from + size, rows.size());
        return JSONObject.of("objList", rows.subList(from, to), "pageDesc", JSONObject.of("pageNo", page, "pageSize", size, "totalRows", rows.size()));
    }
    private JSONObject list(MigrationStoreDao.Kind kind, String parent, JSONObject request) {
        int page = Math.max(1, request.getIntValue("pageNo", 1)); int size = Math.max(1, Math.min(200, request.getIntValue("pageSize", 20)));
        String status = request.getString("status"); String type = request.getString("objectType"); String query = request.getString("query");
        List<JSONObject> rows = store.list(kind, parent).stream().filter(r -> status == null || status.equals(r.getString("state")))
                .filter(r -> type == null || type.equals(r.getJSONObject("data").getString("objectType")))
                .filter(r -> request.getString("groupId") == null || request.getString("groupId").equals(MigrationWorkbench.groupId(r)))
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
            if (!"PAUSED".equals(run.getString("state")) && !owner.equals(data.getString("owner")) && System.currentTimeMillis() - data.getLongValue("heartbeatAt") > 90000) {
                data.put("errorCode", "PROCESS_INTERRUPTED_RECOMPARE_REQUIRED");
                store.update(MigrationStoreDao.Kind.RUN, run, "INTERRUPTED", data);
                if (data.getIntValue("stage") > 0) { store.stageJob(id, data.getIntValue("stage"), "INTERRUPTED", JSONObject.of("errorCode", "PROCESS_INTERRUPTED_RECOMPARE_REQUIRED")); }
                controls.finish(id); release(id);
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
            store.update(kind, batch, "FAILED", data);
            if (kind == MigrationStoreDao.Kind.RUN && data.getIntValue("stage") > 0) { store.stageJob(id, data.getIntValue("stage"), "FAILED", JSONObject.of("errorCode", reason)); }
            return null; });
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
