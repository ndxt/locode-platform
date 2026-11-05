package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportReferenceManager;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.*;

/** 共享S03的声明引用路径；返回离线原生定义和诊断，不调用旧启发式rewrite或任何领域写入。 */
@Service("projectImportReferenceManager")
@Transactional(readOnly = true)
public class ProjectImportReferenceManagerImpl implements ProjectImportReferenceManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private ModuleInfoDao modules;
    @Autowired private ProjectImportAssignmentReferences assignmentReferences;
    private static final Set<String> RESOURCE_KINDS = Set.of("service", "catalog", "rule", "formula");
    private static final List<String> NONPORTABLE = List.of("archiveSources", "creator", "createTime", "lastUpdator",
            "lastUpdateTime", "publishedBy", "publishTime", "publishedTime", "flowPublishTime", "dependencyHash", "publishedDigest",
            "lastRunTime", "nextRunTime", "generation", "projectIdentity", "projectRevision", "gitConfigRevision", "gitConfig",
            "imGroupId", "logoFileId", "appSetUp", "publishState", "publishStatus", "flowState", "allotTime", "allotUser");

    @Override
    public Preflight prepareReferences(String applicationId, String expectedProjectIdentity, List<ProjectImportDefinition> definitions,
                                        ProjectImportBindingIndex index, ProjectImportBindingVerifier verifier, UserInfo user) {
        return convert(authorizedApplication(applicationId, expectedProjectIdentity, user), definitions, index, verifier, user);
    }

    private ApplicationInfo authorizedApplication(String applicationId, String expectedProjectIdentity, UserInfo user) {
        ApplicationInfo application = applicationInfoDao.getObjectById(applicationId);
        if (application == null || user == null || user.getUserCode() == null
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus())) throw invalid("application_unavailable");
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), application.getApplicationId(), user.getUserCode());
        if (expectedProjectIdentity == null || !expectedProjectIdentity.matches("[A-Za-z0-9_-]{22}")
                || !expectedProjectIdentity.equals(application.getProjectIdentity())) throw invalid("project_identity_changed");
        return application;
    }

    /** Database-free conversion seam used after an actual project was authorized, and by narrowly scoped native-definition tests. */
    Preflight convert(ApplicationInfo application, List<ProjectImportDefinition> definitions,
                      ProjectImportBindingIndex index, ProjectImportBindingVerifier verifier, UserInfo user) {
        if (definitions == null || definitions.size() > 10000 || index == null || verifier == null) throw invalid("binding_invalid");
        List<Diagnostic> diagnostics = new ArrayList<>(); List<ConvertedDefinition> converted = new ArrayList<>();
        Map<TypedKey, BindingProof> proofs = verifier.proveBindings(application, user, List.copyOf(definitions), List.copyOf(index.bindings().values()));
        Set<TypedKey> verified = new HashSet<>();
        for (Binding binding : index.bindings().values()) {
            BindingProof proof = proofs == null ? null : proofs.get(binding.source());
            boolean valid = proof != null && binding.target().equals(proof.target()) && proof.authorized() && proof.keyCapacityVerified()
                    && proof.compatible() && proof.existing() != "NEW".equals(binding.mode())
                    && (!proof.deleted() || "EXISTING".equals(binding.mode()) && "W".equals(binding.requiredAccess())
                        && ProjectImportIdentityResolver.ordinaryFile(binding.source().kind())) && application.getTopUnit().equals(proof.topUnit())
                    && application.getApplicationId().equals(proof.applicationId()) && application.getProjectIdentity().equals(proof.projectIdentity())
                    && proof.allowedAccess() != null && Set.of("R", "W").contains(proof.allowedAccess())
                    && (!"W".equals(binding.requiredAccess()) || "W".equals(proof.allowedAccess()))
                    && ("NEW".equals(binding.mode()) || binding.expectedTargetDigest().equals(proof.contentDigest()));
            if (valid) verified.add(binding.source());
            else diagnostic(diagnostics, "binding_unverified", binding.source(), "$", "ERROR");
        }
        Set<String> definitionIdentities = new HashSet<>();
        for (ProjectImportDefinition definition : definitions) {
            int diagnosticStart = diagnostics.size();
            TypedKey source = definition.sourceKey();
            if (!definitionIdentities.add(source.kind() + ":" + source.keyJson() + ":" + definition.state() + ":" + definition.version())) {
                diagnostic(diagnostics, "definition_duplicate", source, "$", "ERROR"); continue;
            }
            if ("application".equals(source.kind())) {
                diagnostic(diagnostics, "application_preserved", source, "$", "INFO"); continue;
            }
            if ("resource-binding".equals(source.kind())) {
                // Source association is archive context, never permission to add/enlarge target access.
                // Resource requirements of the actual write set are proved against target resources below.
                diagnostic(diagnostics, "resource_binding_preserved", source, "$", "INFO"); continue;
            }
            if (Boolean.TRUE.equals(definition.body().get("deleted"))) {
                diagnostic(diagnostics, "source_deleted", source, "$.deleted", "ERROR"); continue;
            }
            if ("document".equals(source.kind()) && !ApplicationDocument.isFileDocType(String.valueOf(definition.body().get("docType")))) {
                diagnostic(diagnostics, "singleton_context_preserved", source, "$", "INFO"); continue;
            }
            Binding own = index.get(source);
            if (own == null || !verified.contains(source)) {
                diagnostic(diagnostics, "binding_missing", source, "$", "ERROR"); continue;
            }
            if (RESOURCE_KINDS.contains(source.kind()) || "external-file".equals(source.kind())) {
                if (Set.of("catalog", "rule", "formula").contains(source.kind()) && "W".equals(own.requiredAccess())) {
                    JSONObject resource = definition.body();
                    if (source.key().entrySet().stream().anyMatch(entry -> !entry.getValue().equals(resource.get(entry.getKey())))) {
                        diagnostic(diagnostics, "source_identity_invalid", source, "$", "ERROR"); continue;
                    }
                    own.target().key().forEach(resource::put);
                    for (String field : NONPORTABLE) resource.remove(field);
                    String type = nativeType(source.kind(), definition.state(), resource);
                    try {
                        JSON.parseObject(resource.toJSONString(), Class.forName(type));
                        converted.add(new ConvertedDefinition(source, own.target(), definition.state(), definition.version(), "RESOURCE_OVERWRITE", type,
                                new String(ProjectArchiveSupport.canonicalBytes(resource), StandardCharsets.UTF_8)));
                    } catch (RuntimeException | ClassNotFoundException error) { diagnostic(diagnostics, "native_adapter_uncovered", source, "$", "ERROR"); }
                    continue;
                }
                diagnostic(diagnostics, "external_preserved", source, "$", "INFO"); continue;
            }
            if ("role".equals(source.kind()) && source.key().size() == 1 && !"S".equals(definition.body().getString("roleType"))) {
                if (!"EXISTING".equals(own.mode())) diagnostic(diagnostics, "binding_unverified", source, "$", "ERROR");
                else diagnostic(diagnostics, "external_preserved", source, "$", "INFO");
                continue;
            }
            JSONObject body = definition.body(); JSONArray extractedDiagnostics = new JSONArray();
            if (source.key().entrySet().stream().anyMatch(entry -> !entry.getValue().equals(body.get(entry.getKey())))) {
                diagnostic(diagnostics, "source_identity_invalid", source, "$", "ERROR"); continue;
            }
            if ("flow".equals(source.kind()) && "DRAFT".equals(definition.state()) && body.getIntValue("flowVersion") != 0) {
                diagnostic(diagnostics, "source_identity_invalid", source, "$.flowVersion", "ERROR"); continue;
            }
            SnapshotDefinition snapshot = new SnapshotDefinition(source.kind(), source.key(), definition.state(), definition.version(), definition.docType(), definition.scope(), body);
            List<String> applicationRootPaths = ProjectSnapshotReferences.applicationRootPaths(source.kind(), body);
            List<SnapshotReference> references = ProjectSnapshotReferences.extractForImport(snapshot, extractedDiagnostics);
            boolean failed = false;
            for (Object value : extractedDiagnostics) {
                JSONObject entry = (JSONObject) value;
                // Unresolved runtime configuration remains an editable draft; native ownership is still proved below.
                boolean advisory = "import.reference.flow_start_version_preserved".equals(entry.getString("code"))
                        && "WARN".equals(entry.getString("severity")) || deferredRuntimeReference(definition, entry.getString("referencePath"));
                String severity = advisory ? "WARN" : "ERROR";
                if (!advisory) failed = true;
                diagnostics.add(new Diagnostic(entry.getString("code"), severity, source, entry.getString("referencePath"),
                        advisory && !"import.reference.flow_start_version_preserved".equals(entry.getString("code")) ? I18nSupport.getMessage("import.reference.reference_preserved") : entry.getString("message")));
            }
            Set<String> rewrittenLists = new HashSet<>();
            for (SnapshotReference reference : references) {
                TypedKey key = TypedKey.of(reference.kind(), reference.sourceKey()); Binding target = index.get(key);
                if (target == null || !verified.contains(key)) {
                    boolean deferred = deferredRuntimeReference(definition, reference.path());
                    diagnostic(diagnostics, "dependency_unbound", source, reference.path(), deferred ? "WARN" : "ERROR");
                    failed |= !deferred; continue;
                }
                String access = ProjectSnapshotReferences.requiredResourceAccess(snapshot, reference);
                if ("W".equals(access) && !"W".equals(proofs.get(key).allowedAccess())) {
                    diagnostic(diagnostics, "binding_unverified", source, reference.path(), "ERROR"); failed = true; continue;
                }
                if (ProjectSnapshotReferences.requiresFormalMetadataReference(snapshot, reference)) {
                    if (!"EXISTING".equals(target.mode())) {
                        diagnostic(diagnostics, "formal_table_binding_required", source, reference.path(), "ERROR"); failed = true; continue;
                    }
                }
                try {
                    String original = scalar(reference.sourceKey()); String replacement = scalar(target.target().key());
                    if (isDeclaredCsv(reference.path())) {
                        if (rewrittenLists.add(reference.path())) rewriteDeclaredCsv(body, definition.body(), reference.path(), references, index, verified);
                    } else if ("ontology".equals(source.kind())) OntologyArchiveReferences.replace(body, reference, original, replacement);
                    else ProjectImportDeclaredPath.replace(body, reference.path(), original, replacement);
                } catch (IllegalArgumentException error) {
                    boolean deferred = deferredRuntimeReference(definition, reference.path());
                    diagnostic(diagnostics, "path_uncovered", source, reference.path(), deferred ? "WARN" : "ERROR"); failed |= !deferred;
                }
            }
            try {
                for (String path : applicationRootPaths) ProjectImportDeclaredPath.replace(body, path,
                        definition.body().getString("applicationId"), application.getApplicationId());
                if (Set.of("directory", "file-node").contains(source.kind())) workspaceNode(body, source, index, verified);
                else identity(body, source, own.target(), application, references);
                if ("module".equals(source.kind()) && "C".equals(body.getString("moduleType"))
                        && (!"EXISTING".equals(own.mode()) || !modules.requireCommonModuleId(application.getApplicationId()).equals(body.getString("moduleId"))))
                    throw new IllegalArgumentException("Common module must bind to the actual target common module");
                if ("role".equals(source.kind()) && body.containsKey("optApiId")) rolePower(body, own.target());
                if ("flow".equals(source.kind())) flowContainment(body, source, definition.body(), application);
                if ("ontology".equals(source.kind())) OntologyArchiveReferences.identity(body, definition.version(), application, index, verified);
                else for (String field : NONPORTABLE) body.remove(field);
                String sourceId = ProjectImportSourceIdentity.sourceId(source, List.of(definition));
                if (sourceId != null) body.put("sourceId", sourceId);
                String nativeType = nativeType(source.kind(), definition.state(), body);
                // Decode every result into its native PO before exposing it.
                JSON.parseObject(body.toJSONString(), Class.forName(nativeType));
                String disposition = "ontology".equals(source.kind()) ? "FORMAL_ONLY"
                        : Set.of("PUBLISHED", "FORMAL_BASELINE").contains(definition.state()) || "relation".equals(source.kind()) ? "PROVENANCE_ONLY"
                        : "module".equals(source.kind()) && "C".equals(body.getString("moduleType")) ? "BIND_ONLY" : "DRAFT_ONLY";
                if (!failed) converted.add(new ConvertedDefinition(source, own.target(), definition.state(), definition.version(), disposition, nativeType,
                        new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8)));
            } catch (RuntimeException | ClassNotFoundException error) {
                diagnostic(diagnostics, "native_adapter_uncovered", source, "$", "ERROR");
            }
            if ("api".equals(source.kind())) for (int i = diagnosticStart; i < diagnostics.size(); i++) {
                Diagnostic diagnostic = diagnostics.get(i);
                JSONObject context = apiReferenceContext(definition.body(), diagnostic.referencePath());
                if (context != null) diagnostics.set(i, new Diagnostic(diagnostic.code(), diagnostic.severity(), source,
                        diagnostic.referencePath(), diagnostic.message(), context));
            }
        }
        if (ProjectImportAssignmentReferences.hasReferences(definitions))
            diagnostics.addAll(assignmentReferences.inspect(application, definitions, index, verified));
        return new Preflight(diagnostics.stream().noneMatch(item -> "ERROR".equals(item.severity())), converted, diagnostics);
    }

    /** Node identity and original reference value are required before a UI may group native/editor diagnostics. */
    private static JSONObject apiReferenceContext(JSONObject body, String path) {
        if (path == null) return null;
        var match = java.util.regex.Pattern.compile("^(\\$\\.(?:dataOptDescJson|schemaProps\\.gatewayEditorDocument)\\.nodes\\[\\d+])\\.(?:config|callParams)\\.(.+)$").matcher(path);
        if (!match.matches()) return null;
        String field = match.group(2).substring(match.group(2).lastIndexOf('.') + 1);
        String kind = switch (field) {
            case "flowCode", "subFlowCode" -> "flow";
            case "flowVersion" -> "flow-version";
            case "databaseId" -> "service";
            case "catalog" -> "catalog";
            case "formulaCode" -> "formula";
            case "optApiId" -> "api";
            case "tableId" -> "table";
            case "ruleId" -> "rule";
            case "moduleId" -> "module";
            case "value" -> "external-file";
            default -> null;
        };
        if (kind == null) return null;
        try {
            if ("external-file".equals(kind)) {
                Object container = ProjectImportDeclaredPath.value(body, path.substring(0, path.length() - ".value".length()));
                if (!(container instanceof JSONObject wrapper) || !"fileId".equals(wrapper.get("__type__"))) return null;
            }
            Object rawNode = ProjectImportDeclaredPath.value(body, match.group(1));
            if (!(rawNode instanceof JSONObject node) || !(node.get("id") instanceof String id) || id.isBlank()) return null;
            Object value = ProjectImportDeclaredPath.value(body, path);
            if (value == null) return null;
            return JSONObject.of("kind", "api-reference", "nodeId", id, "referenceKind", kind, "referenceValue", value);
        } catch (IllegalArgumentException absent) { return null; }
    }

    /** Only draft runtime JSON can remain unresolved; native ownership and persisted authorization tuples cannot. */
    static boolean deferredRuntimeReference(ProjectImportDefinition definition, String path) {
        if (definition == null || path == null) return false;
        if ("$.schemaProps.gatewayEditorDocument.id".equals(path)) return false;
        if (path.matches(".*\\.(nodes|edges|transitions|nodeList|transList)(\\[\\d+])?$")) return false;
        String kind = definition.sourceKey().kind();
        if ("table".equals(kind) && "FORMAL_BASELINE".equals(definition.state())) return !"$.serviceId".equals(path);
        if ("page".equals(kind)) return path.startsWith("$.pageDefinition.") || path.startsWith("$.appPageDefinition.") || path.startsWith("$.dataStructure.");
        if ("api".equals(kind)) return path.startsWith("$.dataOptDescJson.") || path.startsWith("$.schemaProps.") || path.startsWith("$.extProps.job.");
        if ("flow".equals(kind)) return "$.expireCallApi".equals(path) || path.startsWith("$.flowJsonDesc.") || path.startsWith("$.nodeList[") || path.startsWith("$.transList[");
        if ("flow-stage".equals(kind)) return "$.expireCallApi".equals(path);
        if ("flow-role".equals(kind)) return "$.formulaCode".equals(path);
        if ("module".equals(kind)) return "$.pageCode".equals(path) || path.startsWith("$.moduleConfig");
        return "document".equals(kind) && !"tableDesign".equals(definition.body().getString("docType")) && path.startsWith("$.docContent.");
    }

    private static void identity(JSONObject body, TypedKey source, TypedKey target, ApplicationInfo application, List<SnapshotReference> references) {
        if (!source.key().keySet().equals(target.key().keySet())) throw new IllegalArgumentException("Target domain identity shape differs");
        for (String field : source.key().keySet()) {
            boolean declaredReference = references.stream().anyMatch(reference -> ("$." + field).equals(reference.path()));
            if (declaredReference && !target.key().get(field).equals(body.get(field))) throw new IllegalArgumentException("Native target identity conflicts with its typed reference");
            if (Set.of("msgKey", "varName", "stageCode").contains(field) || ("roleCode".equals(field) && source.kind().startsWith("flow-")))
                if (!source.key().get(field).equals(target.key().get(field))) throw new IllegalArgumentException("Local domain codes cannot be renamed");
            body.put(field, target.key().get(field));
        }
        if (target.key().containsKey("applicationId") && !application.getApplicationId().equals(target.key().getString("applicationId")))
            throw new IllegalArgumentException("The target domain identity belongs to another project");
        if (body.containsKey("applicationId")) body.put("applicationId", application.getApplicationId());
        if (body.containsKey("topUnit")) body.put("topUnit", application.getTopUnit());
    }

    private static void rolePower(JSONObject body, TypedKey target) {
        String scope = RolePower.POWER_TYPE_MODULE.equals(body.getString("powerType"))
                ? RolePower.normalizeScope(body.getString("optScopeCodes")) : body.getString("optScopeCodes");
        if (!Set.of("A", "M").contains(body.getString("powerType")) || ("M".equals(body.getString("powerType")) && scope != null))
            throw new IllegalArgumentException("Role power type or scope differs");
        body.put("optScopeCodes", scope);
        if (!target.key().get("roleCode").equals(body.get("roleCode")) || !target.key().get("optApiId").equals(body.get("optApiId")))
            throw new IllegalArgumentException("Role power target identity differs");
    }

    private static void workspaceNode(JSONObject body, TypedKey source, ProjectImportBindingIndex index, Set<TypedKey> verified) {
        String parent = body.getString("parentId");
        if (parent != null && !parent.isBlank()) {
            TypedKey key = TypedKey.of("directory", JSONObject.of("id", parent)); Binding binding = index.get(key);
            if (binding == null || !verified.contains(key)) throw new IllegalArgumentException("Workspace parent is unbound");
            body.put("parentId", scalar(binding.target().key()));
        }
        if ("file-node".equals(source.kind())) {
            String type = body.getString("docType"); String field = WorkspaceReferences.family(type);
            String primary = switch (field) { case "page" -> "pageId"; case "api" -> "optApiId"; case "flow" -> "flowCode"; default -> "docId"; };
            TypedKey key = TypedKey.of(field, JSONObject.of(primary, body.getString("remoteId"))); Binding binding = index.get(key);
            if (binding == null || !verified.contains(key)) throw new IllegalArgumentException("Workspace artifact is unbound");
            body.put("remoteId", scalar(binding.target().key()));
        }
        if (!source.key().get("id").equals(body.get("id"))) throw new IllegalArgumentException("Workspace source identity differs");
        body.put("id", scalar(index.get(source).target().key()));
    }

    private static void flowContainment(JSONObject body, TypedKey source, JSONObject original, ApplicationInfo application) {
        List<JSONObject> containers = new ArrayList<>(); containers.add(body);
        if (body.get("flowJsonDesc") != null) {
            Object graph = body.get("flowJsonDesc");
            JSONObject document = graph instanceof String text ? JSON.parseObject(text) : (JSONObject) graph;
            containers.add(document);
            // These are mirrors of the owning flow, not independently bindable runtime references.
            if (document.get("attrs") != null) {
                if (!(document.get("attrs") instanceof JSONObject attrs)) throw new IllegalArgumentException("Flow attributes are not an object");
                for (String field : List.of("flowCode", "moduleId")) {
                    if (!attrs.containsKey(field)) continue;
                    if (original.get(field) == null || !original.get(field).equals(attrs.get(field)))
                        throw new IllegalArgumentException("Flow attribute identity differs from its native owner");
                    attrs.put(field, body.get(field));
                }
            }
        }
        for (JSONObject container : containers) {
            for (String collection : List.of("nodeList", "transList")) {
                JSONArray items = container.getJSONArray(collection);
                for (int i = 0; items != null && i < items.size(); i++) {
                    JSONObject item = items.getJSONObject(i);
                    if (item.get("flowCode") != null) {
                        if (!source.key().get("flowCode").equals(item.get("flowCode"))) throw new IllegalArgumentException("Flow child ownership differs");
                        item.put("flowCode", body.get("flowCode"));
                    }
                    if (item.get("applicationId") != null) {
                        if (!original.get("applicationId").equals(item.get("applicationId"))) throw new IllegalArgumentException("Flow child project differs");
                        item.put("applicationId", application.getApplicationId());
                    }
                }
            }
            for (String collection : List.of("roles", "organizes", "stages", "variables")) {
                JSONArray items = container.getJSONArray(collection);
                for (int i = 0; items != null && i < items.size(); i++) {
                    JSONObject item = items.getJSONObject(i);
                    if (item.get("moduleId") != null) {
                        if (!original.get("moduleId").equals(item.get("moduleId"))) throw new IllegalArgumentException("Flow context module differs");
                        item.put("moduleId", body.get("moduleId"));
                    }
                }
            }
        }
        if (body.get("flowJsonDesc") instanceof String) body.put("flowJsonDesc", containers.get(1).toJSONString());
    }

    private static String nativeType(String kind, String state, JSONObject body) {
        String root = "net.locode.platform.";
        return switch (kind) {
            case "module" -> root + "application.po.ModuleInfo";
            case "page" -> root + "page.po." + ("DRAFT".equals(state) ? "PageDraft" : "PageDefine");
            case "api" -> root + "dde.po." + ("DRAFT".equals(state) ? "OptApiDraft" : "OptApiInfo");
            case "flow" -> root + "workflow.po.FlowInfo";
            case "document" -> root + "application.po.ApplicationDocument";
            case "ontology" -> root + "ontology.po.OntologyDefine";
            case "table" -> root + "resource.po." + ("DRAFT".equals(state) ? "TableStruct" : "MetaTable");
            case "relation" -> root + "resource.po.MetaRelation";
            case "role" -> root + (body.containsKey("optApiId") ? "dde.po.RolePower" : "system.po.RoleInfo");
            case "data-scope" -> root + "dde.po.OptDataScope";
            case "flow-role" -> root + "workflow.po.FlowRoleDefine";
            case "flow-organize" -> root + "workflow.po.FlowOrganizeDefine";
            case "flow-stage" -> root + "workflow.po.FlowStageDefine";
            case "flow-variable" -> root + "workflow.po.FlowVariableDefine";
            case "i18n" -> root + "resource.po.I18nMessage";
            case "resource-binding" -> root + "application.po.ApplicationResources";
            case "catalog" -> root + "resource.po.DataCatalog";
            case "rule" -> root + "resource.po.DataCheckRule";
            case "formula" -> root + "resource.po.RoleFormula";
            case "directory", "file-node" -> JSONObject.class.getName();
            default -> throw new IllegalArgumentException("Native import adapter is unavailable");
        };
    }
    private static String scalar(JSONObject key) {
        if (key.size() != 1 || !(key.values().iterator().next() instanceof String scalar)) throw new IllegalArgumentException("Reference requires a scalar domain identity");
        return scalar;
    }
    private static boolean isDeclaredCsv(String path) {
        return path.endsWith(".optScopeCodes") || path.endsWith(".ruleRefTableMate");
    }
    private static void rewriteDeclaredCsv(JSONObject body, JSONObject original, String path, List<SnapshotReference> references,
                                          ProjectImportBindingIndex index, Set<TypedKey> verified) {
        Object value = ProjectImportDeclaredPath.value(original, path);
        if (!(value instanceof String text)) throw new IllegalArgumentException("Declared identity list must be a string");
        String[] entries = text.split(",", -1);
        for (int i = 0; i < entries.length; i++) {
            String id = entries[i].trim();
            SnapshotReference reference = references.stream().filter(item -> path.equals(item.path()) && id.equals(scalar(item.sourceKey()))).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Declared identity list entry is unbound"));
            TypedKey source = TypedKey.of(reference.kind(), reference.sourceKey()); Binding binding = index.get(source);
            if (binding == null || !verified.contains(source)) throw new IllegalArgumentException("Declared identity list entry is unverified");
            entries[i] = scalar(binding.target().key());
        }
        ProjectImportDeclaredPath.replace(body, path, text, String.join(",", entries));
    }
    private static void diagnostic(List<Diagnostic> target, String code, TypedKey source, String path, String severity) {
        target.add(new Diagnostic("import.reference." + code, severity, source, path,
                I18nSupport.getMessage("WARN".equals(severity) && Set.of("dependency_unbound", "path_uncovered").contains(code) ? "import.reference.reference_preserved" : "import.reference." + code)));
    }
    private static ObjectException invalid(String code) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference." + code));
    }
}
