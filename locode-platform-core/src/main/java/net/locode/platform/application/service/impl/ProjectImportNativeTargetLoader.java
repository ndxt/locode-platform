package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportApplyManager.SourceIdentity;
import net.locode.platform.application.service.ProjectImportMappingTargetLoader;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.service.PagePublicationDigest;
import net.locode.platform.resource.dao.*;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.workflow.dao.*;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 实际目标平台库的唯一typed读取器；按精确键批量读，摘要由预检与最终来源映射共同使用。 */
@Component
@Transactional(readOnly = true)
public class ProjectImportNativeTargetLoader implements ProjectImportMappingTargetLoader {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ModuleInfoDao modules;
    @Autowired private PageDraftDao pageDrafts;
    @Autowired private PageDefineDao pages;
    @Autowired private OptApiDraftDao apiDrafts;
    @Autowired private OptApiInfoDao apis;
    @Autowired private FlowInfoDao flows;
    @Autowired private NodeInfoDao nodes;
    @Autowired private FlowTransitionDao transitions;
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private RoleInfoDao roles;
    @Autowired private RolePowerDao powers;
    @Autowired private OptDataScopeDao scopes;
    @Autowired private FlowRoleDefineDao flowRoles;
    @Autowired private FlowOrganizeDefineDao flowOrganizes;
    @Autowired private FlowStageDefineDao flowStages;
    @Autowired private FlowVariableDefineDao flowVariables;
    @Autowired private I18nMessageDao messages;
    @Autowired private TableStructDao tableDrafts;
    @Autowired private MetaTableDao tables;
    @Autowired private MetaColumnDao columns;
    @Autowired private MetaRelationDao relations;
    @Autowired private OntologyDefineDao ontologies;
    @Autowired private OntologyDependencyDao ontologyDependencies;
    @Autowired private ProjectImportOntologyDrafts ontologyDrafts;
    @Autowired private ApplicationResourcesDao resources;
    @Autowired private DataCatalogDao catalogs;

    private static final Map<String, List<String>> FIELDS = Map.ofEntries(
            Map.entry("catalog", List.of("catalogCode")), Map.entry("module", List.of("moduleId")), Map.entry("page", List.of("pageId")), Map.entry("api", List.of("optApiId")),
            Map.entry("flow", List.of("flowCode")), Map.entry("document", List.of("docId")), Map.entry("ontology", List.of("ontologyId")),
            Map.entry("table", List.of("tableId")), Map.entry("relation", List.of("relationId")), Map.entry("role", List.of("roleCode")),
            Map.entry("data-scope", List.of("optScopeCode")), Map.entry("i18n", List.of("applicationId", "msgKey")),
            Map.entry("flow-role", List.of("moduleId", "roleCode")), Map.entry("flow-organize", List.of("moduleId", "roleCode")),
            Map.entry("flow-stage", List.of("moduleId", "stageCode")), Map.entry("flow-variable", List.of("moduleId", "varName")));

    public record NativeTarget(TypedKey key, boolean authorized, boolean keyCapacityVerified, boolean existing,
                               boolean deleted, String allowedAccess, String contentDigest,
                               List<ProjectImportDefinition> definitions,
                               boolean multipleSourceBindingsAllowed) {
        public NativeTarget { definitions = List.copyOf(definitions); }
    }

    @Override
    public Map<ImportMappingObjectKey, TargetProof> loadTargets(ApplicationInfo application, List<ImportMappingObjectKey> keys, boolean currentRead) {
        List<TypedKey> typed = keys.stream().map(key -> new TypedKey(key.kind(), key.keyJson())).toList();
        Map<TypedKey, NativeTarget> loaded = loadNativeTargets(application, typed, currentRead); Map<ImportMappingObjectKey, TargetProof> result = new LinkedHashMap<>();
        for (ImportMappingObjectKey key : keys) {
            NativeTarget target = loaded.get(new TypedKey(key.kind(), key.keyJson()));
            if (target != null)
                result.put(key, new TargetProof(application.getTopUnit(), application.getApplicationId(), application.getProjectIdentity(), key,
                        target.authorized() ? target.contentDigest() : null, target.deleted(), target.multipleSourceBindingsAllowed(),
                        target.authorized() ? ProjectImportSourceIdentity.actualSourceId(key.kind(), target.definitions()) : null,
                        target.existing(), target.authorized() && target.keyCapacityVerified()));
        }
        return Map.copyOf(result);
    }

    public Map<TypedKey, NativeTarget> loadNativeTargets(ApplicationInfo application, List<TypedKey> keys) {
        return loadNativeTargets(application, keys, false);
    }

    public record SourceIdentityTarget(SourceIdentity evidence, TypedKey target) { }

    /** Native SOURCE_ID lookup is scoped to the authorized target; global PK collisions remain global. */
    SourceIdentityTarget sourceIdentityTarget(ApplicationInfo application, TypedKey source,
                                               List<ProjectImportDefinition> definitions, boolean currentRead) {
        String sourceId = ProjectImportSourceIdentity.sourceId(source, definitions);
        if (sourceId == null) return null;
        // Original global PK occupancy chooses an ID during preview only. Never lock a foreign source row while holding the target app lock.
        NativeTarget original = currentRead ? null : loadNativeTargets(application, List.of(source), false).get(source);
        if (!currentRead && original == null) throw invalid();
        Set<TypedKey> matches = new LinkedHashSet<>();
        String field = FIELDS.get(source.kind()).get(0);
        for (BaseDaoImpl<?, ?> dao : daos(source.kind())) {
            // Formal metadata has no SOURCE_ID and is never a lineage write target.
            if (dao == tables) continue;
            if (!ProjectImportNativeKeys.fits(dao, "sourceId", sourceId)) throw invalid();
            if ("table".equals(source.kind())) continue; // Global/shared table staging is resolved only by proved bindings.
            String table = dao.getPoClass().getAnnotation(jakarta.persistence.Table.class).name();
            String sql = "select * from " + table + ("catalog".equals(source.kind()) ? " where TOP_UNIT=? and SOURCE_ID=?" : " where APPLICATION_ID=? and SOURCE_ID=?");
            List<Object> parameters = new ArrayList<>(List.of("catalog".equals(source.kind()) ? application.getTopUnit() : application.getApplicationId(), sourceId));
            if (!Set.of("module", "catalog").contains(source.kind())) { sql += " and TOP_UNIT=?"; parameters.add(application.getTopUnit()); }
            String primary = columnName(dao, field);
            for (Object row : ProjectImportNativeKeys.safe(dao.listObjectsBySql(sql + (currentRead ? " order by " + primary + " for update" : ""), parameters.toArray()))) {
                JSONObject body = ProjectImportNativeKeys.entity(row);
                if (!sourceId.equals(body.getString("sourceId"))) throw invalid(); // A collation alias is not equal provenance.
                matches.add(TypedKey.of(source.kind(), JSONObject.of(field, body.getString(field))));
            }
        }
        if (matches.size() > 1) throw invalid();
        TypedKey target = matches.isEmpty() ? null : matches.iterator().next();
        if (target != null) {
            NativeTarget actual = loadNativeTargets(application, List.of(target), currentRead).get(target);
            if (actual == null || !actual.authorized() || !actual.keyCapacityVerified() || !actual.existing()
                    || !sourceId.equals(ProjectImportSourceIdentity.actualSourceId(source.kind(), actual.definitions()))) throw invalid();
        }
        return new SourceIdentityTarget(new SourceIdentity(sourceId, target != null, original != null && original.existing()), target);
    }

    private static String columnName(BaseDaoImpl<?, ?> dao, String field) {
        try { return dao.getPoClass().getDeclaredField(field).getAnnotation(jakarta.persistence.Column.class).name(); }
        catch (ReflectiveOperationException error) { throw invalid(); }
    }

    Map<TypedKey, NativeTarget> loadNativeTargets(ApplicationInfo application, List<TypedKey> keys, boolean currentRead) {
        return loadNativeTargets(application, keys, currentRead, null, ProjectImportNativeKeys.ReadMode.DEFAULT);
    }

    /** Restore verifies native row ownership without treating historical module references as readiness checks. */
    Map<TypedKey, NativeTarget> loadRestoreNativeTargets(ApplicationInfo application, List<TypedKey> keys,
                                                        List<ProjectImportDefinition> source, boolean currentRead) {
        if (source == null || source.size() > 10000) throw invalid();
        return loadNativeTargets(application, keys, currentRead, source, ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT);
    }

    private Map<TypedKey, NativeTarget> loadNativeTargets(ApplicationInfo application, List<TypedKey> keys,
                                                         boolean currentRead, List<ProjectImportDefinition> restoreSource, ProjectImportNativeKeys.ReadMode mode) {
        if (application == null || application.getApplicationId() == null || application.getTopUnit() == null || keys == null || keys.size() > 10000) throw invalid();
        ApplicationInfo actual = currentRead ? applications.getApplicationForUpdate(application.getApplicationId()) : applications.getObjectById(application.getApplicationId());
        if (actual == null || !"T".equals(actual.getAppStatus()) || !Objects.equals(actual.getTopUnit(), application.getTopUnit()) || !Objects.equals(actual.getProjectIdentity(), application.getProjectIdentity())) throw invalid();
        Map<TypedKey, List<ProjectImportDefinition>> definitions = new LinkedHashMap<>(); Set<TypedKey> fits = new HashSet<>(), existing = new HashSet<>();
        loadDefinitions(new LinkedHashSet<>(keys), definitions, fits, existing, currentRead, mode);
        // Resolve actual ownership via referenced native module/API/role/table rows, never via package claims.
        Set<TypedKey> related = new LinkedHashSet<>();
        List<ProjectImportDefinition> ownershipRows = new ArrayList<>(); definitions.values().forEach(ownershipRows::addAll);
        if (restoreSource != null) ownershipRows.addAll(restoreSource);
        for (ProjectImportDefinition definition : ownershipRows) {
            JSONObject body = definition.body(); add(related, "module", "moduleId", body.getString("moduleId"));
            if ("relation".equals(definition.sourceKey().kind())) { add(related, "table", "tableId", body.getString("parentTableId")); add(related, "table", "tableId", body.getString("childTableId")); }
            if (power(definition.sourceKey())) {
                add(related, "role", "roleCode", body.getString("roleCode"));
                if ("A".equals(body.getString("powerType"))) add(related, "api", "optApiId", body.getString("optApiId"));
                else if ("M".equals(body.getString("powerType"))) add(related, "module", "moduleId", body.getString("optApiId"));
            }
        }
        related.removeAll(definitions.keySet()); loadDefinitions(related, definitions, fits, existing, currentRead, mode);
        Set<TypedKey> relatedModules = new LinkedHashSet<>();
        for (List<ProjectImportDefinition> values : definitions.values()) for (ProjectImportDefinition definition : values) add(relatedModules, "module", "moduleId", definition.body().getString("moduleId"));
        relatedModules.removeAll(definitions.keySet()); loadDefinitions(relatedModules, definitions, fits, existing, currentRead, mode);
        Map<String, String> serviceAccess = serviceAccess(application, definitions, currentRead);
        enrichFlows(definitions, currentRead, mode);
        enrichOntologies(definitions, currentRead);
        if (mode == ProjectImportNativeKeys.ReadMode.DEFAULT) enrichTables(definitions, currentRead);
        Map<TypedKey, List<ProjectImportDefinition>> ownership = definitions;
        if (restoreSource != null) {
            ownership = new LinkedHashMap<>(definitions);
            for (ProjectImportDefinition source : restoreSource) {
                String kind = source.sourceKey().kind(); JSONObject body = source.body();
                if (!Set.of("api", "module", "role").contains(kind) || power(source.sourceKey()) || !"PROJECT".equals(source.scope())
                        || !("api".equals(kind) ? "DRAFT" : "CURRENT").equals(source.state())
                        || !application.getApplicationId().equals(body.getString("applicationId"))
                        || body.get("topUnit") != null && !application.getTopUnit().equals(body.getString("topUnit"))) continue;
                // Actual rows always win: a source body cannot authorize a foreign original-key collision.
                if (!existing.contains(source.sourceKey()) && fits.contains(source.sourceKey()))
                    ownership.put(source.sourceKey(), List.of(source));
            }
        }
        Map<TypedKey, List<ProjectImportDefinition>> ownershipFacts = ownership;
        Map<TypedKey, List<ProjectImportDefinition>> sourcePowers = new LinkedHashMap<>();
        if (restoreSource != null) for (ProjectImportDefinition source : restoreSource) if (power(source.sourceKey()))
            sourcePowers.computeIfAbsent(source.sourceKey(), ignored -> new ArrayList<>()).add(source);
        Map<TypedKey, NativeTarget> result = new LinkedHashMap<>();
        for (TypedKey key : new LinkedHashSet<>(keys)) {
            if (Set.of("directory", "file-node").contains(key.kind())) continue;
            if (!supported(key)) continue;
            List<ProjectImportDefinition> values = definitions.getOrDefault(key, List.of());
            boolean owned = values.isEmpty() || values.stream().allMatch(value -> authorized(application, value, ownershipFacts, serviceAccess, restoreSource != null));
            if (restoreSource != null && power(key)) owned &= sourcePowers.getOrDefault(key, List.of()).stream()
                    .allMatch(value -> authorized(application, value, ownershipFacts, serviceAccess, true));
            List<ProjectImportDefinition> digestValues = mode == ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT && Set.of("page", "api", "flow", "table").contains(key.kind())
                    ? values.stream().filter(value -> "DRAFT".equals(value.state())).toList() : values;
            List<ProjectImportDefinition> current = currentDefinitions(values); boolean deleted = current.stream().anyMatch(value -> Boolean.TRUE.equals(value.body().get("deleted")) || "ontology".equals(key.kind()) && "deprecated".equals(value.body().getString("publishState")));
            String access = "table".equals(key.kind()) || "relation".equals(key.kind()) ? tableAccess(key, values, definitions, serviceAccess) : "W";
            boolean multiple = mode == ProjectImportNativeKeys.ReadMode.DEFAULT && owned && (
                    "role".equals(key.kind()) && !power(key)
                    || "table".equals(key.kind()) && values.stream().anyMatch(value -> "FORMAL_BASELINE".equals(value.state()))
                    || "module".equals(key.kind()) && current.size() == 1 && "C".equals(current.get(0).body().getString("moduleType"))
                    && modules.requireCommonModuleId(application.getApplicationId()).equals(key.key().getString("moduleId")));
            String digest = digestValues.isEmpty() ? null : portableDigest(key.kind(), digestValues);
            if (owned && !values.isEmpty() && "ontology".equals(key.kind())) {
                List<JSONObject> drafts = new ArrayList<>();
                values.stream().map(value -> value.body().getString("moduleId")).distinct().sorted()
                        .forEach(module -> drafts.addAll(ontologyDrafts.currentDrafts(application.getApplicationId(), module, currentRead)));
                digest = ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(JSONObject.of("formalDigest", digest,
                        "draftsDigest", ontologyDraftDigest(drafts))));
            }
            result.put(key, new NativeTarget(key, owned, fits.contains(key), existing.contains(key), deleted, access, digest, values, multiple));
        }
        result.putAll(workspaceTargets(application, keys, currentRead));
        return Map.copyOf(result);
    }

    void lockGlobalTargets(List<TypedKey> keys) {
        lockGlobalTargets(keys, ProjectImportNativeKeys.ReadMode.DEFAULT);
    }

    void lockRestoreTargets(List<TypedKey> keys) {
        lockGlobalTargets(keys, ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT);
    }

    private void lockGlobalTargets(List<TypedKey> keys, ProjectImportNativeKeys.ReadMode mode) {
        List<TypedKey> roleKeys = keys.stream().filter(key -> "role".equals(key.kind()))
                .map(key -> TypedKey.of("role", JSONObject.of("roleCode", key.key().getString("roleCode")))).distinct().toList();
        ProjectImportNativeKeys.load(roles, roleKeys, List.of("roleCode"), true);
        if (mode == ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT) {
            ProjectImportNativeKeys.load(tableDrafts, keys.stream().filter(key -> "table".equals(key.kind())).toList(), List.of("tableId"), true, mode);
            return;
        }
        List<TypedKey> relationKeys = keys.stream().filter(key -> "relation".equals(key.kind())).toList();
        ProjectImportNativeKeys.Loaded discoveredRelations = ProjectImportNativeKeys.load(relations, relationKeys, List.of("relationId"), false);
        Set<TypedKey> tableKeys = new LinkedHashSet<>(keys.stream().filter(key -> "table".equals(key.kind())).toList());
        discoveredRelations.rows().values().forEach(rows -> rows.forEach(body -> { add(tableKeys, "table", "tableId", body.getString("parentTableId")); add(tableKeys, "table", "tableId", body.getString("childTableId")); }));
        ProjectImportNativeKeys.load(tableDrafts, tableKeys, List.of("tableId"), true);
        ProjectImportNativeKeys.load(tables, tableKeys, List.of("tableId"), true);
        Set<String> tableIds = new TreeSet<>(); tableKeys.forEach(key -> tableIds.add(key.key().getString("tableId")));
        if (!tableIds.isEmpty()) columns.listObjectsBySql("select * from F_META_COLUMN where TABLE_ID in (" + placeholders(tableIds.size()) + ") order by TABLE_ID,COLUMN_NAME for update", tableIds.toArray());
        List<String> relationIds = relationKeys.stream().map(key -> key.key().getString("relationId")).distinct().sorted().toList();
        List<String> clauses = new ArrayList<>(); List<Object> parameters = new ArrayList<>();
        if (!relationIds.isEmpty()) { clauses.add("RELATION_ID in (" + placeholders(relationIds.size()) + ")"); parameters.addAll(relationIds); }
        if (!tableIds.isEmpty()) {
            clauses.add("PARENT_TABLE_ID in (" + placeholders(tableIds.size()) + ")"); parameters.addAll(tableIds);
            clauses.add("CHILD_TABLE_ID in (" + placeholders(tableIds.size()) + ")"); parameters.addAll(tableIds);
        }
        Map<TypedKey, List<JSONObject>> lockedExplicit = new LinkedHashMap<>();
        if (!clauses.isEmpty()) for (Object row : ProjectImportNativeKeys.safe(relations.listObjectsBySql(
                "select * from F_META_RELATION where " + String.join(" or ", clauses) + " order by RELATION_ID for update", parameters.toArray()))) {
            JSONObject body = ProjectImportNativeKeys.entity(row); TypedKey key = TypedKey.of("relation", JSONObject.of("relationId", body.getString("relationId")));
            if (relationKeys.contains(key)) lockedExplicit.computeIfAbsent(key, ignored -> new ArrayList<>()).add(body);
        }
        if (!relationEndpoints(discoveredRelations.rows()).equals(relationEndpoints(lockedExplicit))) throw invalid();
    }

    private static Map<TypedKey, List<String>> relationEndpoints(Map<TypedKey, List<JSONObject>> values) {
        Map<TypedKey, List<String>> result = new LinkedHashMap<>();
        values.forEach((key, rows) -> result.put(key, rows.stream().map(body -> ProjectArchiveSupport.canonicalBytes(
                JSONObject.of("relationId", body.get("relationId"), "parentTableId", body.get("parentTableId"), "childTableId", body.get("childTableId"))))
                .map(bytes -> new String(bytes, java.nio.charset.StandardCharsets.UTF_8)).sorted().toList()));
        return result;
    }

    private void loadDefinitions(Set<TypedKey> keys, Map<TypedKey, List<ProjectImportDefinition>> target, Set<TypedKey> fits, Set<TypedKey> existing,
                                 boolean currentRead, ProjectImportNativeKeys.ReadMode mode) {
        Map<String, Set<TypedKey>> groups = new LinkedHashMap<>();
        for (TypedKey key : keys) if (supported(key)) groups.computeIfAbsent(key.kind() + (power(key) ? "-power" : ""), ignored -> new LinkedHashSet<>()).add(key);
        for (Map.Entry<String, Set<TypedKey>> group : groups.entrySet()) {
            String kind = group.getValue().iterator().next().kind(); List<String> fields = "role-power".equals(group.getKey()) ? List.of("roleCode", "optApiId") : FIELDS.get(kind);
            Set<TypedKey> groupFits = new HashSet<>(group.getValue());
            List<BaseDaoImpl<?, ?>> domainDaos = mode == ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT && "table".equals(kind) ? List.of(tableDrafts) : daos(group.getKey());
            for (BaseDaoImpl<?, ?> dao : domainDaos) {
                ProjectImportNativeKeys.ReadMode queryMode = mode == ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT && (dao == pages || dao == apis)
                        ? ProjectImportNativeKeys.ReadMode.RESTORE_OWNERSHIP : mode;
                ProjectImportNativeKeys.Loaded loaded = ProjectImportNativeKeys.load(dao, group.getValue(), fields, currentRead, queryMode);
                if (queryMode != ProjectImportNativeKeys.ReadMode.RESTORE_OWNERSHIP) groupFits.retainAll(loaded.fits());
                existing.addAll(loaded.rows().keySet());
                loaded.rows().forEach((key, rows) -> {
                    target.computeIfAbsent(key, ignored -> new ArrayList<>());
                    for (JSONObject row : rows) {
                        String state = dao == pageDrafts || dao == apiDrafts || dao == tableDrafts ? "DRAFT" : dao == pages || dao == apis ? "PUBLISHED" : dao == tables || dao == relations ? "FORMAL_BASELINE" : "CURRENT";
                        String version = "DRAFT".equals(state) ? "0" : null;
                        if (dao == flows) { version = row.getString("flowVersion"); state = "0".equals(version) ? "DRAFT" : "PUBLISHED"; }
                        if (dao == ontologies) { version = row.getString("version"); state = "0".equals(version) ? "DRAFT" : "PUBLISHED"; }
                        if (dao == documents && ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(row.getString("docType"))) version = "0";
                        if (dao == pages && mode == ProjectImportNativeKeys.ReadMode.DEFAULT) version = PagePublicationDigest.digest(row.toJavaObject(PageDefine.class));
                        if (dao == apis && mode == ProjectImportNativeKeys.ReadMode.DEFAULT) version = ApiPublicationDigest.digest(row.toJavaObject(OptApiInfo.class));
                        String scope = "role".equals(kind) && !power(key) && !"S".equals(row.getString("roleType"))
                                && !(mode == ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT && StringUtils.isNotBlank(row.getString("applicationId"))) ? "TENANT" : "PROJECT";
                        target.get(key).add(new ProjectImportDefinition(key, state, version, scope, Set.of("api", "flow").contains(kind) ? kind : null, JSON.toJSONString(row, JSONWriter.Feature.WriteMapNullValue)));
                    }
                });
            }
            fits.addAll(groupFits);
        }
    }

    private List<BaseDaoImpl<?, ?>> daos(String group) {
        return switch (group) {
            case "catalog" -> List.of(catalogs); case "module" -> List.of(modules); case "page" -> List.of(pageDrafts, pages); case "api" -> List.of(apiDrafts, apis); case "flow" -> List.of(flows);
            case "document" -> List.of(documents); case "ontology" -> List.of(ontologies); case "table" -> List.of(tableDrafts, tables); case "relation" -> List.of(relations);
            case "role" -> List.of(roles); case "role-power" -> List.of(powers); case "data-scope" -> List.of(scopes); case "i18n" -> List.of(messages);
            case "flow-role" -> List.of(flowRoles); case "flow-organize" -> List.of(flowOrganizes); case "flow-stage" -> List.of(flowStages); case "flow-variable" -> List.of(flowVariables); default -> throw invalid();
        };
    }
    private static boolean supported(TypedKey key) { return FIELDS.containsKey(key.kind()); }
    private static boolean power(TypedKey key) { return "role".equals(key.kind()) && key.key().containsKey("optApiId"); }
    private static void add(Set<TypedKey> keys, String kind, String field, String id) { if (id != null && !id.isBlank()) keys.add(TypedKey.of(kind, JSONObject.of(field, id))); }

    private static boolean authorized(ApplicationInfo app, ProjectImportDefinition definition, Map<TypedKey, List<ProjectImportDefinition>> all, Map<String, String> services) {
        return authorized(app, definition, all, services, false);
    }

    private static boolean authorized(ApplicationInfo app, ProjectImportDefinition definition, Map<TypedKey, List<ProjectImportDefinition>> all,
                                      Map<String, String> services, boolean restoreOwnership) {
        JSONObject body = definition.body(); String kind = definition.sourceKey().kind();
        if (restoreOwnership && Set.of("page", "api", "flow").contains(kind))
            return app.getApplicationId().equals(body.getString("applicationId"))
                    && (body.get("topUnit") == null || app.getTopUnit().equals(body.getString("topUnit")));
        if (restoreOwnership && "document".equals(kind))
            return app.getApplicationId().equals(body.getString("applicationId"))
                    && (body.get("topUnit") == null || app.getTopUnit().equals(body.getString("topUnit")));
        if (restoreOwnership && "role".equals(kind) && !power(definition.sourceKey()) && StringUtils.isNotBlank(body.getString("applicationId")))
            return projectRoleOwned(app, definition);
        if ("catalog".equals(kind)) return app.getTopUnit().equals(body.getString("topUnit"));
        if ("module".equals(kind)) return app.getApplicationId().equals(body.getString("applicationId"));
        if ("role".equals(kind) && !power(definition.sourceKey()))
            return body.toJavaObject(RoleInfo.class).isAssignableToApplication(app.getApplicationId(), app.getTopUnit());
        if (power(definition.sourceKey())) {
            TypedKey role = TypedKey.of("role", JSONObject.of("roleCode", body.getString("roleCode")));
            List<ProjectImportDefinition> roleRows = all.getOrDefault(role, List.of());
            boolean projectRole = restoreOwnership && !roleRows.isEmpty() && roleRows.stream().allMatch(value -> projectRoleOwned(app, value));
            String type = body.getString("powerType"); if (!Set.of("A", "M").contains(String.valueOf(type))) return projectRole;
            TypedKey owner = TypedKey.of("A".equals(type) ? "api" : "module", JSONObject.of("A".equals(type) ? "optApiId" : "moduleId", body.getString("optApiId")));
            List<ProjectImportDefinition> ownerRows = all.getOrDefault(owner, List.of());
            if (projectRole) return !all.containsKey(owner) || !ownerRows.isEmpty()
                    && ownerRows.stream().allMatch(value -> authorized(app, value, all, services, true));
            return !all.getOrDefault(role, List.of()).isEmpty() && !all.getOrDefault(owner, List.of()).isEmpty()
                    && all.get(role).stream().allMatch(value -> authorized(app, value, all, services, restoreOwnership))
                    && all.get(owner).stream().allMatch(value -> authorized(app, value, all, services, restoreOwnership));
        }
        if ("table".equals(kind)) return services.containsKey(body.getString("serviceId"));
        if ("relation".equals(kind)) return tableOwned(app, body.getString("parentTableId"), all, services) && tableOwned(app, body.getString("childTableId"), all, services);
        if (body.containsKey("applicationId") && !app.getApplicationId().equals(body.getString("applicationId"))) return false;
        if (body.containsKey("topUnit") && !app.getTopUnit().equals(body.getString("topUnit"))) return false;
        String module = body.getString("moduleId");
        if (Set.of("document", "page", "api").contains(kind) && ProjectSnapshotReferences.applicationRootPaths(kind, body).contains("$.moduleId"))
            return app.getApplicationId().equals(body.getString("applicationId"));
        if ("i18n".equals(kind)) return app.getApplicationId().equals(body.getString("applicationId"));
        if (module == null || module.isBlank()) return Set.of("document", "page").contains(kind) && app.getApplicationId().equals(body.getString("applicationId"));
        return all.getOrDefault(TypedKey.of("module", JSONObject.of("moduleId", module)), List.of()).stream().anyMatch(value -> app.getApplicationId().equals(value.body().getString("applicationId")));
    }
    private static boolean projectRoleOwned(ApplicationInfo app, ProjectImportDefinition role) {
        JSONObject body = role.body();
        return app.getApplicationId().equals(body.getString("applicationId"))
                && (body.get("topUnit") == null || app.getTopUnit().equals(body.getString("topUnit")));
    }
    private static boolean tableOwned(ApplicationInfo app, String id, Map<TypedKey, List<ProjectImportDefinition>> all, Map<String, String> services) {
        if (id == null) return false; List<ProjectImportDefinition> values = all.getOrDefault(TypedKey.of("table", JSONObject.of("tableId", id)), List.of());
        return values.stream().anyMatch(value -> "FORMAL_BASELINE".equals(value.state()) && authorized(app, value, all, services));
    }
    private Map<String, String> serviceAccess(ApplicationInfo app, Map<TypedKey, List<ProjectImportDefinition>> definitions, boolean currentRead) {
        Set<String> ids = new LinkedHashSet<>(); for (List<ProjectImportDefinition> values : definitions.values()) for (ProjectImportDefinition value : values) if ("table".equals(value.sourceKey().kind()) && value.body().getString("serviceId") != null) ids.add(value.body().getString("serviceId"));
        if (ids.isEmpty()) return Map.of(); Map<String, String> result = new LinkedHashMap<>(); List<Object> parameters = new ArrayList<>(List.of(app.getApplicationId(), app.getTopUnit(), app.getTopUnit())); parameters.addAll(ids);
        String sql = "select ar.* from F_APPLICATION_RESOURCES ar join F_DATA_SERVICE ds on ds.SERVICE_ID=ar.RESOURCE_ID where ar.APPLICATION_ID=? and ar.TOP_UNIT=? and ds.TOP_UNIT=? and ds.SERVICE_TYPE='D' and ar.RESOURCE_TYPE='1' and ar.RESOURCE_ID in (" + placeholders(ids.size()) + ")";
        for (net.locode.platform.application.po.ApplicationResources row : ProjectImportNativeKeys.safe(resources.listObjectsBySql(sql + (currentRead ? " order by ar.RESOURCE_ID for update" : ""), parameters.toArray()))) if (Set.of("R", "W").contains(String.valueOf(row.getAssociationType()))) result.merge(row.getResourceId(), row.getAssociationType(), (a, b) -> "R".equals(a) || "R".equals(b) ? "R" : "W");
        return result;
    }
    private static String tableAccess(TypedKey key, List<ProjectImportDefinition> values, Map<TypedKey, List<ProjectImportDefinition>> all, Map<String, String> services) {
        if (values.isEmpty()) return "W";
        if ("table".equals(key.kind())) return values.stream().allMatch(value -> "W".equals(services.get(value.body().getString("serviceId")))) ? "W" : "R";
        for (ProjectImportDefinition value : values) for (String field : List.of("parentTableId", "childTableId")) {
            List<ProjectImportDefinition> tables = all.getOrDefault(TypedKey.of("table", JSONObject.of("tableId", value.body().getString(field))), List.of());
            if (tables.isEmpty() || tables.stream().anyMatch(table -> !"W".equals(services.get(table.body().getString("serviceId"))))) return "R";
        }
        return "W";
    }

    private void enrichOntologies(Map<TypedKey, List<ProjectImportDefinition>> definitions, boolean currentRead) {
        Set<String> ids = new LinkedHashSet<>();
        definitions.keySet().stream().filter(key -> "ontology".equals(key.kind())).forEach(key -> ids.add(key.key().getString("ontologyId")));
        if (ids.isEmpty()) return;
        Map<String, List<JSONObject>> rows = relationRows(ontologyDependencies, "F_ONTOLOGY_DEPENDENCY", "ONTOLOGY_ID", ids,
                "ontologyId", "version", currentRead, ProjectImportNativeKeys.ReadMode.DEFAULT);
        for (TypedKey key : new ArrayList<>(definitions.keySet())) if ("ontology".equals(key.kind())) {
            List<ProjectImportDefinition> enriched = new ArrayList<>();
            for (ProjectImportDefinition definition : definitions.get(key)) {
                JSONObject body = definition.body();
                body.put("dependencyEvidence", rows.getOrDefault(key.key().getString("ontologyId") + ":" + definition.version(), List.of()));
                enriched.add(new ProjectImportDefinition(key, definition.state(), definition.version(), definition.scope(), definition.docType(), JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue)));
            }
            definitions.put(key, enriched);
        }
    }

    private void enrichFlows(Map<TypedKey, List<ProjectImportDefinition>> definitions, boolean currentRead, ProjectImportNativeKeys.ReadMode mode) {
        Set<String> ids = new LinkedHashSet<>(); definitions.keySet().stream().filter(key -> "flow".equals(key.kind())).forEach(key -> ids.add(key.key().getString("flowCode"))); if (ids.isEmpty()) return;
        Map<String, List<JSONObject>> nodeRows = relationRows(nodes, "F_FLOW_NODE_INFO", "FLOW_CODE", ids, "flowCode", "flowVersion", currentRead, mode), transitionRows = relationRows(transitions, "F_FLOW_TRANSITION", "FLOW_CODE", ids, "flowCode", "flowVersion", currentRead, mode);
        for (TypedKey key : new ArrayList<>(definitions.keySet())) if ("flow".equals(key.kind())) {
            List<ProjectImportDefinition> result = new ArrayList<>(); for (ProjectImportDefinition definition : definitions.get(key)) {
                JSONObject body = definition.body(); String identity = key.key().getString("flowCode") + ":" + definition.version();
                body.put("nodeList", nodeRows.getOrDefault(identity, List.of())); body.put("transList", transitionRows.getOrDefault(identity, List.of()));
                result.add(new ProjectImportDefinition(key, definition.state(), definition.version(), definition.scope(), definition.docType(), JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue)));
            } definitions.put(key, result);
        }
    }
    private void enrichTables(Map<TypedKey, List<ProjectImportDefinition>> definitions, boolean currentRead) {
        Set<String> ids = new LinkedHashSet<>(); definitions.keySet().stream().filter(key -> "table".equals(key.kind())).forEach(key -> ids.add(key.key().getString("tableId"))); if (ids.isEmpty()) return;
        Map<String, List<JSONObject>> rows = relationRows(columns, "F_META_COLUMN", "TABLE_ID", ids, "tableId", null, currentRead, ProjectImportNativeKeys.ReadMode.DEFAULT);
        for (TypedKey key : new ArrayList<>(definitions.keySet())) if ("table".equals(key.kind())) {
            List<ProjectImportDefinition> result = new ArrayList<>(); for (ProjectImportDefinition definition : definitions.get(key)) {
                JSONObject body = definition.body(); if ("FORMAL_BASELINE".equals(definition.state())) body.put("columns", rows.getOrDefault(key.key().getString("tableId"), List.of()));
                result.add(new ProjectImportDefinition(key, definition.state(), definition.version(), definition.scope(), definition.docType(), JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue)));
            } definitions.put(key, result);
        }
    }
    private static Map<String, List<JSONObject>> relationRows(BaseDaoImpl<?, ?> dao, String table, String column, Set<String> ids, String field, String version, boolean currentRead, ProjectImportNativeKeys.ReadMode mode) {
        Map<String, List<JSONObject>> result = new LinkedHashMap<>();
        String versionColumn = "version".equals(version) ? "VERSION" : "FLOW_VERSION";
        for (Object row : ProjectImportNativeKeys.safe(dao.listObjectsBySql("select * from " + table + " where " + column + " in (" + placeholders(ids.size()) + ")" + (mode == ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT && "flowVersion".equals(version) ? " and FLOW_VERSION=0" : "") + (currentRead ? " order by " + column + (version == null ? "" : "," + versionColumn) + " for update" : ""), ids.stream().sorted().toArray()))) {
            JSONObject body = ProjectImportNativeKeys.entity(row); result.computeIfAbsent(body.getString(field) + (version == null ? "" : ":" + body.getString(version)), ignored -> new ArrayList<>()).add(body);
        }
        return result;
    }

    private Map<TypedKey, NativeTarget> workspaceTargets(ApplicationInfo app, List<TypedKey> keys, boolean currentRead) {
        List<TypedKey> wanted = keys.stream().filter(key -> Set.of("directory", "file-node").contains(key.kind())).toList(); if (wanted.isEmpty()) return Map.of();
        List<ApplicationDocument> stored = ProjectImportNativeKeys.safe(documents.listObjectsBySql("select * from F_APPLICATION_DOCUMENT where APPLICATION_ID=? and DOC_TYPE=?" + (currentRead ? " order by DOC_ID for update" : ""), new Object[]{app.getApplicationId(), ApplicationDocument.DOC_TYPE_WORKSPACE}));
        if (stored.isEmpty()) {
            Map<TypedKey, NativeTarget> absent = new LinkedHashMap<>();
            for (TypedKey key : wanted) { String id = key.key().getString("id"); boolean fits = id.codePointCount(0, id.length()) <= 160 && java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(id);
                absent.put(key, new NativeTarget(key, true, fits, false, false, "W", null, List.of(), false)); }
            return Map.copyOf(absent); // Actual scoped query proved absence; the normal writer may create the singleton with the new nodes.
        }
        if (stored.size() != 1 || Boolean.TRUE.equals(stored.get(0).isDeleted())) return Map.of();
        JSONObject content = JSON.parseObject(stored.get(0).getDocContent()); JSONObject tree = content == null ? null : content.getJSONObject("fileTree"); if (tree == null || tree.getJSONArray("nodes") == null) return Map.of();
        Map<String, JSONObject> actual = new LinkedHashMap<>(); Set<String> duplicates = new HashSet<>();
        for (Object item : tree.getJSONArray("nodes")) if (item instanceof JSONObject row && row.getString("id") != null && actual.putIfAbsent(row.getString("id"), row) != null) duplicates.add(row.getString("id"));
        Map<String, JSONObject> tombstones = new LinkedHashMap<>();
        if (tree.get("tombstones") instanceof JSONArray removed) for (Object item : removed) if (item instanceof JSONObject row && row.getString("id") != null) tombstones.put(row.getString("id"), row);
        Map<TypedKey, NativeTarget> result = new LinkedHashMap<>();
        for (TypedKey key : wanted) { String id = key.key().getString("id"); JSONObject row = actual.get(id); boolean fit = id.codePointCount(0, id.length()) <= 160 && java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(id); if (duplicates.contains(id)) continue;
            boolean tombstone = tombstones.containsKey(id); if (row != null && tombstone) continue;
            if (tombstone) row = tombstones.get(id);
            boolean authorized = row == null || ("directory".equals(key.kind()) ? "directory".equals(row.getString("type")) : "file".equals(row.getString("type")));
            List<ProjectImportDefinition> definitions = row == null ? List.of() : List.of(new ProjectImportDefinition(key, "CURRENT", null, "PROJECT", row.getString("docType"), JSON.toJSONString(row, JSONWriter.Feature.WriteMapNullValue)));
            result.put(key, new NativeTarget(key, authorized, fit, row != null, tombstone || row != null && Boolean.TRUE.equals(row.get("deleted")), "W", definitions.isEmpty() ? null : portableDigest(key.kind(), definitions), definitions, false));
        } return result;
    }

    /** 同一个对象的规范当前内容：草稿优先，流程/本体无草稿时选择最新正式；审计证据仍在definitions中。 */
    public static List<ProjectImportDefinition> currentDefinitions(List<ProjectImportDefinition> definitions) {
        List<ProjectImportDefinition> draft = definitions.stream().filter(value -> "DRAFT".equals(value.state())).toList(); if (!draft.isEmpty()) return draft;
        if (!definitions.isEmpty() && Set.of("flow", "ontology").contains(definitions.get(0).sourceKey().kind())) return definitions.stream().max(Comparator.comparingInt(value -> Integer.parseInt(value.version()))).map(List::of).orElse(List.of());
        return List.copyOf(definitions);
    }
    public static String portableDigest(String kind, List<ProjectImportDefinition> definitions) {
        if (kind == null || definitions == null || definitions.isEmpty() || definitions.stream().anyMatch(value -> !kind.equals(value.sourceKey().kind()))) throw invalid();
        List<JSONObject> normalized = new ArrayList<>(); for (ProjectImportDefinition definition : definitions) {
            JSONObject body = definition.body(); for (String field : List.of("creator", "createTime", "lastUpdator", "lastUpdateTime", "publishTime", "publishedBy", "flowPublishTime", "lastRunTime", "nextRunTime", "publishStatus", "optStatus", "flowState")) body.remove(field);
            if (Set.of("directory", "file-node").contains(kind)) for (String field : List.of("createdAt", "updatedAt", "createdBy", "updatedBy", "nodeRevision", "contentRevision", "outbox", "dirty", "syncStatus", "receipt", "archiveSources")) body.remove(field);
            for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure", "docContent")) if (body.get(field) instanceof String text && JSON.isValid(text)) body.put(field, JSON.parse(text));
            for (String field : List.of("columns", "nodeList", "transList", "dependencyEvidence")) if (body.get(field) instanceof List<?> rows) { List<JSONObject> sorted = new ArrayList<>(); for (Object row : rows) {
                JSONObject value = JSON.parseObject(JSON.toJSONString(row, JSONWriter.Feature.WriteMapNullValue)); for (String audit : List.of("creator", "createTime", "lastUpdator", "lastUpdateTime")) value.remove(audit); sorted.add(value);
            } sorted.sort(Comparator.comparing(value -> new String(ProjectArchiveSupport.canonicalBytes(value), java.nio.charset.StandardCharsets.UTF_8))); body.put(field, sorted); }
            normalized.add(JSONObject.of("state", definition.state(), "version", definition.version(), "body", body));
        }
        normalized.sort(Comparator.comparing(value -> value.getString("state") + ":" + value.getString("version")));
        return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(JSONObject.of("kind", kind, "definitions", normalized)));
    }
    private static String ontologyDraftDigest(List<JSONObject> documents) {
        if (documents.isEmpty()) return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(new JSONArray()));
        return portableDigest("document", documents.stream().sorted(Comparator.comparing(row -> row.getString("docId")))
                .map(row -> ProjectImportDefinition.of("document", JSONObject.of("docId", row.getString("docId")), "CURRENT", "0", "PROJECT", ApplicationDocument.DOC_TYPE_ONTOLOGY, row)).toList());
    }
    /** 来源与目标摘要分别记录；来源只取writer选中的原生定义，并保留完整typed源键、状态及版本。 */
    public static String sourceDefinitionDigest(List<ProjectImportDefinition> definitions) {
        if (definitions == null || definitions.isEmpty()) throw invalid(); TypedKey key = definitions.get(0).sourceKey();
        if (definitions.stream().anyMatch(value -> !key.equals(value.sourceKey()))) throw invalid();
        List<ProjectImportDefinition> selected = currentDefinitions(definitions);
        return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(JSONObject.of("sourceKey", JSONObject.of("kind", key.kind(), "key", key.key()),
                "selectedDefinitionDigest", portableDigest(key.kind(), selected))));
    }
    private static String placeholders(int count) { return String.join(",", Collections.nCopies(count, "?")); }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid")); }
}
