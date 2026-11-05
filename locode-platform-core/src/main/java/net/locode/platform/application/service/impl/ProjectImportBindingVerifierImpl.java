package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.datasource.DataSourceUtils;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;

/** 实际平台库的批量目标证明；领域原生读取、共享资源与外部附件分别核权限，未知证明保持阻断。 */
@Component("projectImportBindingVerifier")
@Transactional(readOnly = true)
public class ProjectImportBindingVerifierImpl implements ProjectImportBindingVerifier {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ProjectWriteGateManager writeGate;
    @Autowired private ApplicationResourcesDao resources;
    @Autowired private DataServiceDao services;
    @Autowired private DataCatalogDao catalogs;
    @Autowired private DataDictionaryDao dictionaries;
    @Autowired private DataCheckRuleDao rules;
    @Autowired private RoleFormulaDao formulas;
    @Autowired private ProjectImportNativeTargetLoader nativeTargets;
    @Autowired private ProjectImportExternalFileVerifier externalFiles;
    private static final Map<String, String> FIELDS = Map.of("service", "serviceId", "catalog", "catalogCode", "rule", "ruleId", "formula", "formulaCode");

    @Override
    public Map<TypedKey, BindingProof> proveBindings(ApplicationInfo expected, UserInfo user,
                                                   List<ProjectImportDefinition> definitions, List<Binding> bindings) {
        return proveBindings(expected, user, definitions, bindings, false);
    }

    private Map<TypedKey, BindingProof> proveBindings(ApplicationInfo expected, UserInfo user, List<ProjectImportDefinition> definitions, List<Binding> bindings, boolean currentRead) {
        ApplicationInfo actual = currentRead ? applications.getApplicationForUpdate(expected == null ? null : expected.getApplicationId()) : applications.getObjectById(expected == null ? null : expected.getApplicationId());
        if (actual == null || expected == null || user == null || user.getUserCode() == null
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(actual.getAppStatus())
                || !java.util.Objects.equals(actual.getProjectIdentity(), expected.getProjectIdentity())
                || !java.util.Objects.equals(actual.getTopUnit(), expected.getTopUnit())
                || actual.getProjectIdentity() == null || !actual.getProjectIdentity().matches("[A-Za-z0-9_-]{22}")) throw invalid();
        SecurityMetadata.assertAdminOrDeveloper(actual.getTopUnit(), actual.getApplicationId(), user.getUserCode());
        return proveAuthorized(actual, definitions, bindings, user, currentRead);
    }

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public ProjectImportBindingVerifier lockForImport(ApplicationInfo application, List<ProjectImportDefinition> definitions, List<Binding> bindings, List<TypedKey> previousMappingTargets) {
        return lockTargets(application, definitions, bindings, previousMappingTargets, ProjectImportNativeKeys.ReadMode.DEFAULT);
    }

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void lockForRestore(ApplicationInfo application, List<Binding> bindings) {
        lockTargets(application, List.of(), bindings, List.of(), ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT);
    }

    private ProjectImportBindingVerifier lockTargets(ApplicationInfo application, List<ProjectImportDefinition> definitions,
                                                     List<Binding> bindings, List<TypedKey> previousMappingTargets, ProjectImportNativeKeys.ReadMode mode) {
        if (application == null || definitions == null || bindings == null || previousMappingTargets == null || definitions.size() > 10000 || bindings.size() > 10000 || previousMappingTargets.size() > 10000) throw invalid();
        writeGate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        ApplicationInfo actual = applications.getApplicationForUpdate(application.getApplicationId());
        if (actual == null || !"T".equals(actual.getAppStatus()) || !java.util.Objects.equals(actual.getTopUnit(), application.getTopUnit()) || !java.util.Objects.equals(actual.getProjectIdentity(), application.getProjectIdentity())) throw invalid();
        Set<Binding> frozen = Set.copyOf(bindings);
        Set<ProjectImportDefinition> frozenDefinitions = Set.copyOf(definitions);
        Object transactionResource = org.springframework.transaction.support.TransactionSynchronizationManager.getResource(applications.getDataSource());
        if (transactionResource == null || frozen.size() != bindings.size() || frozenDefinitions.size() != definitions.size()) throw invalid();
        List<TypedKey> targets = java.util.stream.Stream.concat(bindings.stream().map(Binding::target), previousMappingTargets.stream())
                .distinct().sorted(Comparator.comparing(TypedKey::kind).thenComparing(TypedKey::keyJson)).toList();
        Set<String> serviceIds = new java.util.TreeSet<>(); targets.stream().filter(key -> "service".equals(key.kind())).forEach(key -> serviceIds.add(key.key().getString("serviceId")));
        boolean usesTables = targets.stream().anyMatch(key -> Set.of("table", "relation").contains(key.kind()));
        String associationSql = null; Object[] associationParameters = null; Set<String> discoveredAssociations = new TreeSet<>();
        if (usesTables || !serviceIds.isEmpty()) {
            List<Object> parameters = new ArrayList<>(List.of(actual.getApplicationId(), actual.getTopUnit()));
            String sql = "select * from F_APPLICATION_RESOURCES where APPLICATION_ID=? and TOP_UNIT=? and RESOURCE_TYPE='1'";
            if (!usesTables) { sql += " and RESOURCE_ID in (" + placeholders(serviceIds.size()) + ")"; parameters.addAll(serviceIds); }
            associationSql = sql; associationParameters = parameters.toArray();
            // The App is already locked. Discover candidates without locking association rows:
            // shared resource writers acquire service -> association even with a stale empty App set.
            for (ApplicationResources row : safe(resources.listObjectsBySql(sql + " order by RESOURCE_ID", associationParameters))) discoveredAssociations.add(row.getResourceId());
            serviceIds.addAll(discoveredAssociations);
        }
        // Every importer locks the same related platform tables/PK ranges in this order.
        if (!serviceIds.isEmpty()) services.listObjectsBySql("select SERVICE_ID,TOP_UNIT,SERVICE_NAME,SERVICE_TYPE,SERVICE_DESC from F_DATA_SERVICE where SERVICE_ID in (" + placeholders(serviceIds.size()) + ") order by SERVICE_ID for update", serviceIds.toArray());
        if (associationSql != null) {
            Set<String> lockedAssociations = new TreeSet<>();
            for (ApplicationResources row : safe(resources.listObjectsBySql(associationSql + " order by RESOURCE_ID for update", associationParameters))) lockedAssociations.add(row.getResourceId());
            // A stale repeatable-read discovery may not introduce another service lock after associations.
            // Current binding/access proofs below still verify the actual tenant, service type and R/W grant.
            if (!lockedAssociations.equals(discoveredAssociations)) throw invalid();
        }
        for (String kind : List.of("catalog", "rule", "formula")) {
            Set<String> ids = new java.util.TreeSet<>(); targets.stream().filter(key -> kind.equals(key.kind())).forEach(key -> ids.add(key.key().getString(FIELDS.get(kind))));
            if (ids.isEmpty()) continue; BaseDaoImpl<?, ?> dao = dao(kind); String column = column(kind);
            dao.listObjectsBySql("select * from " + table(dao) + " where " + column + " in (" + placeholders(ids.size()) + ") order by " + column + " for update", ids.toArray());
            if ("catalog".equals(kind)) dictionaryRows(ids, true);
        }
        if (targets.stream().anyMatch(key -> "external-file".equals(key.kind()))) externalFiles.lockTargets(targets.stream().filter(key -> "external-file".equals(key.kind())).toList());
        if (mode == ProjectImportNativeKeys.ReadMode.RESTORE_DRAFT) nativeTargets.lockRestoreTargets(targets);
        else nativeTargets.lockGlobalTargets(targets);
        return (app, user, source, selected) -> {
            writeGate.requireScope(actual.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
            if (org.springframework.transaction.support.TransactionSynchronizationManager.getResource(applications.getDataSource()) != transactionResource
                    || app == null || !java.util.Objects.equals(actual.getApplicationId(), app.getApplicationId()) || !java.util.Objects.equals(actual.getProjectIdentity(), app.getProjectIdentity())
                    || selected == null || selected.size() != frozen.size() || !frozen.equals(Set.copyOf(selected))
                    || source == null || source.size() != frozenDefinitions.size() || !frozenDefinitions.equals(Set.copyOf(source))) throw invalid();
            return proveBindings(app, user, source, selected, true);
        };
    }

    /** The caller already proved the actual application; this seam enables actual-H2 indexed-query tests. */
    Map<TypedKey, BindingProof> proveAuthorized(ApplicationInfo application, List<ProjectImportDefinition> definitions, List<Binding> bindings) {
        return proveAuthorized(application, definitions, bindings, null, false);
    }

    private Map<TypedKey, BindingProof> proveAuthorized(ApplicationInfo application, List<ProjectImportDefinition> definitions, List<Binding> bindings, UserInfo user, boolean currentRead) {
        if (definitions == null || bindings == null || definitions.size() > 10000 || bindings.size() > 10000) throw invalid();
        Map<TypedKey, List<ProjectImportDefinition>> sourceDefinitions = new HashMap<>();
        for (ProjectImportDefinition definition : definitions) sourceDefinitions.computeIfAbsent(definition.sourceKey(), ignored -> new ArrayList<>()).add(definition);
        Map<TypedKey, Binding> sourceBindings = new HashMap<>();
        for (Binding binding : bindings) if (sourceBindings.putIfAbsent(binding.source(), binding) != null) throw invalid();
        Map<TypedKey, Set<String>> requiredServiceTypes = requiredServiceTypes(definitions);
        Set<TypedKey> formalMetadataReferences = formalMetadataReferences(definitions);
        Map<String, List<Binding>> kinds = new LinkedHashMap<>();
        for (Binding binding : bindings) if (FIELDS.containsKey(binding.target().kind()))
            kinds.computeIfAbsent(binding.target().kind(), ignored -> new ArrayList<>()).add(binding);
        Map<String, String> authorizedServices = new HashMap<>();
        if (kinds.containsKey("service")) {
            Set<String> ids = new LinkedHashSet<>();
            for (Binding binding : kinds.get("service")) ids.add(binding.target().key().getString("serviceId"));
            String sql = "select * from F_APPLICATION_RESOURCES where APPLICATION_ID = ? and TOP_UNIT = ? and RESOURCE_TYPE = '1' and RESOURCE_ID in (" + placeholders(ids.size()) + ")";
            List<Object> parameters = new ArrayList<>(); parameters.add(application.getApplicationId()); parameters.add(application.getTopUnit()); parameters.addAll(ids);
            for (ApplicationResources resource : safe(resources.listObjectsBySql(sql + (currentRead ? " order by RESOURCE_ID for update" : ""), parameters.toArray())))
                if (Set.of("R", "W").contains(String.valueOf(resource.getAssociationType()))) authorizedServices.merge(resource.getResourceId(), resource.getAssociationType(), (first, second) -> "R".equals(first) || "R".equals(second) ? "R" : "W");
        }
        Map<TypedKey, BindingProof> result = new LinkedHashMap<>();
        List<Binding> fileBindings = bindings.stream().filter(binding -> "external-file".equals(binding.target().kind())).toList();
        if (!fileBindings.isEmpty()) result.putAll(externalFiles.prove(application, user, fileBindings, currentRead));
        List<Binding> projectBindings = bindings.stream().filter(binding -> !FIELDS.containsKey(binding.target().kind()) && !"external-file".equals(binding.target().kind())).toList();
        Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> loaded = nativeTargets.loadNativeTargets(application, projectBindings.stream().map(Binding::target).distinct().toList(), currentRead);
        for (Binding binding : projectBindings) {
            ProjectImportNativeTargetLoader.NativeTarget target = loaded.get(binding.target());
            if (target == null) continue;
            if (!"NEW".equals(binding.mode()) && target.existing() && target.definitions().isEmpty()) continue; // Actual collation matched another exact native key.
            List<ProjectImportDefinition> source = sourceDefinitions.getOrDefault(binding.source(), List.of());
            boolean explicitExternal = source.isEmpty() && "EXISTING".equals(binding.mode())
                    && (Set.of("page", "api", "flow", "role").contains(binding.source().kind())
                    || "document".equals(binding.source().kind()) && target.definitions().size() == 1
                    && ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(target.definitions().get(0).body().getString("docType")));
            boolean compatible = explicitExternal || !source.isEmpty() && projectCompatible(application, binding, source, target,
                    formalMetadataReferences.contains(binding.source()), sourceBindings);
            result.put(binding.source(), new BindingProof(target.key(), application.getTopUnit(), application.getApplicationId(), application.getProjectIdentity(),
                    target.authorized(), target.keyCapacityVerified(), compatible, target.existing(), target.deleted(), target.contentDigest(), target.allowedAccess()));
        }
        for (Map.Entry<String, List<Binding>> group : kinds.entrySet()) {
            String kind = group.getKey(), field = FIELDS.get(kind); BaseDaoImpl<?, ?> dao = dao(kind);
            String column = column(kind); KeyColumn metadata = keyColumn(dao, column);
            Set<String> ids = new LinkedHashSet<>();
            for (Binding binding : group.getValue()) {
                String id = binding.target().key().getString(field);
                if (metadata.fits(id)) ids.add(id);
            }
            // Match requested identity through the real DB collation. A differently cased/accented native PK is a collision, not absence.
            Map<String, List<String>> matches = nativeMatches(dao, column, ids, metadata, currentRead);
            Set<String> nativeIds = new LinkedHashSet<>(); for (List<String> values : matches.values()) nativeIds.addAll(values);
            Map<String, Object> nativeRows = rows(kind, dao, column, nativeIds, currentRead);
            Map<String, List<DataDictionary>> catalogRows = "catalog".equals(kind) ? dictionaryRows(nativeIds, currentRead) : Map.of();
            for (Binding binding : group.getValue()) {
                String requested = binding.target().key().getString(field); List<String> matched = matches.getOrDefault(requested, List.of());
                boolean fits = metadata.fits(requested);
                List<ProjectImportDefinition> sources = sourceDefinitions.getOrDefault(binding.source(), List.of());
                JSONObject source = sources.size() == 1 ? sources.get(0).body() : null;
                if (matched.isEmpty() && fits && "catalog".equals(kind) && "W".equals(binding.requiredAccess())
                        && ProjectImportCatalogs.canCreate(source)) {
                    String contextTarget = ProjectImportCatalogs.tenantContextTarget(source, application.getTopUnit());
                    if (contextTarget != null && !contextTarget.equals(requested)
                            || contextTarget == null && net.locode.platform.system.utils.TenantBuiltinCatalogs.find(application.getTopUnit(), requested) != null) continue;
                    boolean writable = writableResource(kind, JSONObject.of("topUnit", application.getTopUnit()), user);
                    result.put(binding.source(), new BindingProof(binding.target(), application.getTopUnit(), application.getApplicationId(), application.getProjectIdentity(),
                            writable, true, true, false, false, null, writable ? "W" : "R"));
                    continue;
                }
                if (matched.size() != 1 || !requested.equals(matched.get(0))) continue;
                Object row = nativeRows.get(matched.get(0)); if (row == null) continue;
                JSONObject body = portable(kind, row, catalogRows.getOrDefault(requested, List.of()));
                boolean authorized = authorized(application, kind, row, authorizedServices);
                boolean overwrite = Set.of("catalog", "rule", "formula").contains(kind) && "W".equals(binding.requiredAccess());
                boolean contextCatalog = "catalog".equals(kind) && ProjectImportCatalogs.tenantContextTarget(source, application.getTopUnit()) != null;
                if ("catalog".equals(kind) && overwrite && (!application.getTopUnit().equals(body.getString("topUnit"))
                        || net.locode.platform.system.utils.TenantBuiltinCatalogs.find(application.getTopUnit(), body.getString("catalogCode")) != null && !contextCatalog)) authorized = false;
                boolean compatible = contextCatalog ? ProjectImportCatalogs.tenantContextMatches(source, body, application.getTopUnit())
                        : source != null && (overwrite || compatible(kind, source, body, application));
                if ("service".equals(kind) && requiredServiceTypes.getOrDefault(binding.source(), Set.of()).stream().anyMatch(type -> !type.equals(body.getString("serviceType")))) compatible = false;
                String access = "service".equals(kind) ? authorizedServices.getOrDefault(requested, "R")
                        : writableResource(kind, body, user) ? "W" : "R";
                result.put(binding.source(), new BindingProof(TypedKey.of(kind, JSONObject.of(field, body.get(field))), application.getTopUnit(), application.getApplicationId(), application.getProjectIdentity(),
                        authorized, fits, compatible, true, false, ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(body)), access));
            }
        }
        return Map.copyOf(result);
    }

    private static boolean writableResource(String kind, JSONObject target, UserInfo user) {
        if (!Set.of("catalog", "rule", "formula").contains(kind) || user == null || user.getUserCode() == null) return false;
        try { SecurityMetadata.assertResourceAdmin(target.getString("topUnit"), user.getUserCode()); return true; }
        catch (ObjectException denied) { return false; }
    }

    private static boolean projectCompatible(ApplicationInfo application, Binding binding, List<ProjectImportDefinition> sources,
                                             ProjectImportNativeTargetLoader.NativeTarget target, boolean requiresFormalMetadata,
                                             Map<TypedKey, Binding> sourceBindings) {
        JSONObject source = ProjectImportNativeTargetLoader.currentDefinitions(sources).get(0).body();
        if ("file-node".equals(binding.source().kind())) return workspaceFileCompatible(binding, source, target, sourceBindings);
        if ("module".equals(binding.source().kind())) {
            String type = source.getString("moduleType");
            if ("NEW".equals(binding.mode())) return Set.of("O", "A").contains(String.valueOf(type));
            return target.definitions().size() == 1 && compatible("module", source, target.definitions().get(0).body(), application);
        }
        if ("role".equals(binding.source().kind()) && binding.source().key().size() == 1) {
            String type = source.getString("roleType"); if ("NEW".equals(binding.mode())) return "S".equals(type);
            return target.definitions().size() == 1 && target.definitions().get(0).body().toJavaObject(net.locode.platform.system.po.RoleInfo.class)
                    .isAssignableToApplication(application.getApplicationId(), application.getTopUnit());
        }
        if ("role".equals(binding.source().kind()) && binding.source().key().size() == 2 && !"NEW".equals(binding.mode()))
            return target.definitions().size() == 1 && java.util.Objects.equals(source.get("powerType"), target.definitions().get(0).body().get("powerType"));
        if ("document".equals(binding.source().kind())) return ApplicationDocument.isFileDocType(String.valueOf(source.get("docType")))
                && ("NEW".equals(binding.mode()) || target.definitions().stream().allMatch(value -> java.util.Objects.equals(source.get("docType"), value.body().get("docType"))));
        if (Set.of("flow-role", "flow-organize", "flow-stage", "flow-variable", "i18n").contains(binding.source().kind())) {
            for (String field : Set.of("roleCode", "stageCode", "varName", "msgKey")) if (binding.source().key().containsKey(field) && !java.util.Objects.equals(binding.source().key().get(field), binding.target().key().get(field))) return false;
        }
        if ("relation".equals(binding.source().kind()) && "NEW".equals(binding.mode())) return false;
        if ("table".equals(binding.source().kind())) {
            boolean hasDraft = sources.stream().anyMatch(value -> "DRAFT".equals(value.state()));
            if ("NEW".equals(binding.mode())) return hasDraft && !requiresFormalMetadata;
            if (hasDraft && !requiresFormalMetadata) return true;
            List<ProjectImportDefinition> formal = target.definitions().stream().filter(value -> "FORMAL_BASELINE".equals(value.state())).toList();
            if ((requiresFormalMetadata || sources.stream().anyMatch(value -> "FORMAL_BASELINE".equals(value.state()))) && formal.isEmpty()) return false;
            for (ProjectImportDefinition baseline : sources) if ("FORMAL_BASELINE".equals(baseline.state())) {
                if (formal.size() != 1 || !java.util.Objects.equals(baseline.body().get("tableName"), formal.get(0).body().get("tableName"))
                        || !java.util.Objects.equals(baseline.body().get("tableType"), formal.get(0).body().get("tableType"))
                        || !java.util.Arrays.equals(ProjectArchiveSupport.canonicalBytes(columnContracts(baseline.body())), ProjectArchiveSupport.canonicalBytes(columnContracts(formal.get(0).body())))) return false;
            }
        }
        return true;
    }

    /** Reusing a workspace node must reuse the same artifact, not merely another authorized file node. */
    private static boolean workspaceFileCompatible(Binding binding, JSONObject source,
                                                    ProjectImportNativeTargetLoader.NativeTarget target,
                                                    Map<TypedKey, Binding> sourceBindings) {
        String docType = source.getString("docType"), remoteId = source.getString("remoteId");
        if (!"file".equals(source.getString("type")) || docType == null || docType.isBlank()
                || remoteId == null || remoteId.isBlank()) return false;
        String kind = WorkspaceReferences.family(docType);
        String field = switch (kind) { case "page" -> "pageId"; case "api" -> "optApiId";
            case "flow" -> "flowCode"; default -> "docId"; };
        Binding artifact = sourceBindings.get(TypedKey.of(kind, JSONObject.of(field, remoteId)));
        if (artifact == null) return false;
        if ("NEW".equals(binding.mode())) return true;
        if (!target.existing() || target.definitions().size() != 1) return false;
        JSONObject actual = target.definitions().get(0).body();
        return "file".equals(actual.getString("type")) && docType.equals(actual.getString("docType"))
                && artifact.target().key().getString(field).equals(actual.getString("remoteId"));
    }

    private static Set<TypedKey> formalMetadataReferences(List<ProjectImportDefinition> definitions) {
        Set<TypedKey> result = new LinkedHashSet<>();
        for (ProjectImportDefinition definition : definitions) {
            if (!"document".equals(definition.sourceKey().kind()) || !"tableDesign".equals(definition.body().getString("docType"))) continue;
            SnapshotDefinition nativeDefinition = new SnapshotDefinition(definition.sourceKey().kind(), definition.sourceKey().key(), definition.state(), definition.version(), definition.docType(), definition.scope(), definition.body());
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeDefinition))
                if (ProjectSnapshotReferences.requiresFormalMetadataReference(nativeDefinition, reference)) result.add(TypedKey.of(reference.kind(), reference.sourceKey()));
        }
        return result;
    }

    private static List<JSONObject> columnContracts(JSONObject table) {
        if (!(table.get("columns") instanceof List<?> columns)) throw invalid();
        List<JSONObject> result = new ArrayList<>(); for (Object value : columns) {
            if (!(value instanceof JSONObject column)) throw invalid(); JSONObject contract = new JSONObject();
            for (String field : List.of("columnName", "columnType", "fieldType", "columnLength", "scale", "primaryKey", "mandatory")) contract.put(field, column.get(field));
            result.add(contract);
        }
        result.sort(Comparator.comparing(value -> value.getString("columnName"))); return result;
    }

    private static Map<TypedKey, Set<String>> requiredServiceTypes(List<ProjectImportDefinition> definitions) {
        Map<TypedKey, Set<String>> result = new HashMap<>();
        for (ProjectImportDefinition definition : definitions) {
            SnapshotDefinition nativeDefinition = new SnapshotDefinition(definition.sourceKey().kind(), definition.sourceKey().key(), definition.state(), definition.version(), definition.docType(), definition.scope(), definition.body());
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeDefinition)) {
                String type = ProjectSnapshotReferences.requiredServiceType(nativeDefinition, reference);
                if (type != null) result.computeIfAbsent(TypedKey.of(reference.kind(), reference.sourceKey()), ignored -> new LinkedHashSet<>()).add(type);
            }
        }
        return result;
    }

    private BaseDaoImpl<?, ?> dao(String kind) {
        return switch (kind) { case "service" -> services; case "catalog" -> catalogs; case "rule" -> rules; case "formula" -> formulas; default -> throw invalid(); };
    }
    private static String column(String kind) {
        return switch (kind) { case "service" -> "SERVICE_ID"; case "catalog" -> "CATALOG_CODE"; case "rule" -> "RULE_ID"; case "formula" -> "FORMULA_CODE"; default -> throw invalid(); };
    }
    private static String table(BaseDaoImpl<?, ?> dao) { return dao.getPoClass().getAnnotation(jakarta.persistence.Table.class).name(); }
    private static String placeholders(int size) { return String.join(",", Collections.nCopies(size, "?")); }

    private static Map<String, List<String>> nativeMatches(BaseDaoImpl<?, ?> dao, String column, Set<String> ids, KeyColumn metadata, boolean currentRead) {
        if (ids.isEmpty()) return Map.of();
        String requestType = metadata.collation() == null ? "varchar(" + metadata.capacity() + ")" : "char(" + metadata.capacity() + ")";
        String wanted = metadata.collation() == null
                ? "select REQUEST_KEY from (values " + String.join(",", Collections.nCopies(ids.size(), "(cast(? as " + requestType + "))")) + ") requested_values(REQUEST_KEY)"
                : String.join(" union all ", Collections.nCopies(ids.size(), "select cast(? as " + requestType + ") as REQUEST_KEY"));
        String plannedKey = "planned_collision.REQUEST_KEY";
        if (metadata.collation() != null) plannedKey = "convert(" + plannedKey + " using " + metadata.charset() + ") collate " + metadata.collation();
        else if (metadata.ignoreCase()) plannedKey = "cast(" + plannedKey + " as varchar_ignorecase(" + metadata.capacity() + "))";
        if (!safe(DatabaseOptUtils.listObjectsBySql(dao, "select count(*) from (" + wanted + ") planned_collision group by " + plannedKey + " having count(*) > 1", ids.toArray())).isEmpty()) throw invalid();
        String nativeColumn = "target." + column, requested = "wanted.REQUEST_KEY";
        if (metadata.collation() != null) {
            requested = "convert(" + requested + " using " + metadata.charset() + ") collate " + metadata.collation();
        }
        String sql = "select wanted.REQUEST_KEY, target." + column + " from (" + wanted + ") wanted join " + table(dao) + " target on " + nativeColumn + " = " + requested
                + (currentRead ? " order by target." + column + " for update" : "");
        Map<String, List<String>> result = new HashMap<>();
        for (Object[] row : safe(DatabaseOptUtils.listObjectsBySql(dao, sql, ids.toArray())))
            result.computeIfAbsent(String.valueOf(row[0]), ignored -> new ArrayList<>()).add(String.valueOf(row[1]));
        return result;
    }

    private Map<String, Object> rows(String kind, BaseDaoImpl<?, ?> dao, String column, Set<String> ids, boolean currentRead) {
        if (ids.isEmpty()) return Map.of();
        // Resource connection URL, username, password and extProps are unnecessary and are never loaded into the proof.
        String selection = "service".equals(kind) ? "SERVICE_ID,TOP_UNIT,SERVICE_NAME,SERVICE_TYPE,SERVICE_DESC" : "*";
        List<?> rows = dao.listObjectsBySql("select " + selection + " from " + table(dao) + " where " + column + " in (" + placeholders(ids.size()) + ")"
                + (currentRead ? " order by " + column + " for update" : ""), ids.stream().sorted().toArray());
        Map<String, Object> result = new HashMap<>();
        for (Object row : safe(rows)) result.put(portable(kind, row, List.of()).getString(FIELDS.get(kind)), row);
        return result;
    }

    private Map<String, List<DataDictionary>> dictionaryRows(Set<String> ids, boolean currentRead) {
        if (ids.isEmpty()) return Map.of();
        Map<String, List<DataDictionary>> result = new HashMap<>();
        for (DataDictionary row : safe(dictionaries.listObjectsBySql("select * from F_DATA_DICTIONARY where CATALOG_CODE in (" + placeholders(ids.size()) + ")" + (currentRead ? " order by CATALOG_CODE,DATA_CODE for update" : ""), ids.stream().sorted().toArray())))
            result.computeIfAbsent(row.getCatalogCode(), ignored -> new ArrayList<>()).add(row);
        return result;
    }

    private static JSONObject portable(String kind, Object row, List<DataDictionary> dictionaries) {
        if ("service".equals(kind)) {
            DataService service = (DataService) row;
            return JSONObject.of("serviceId", service.getServiceId(), "topUnit", service.getTopUnit(), "serviceName", service.getServiceName(), "serviceType", service.getServiceType(), "serviceDesc", service.getServiceDesc());
        }
        JSONObject body = ProjectSnapshotDatabaseLoader.entity(row);
        if ("catalog".equals(kind)) {
            List<JSONObject> entries = new ArrayList<>(); for (DataDictionary dictionary : dictionaries) entries.add(ProjectSnapshotDatabaseLoader.entity(dictionary));
            entries.sort(Comparator.<JSONObject, Integer>comparing(value -> value.getInteger("dataOrder"), Comparator.nullsLast(Integer::compareTo))
                    .thenComparing(value -> value.getString("dataCode"), Comparator.nullsLast(String::compareTo)));
            body.put("dataDictionaries", entries);
        }
        return body;
    }

    private static boolean authorized(ApplicationInfo application, String kind, Object row, Map<String, String> authorizedServices) {
        return switch (kind) {
            case "service" -> application.getTopUnit().equals(((DataService) row).getTopUnit()) && authorizedServices.containsKey(((DataService) row).getServiceId());
            case "catalog" -> application.getTopUnit().equals(((DataCatalog) row).getTopUnit()) || "system".equals(((DataCatalog) row).getTopUnit())
                    && Set.of("F", "S").contains(String.valueOf(((DataCatalog) row).getCatalogStyle()));
            case "rule" -> application.getTopUnit().equals(((DataCheckRule) row).getTopUnit()) || "system".equals(((DataCheckRule) row).getTopUnit());
            case "formula" -> application.getTopUnit().equals(((RoleFormula) row).getTopUnit());
            default -> false;
        };
    }

    private static boolean compatible(String kind, JSONObject source, JSONObject target, ApplicationInfo application) {
        if ("module".equals(kind)) {
            String type = source.getString("moduleType");
            return Set.of("O", "A", "C").contains(String.valueOf(type)) && type.equals(target.getString("moduleType"))
                    && application.getApplicationId().equals(target.getString("applicationId"));
        }
        List<String> fields = switch (kind) {
            case "service" -> List.of("serviceType");
            case "catalog" -> List.of("catalogType", "fieldDesc");
            case "rule" -> List.of("ruleType", "ruleFormula", "ruleParamSum", "ruleParamDesc");
            case "formula" -> List.of("roleType", "roleFormula");
            default -> List.of();
        };
        if (fields.isEmpty()) return false;
        if ("service".equals(kind) && !Set.of("D", "M", "R", "E", "K", "B", "H", "A").contains(String.valueOf(target.get("serviceType")))) return false;
        if ("catalog".equals(kind) && !Set.of("T", "L").contains(String.valueOf(target.get("catalogType")))) return false;
        for (String field : fields) if (!java.util.Arrays.equals(ProjectArchiveSupport.canonicalBytes(source.get(field)), ProjectArchiveSupport.canonicalBytes(target.get(field)))) return false;
        if ("catalog".equals(kind)) {
            if (!(source.get("dataDictionaries") instanceof List<?> entries) || !(target.get("dataDictionaries") instanceof List<?> targetEntries)) return false;
            return java.util.Arrays.equals(ProjectArchiveSupport.canonicalBytes(dictionaryContracts(entries)), ProjectArchiveSupport.canonicalBytes(dictionaryContracts(targetEntries)));
        }
        return true;
    }
    private static List<JSONObject> dictionaryContracts(List<?> entries) {
        List<JSONObject> result = new ArrayList<>();
        for (Object value : entries) {
            JSONObject row = (JSONObject) value, contract = JSON.parseObject(row.toJSONString());
            for (String field : List.of("catalogCode", "topUnit", "sourceId", "creator", "createTime", "lastUpdator", "lastUpdateTime")) contract.remove(field);
            result.add(contract);
        }
        return result;
    }

    private static KeyColumn keyColumn(BaseDaoImpl<?, ?> dao, String column) {
        Connection connection = DataSourceUtils.getConnection(dao.getDataSource());
        try {
            String name = table(dao); int result = 0;
            String product = connection.getMetaData().getDatabaseProductName().toLowerCase(java.util.Locale.ROOT);
            if (product.contains("mysql") || product.contains("mariadb")) {
                try (PreparedStatement statement = connection.prepareStatement("select CHARACTER_MAXIMUM_LENGTH,CHARACTER_SET_NAME,COLLATION_NAME from information_schema.COLUMNS where TABLE_SCHEMA=? and lower(TABLE_NAME)=lower(?) and COLUMN_NAME=?")) {
                    statement.setString(1, connection.getCatalog()); statement.setString(2, name); statement.setString(3, column);
                    try (ResultSet rows = statement.executeQuery()) {
                        if (!rows.next()) throw invalid();
                        long size = rows.getLong(1); String charset = rows.getString(2), collation = rows.getString(3);
                        if (rows.next() || size < 1 || size > Integer.MAX_VALUE || charset == null || collation == null
                                || !charset.matches("[A-Za-z0-9_]+") || !collation.matches("[A-Za-z0-9_]+")) throw invalid();
                        return new KeyColumn((int) size, charset, collation, false);
                    }
                }
            }
            boolean ignoreCase = false;
            for (String candidate : new LinkedHashSet<>(List.of(name, name.toUpperCase(java.util.Locale.ROOT), name.toLowerCase(java.util.Locale.ROOT)))) {
                try (ResultSet rows = connection.getMetaData().getColumns(connection.getCatalog(), connection.getSchema(), candidate, null)) {
                    while (rows.next()) if (name.equalsIgnoreCase(rows.getString("TABLE_NAME")) && column.equalsIgnoreCase(rows.getString("COLUMN_NAME"))) {
                        int size = rows.getInt("COLUMN_SIZE");
                        if (size > 0) result = result == 0 ? size : Math.min(result, size);
                        if ("VARCHAR_IGNORECASE".equalsIgnoreCase(rows.getString("TYPE_NAME"))) ignoreCase = true;
                    }
                }
            }
            return new KeyColumn(result, null, null, ignoreCase);
        } catch (SQLException error) { throw invalid(); }
        finally { DataSourceUtils.releaseConnection(connection, dao.getDataSource()); }
    }
    private record KeyColumn(int capacity, String charset, String collation, boolean ignoreCase) {
        boolean fits(String value) {
            if (capacity < 1 || value == null || value.codePointCount(0, value.length()) > capacity
                    || !java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(value)) return false;
            if (charset == null || "utf8mb4".equalsIgnoreCase(charset)) return true;
            if ("ascii".equalsIgnoreCase(charset)) return value.codePoints().allMatch(code -> code < 128);
            if ("utf8".equalsIgnoreCase(charset) || "utf8mb3".equalsIgnoreCase(charset)) return value.codePoints().allMatch(code -> code <= 0xffff);
            try { return java.nio.charset.Charset.forName("latin1".equalsIgnoreCase(charset) ? "windows-1252" : charset).newEncoder().canEncode(value); }
            catch (IllegalArgumentException error) { return false; }
        }
    }
    private static <T> List<T> safe(List<T> values) { return values == null ? List.of() : values; }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid")); }
}
