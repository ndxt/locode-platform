package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.application.dao.*;
import net.locode.platform.application.dto.*;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.*;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.utils.*;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.service.ProjectResourceWriteManager;
import net.locode.platform.resource.utils.TableIndexPlanner;
import net.locode.platform.resource.utils.TableBaselineReader;
import net.locode.platform.resource.utils.TableStructureState;
import net.locode.platform.system.po.UserInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.sql.SQLException;
import java.util.*;
import java.util.function.Consumer;

/** Source and stage plans survive process loss; waiting for normal publication holds no project lock. */
@Service("projectImportSessionManager")
@Transactional(propagation = Propagation.NOT_SUPPORTED)
public class ProjectImportSessionManagerImpl implements ProjectImportSessionManager {
    private static final Logger logger = LoggerFactory.getLogger(ProjectImportSessionManagerImpl.class);
    @Autowired private ApplicationImportSessionDao sessions;
    @Autowired private ApplicationVersionOperationDao operationDao;
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private ModuleInfoDao modules;
    @Autowired private DataServiceDao services;
    @Autowired private TableStructDao drafts;
    @Autowired private ApplicationResourcesManager resourcePermissions;
    @Autowired private ProjectResourceWriteManager resourceWrites;
    @Autowired private ProjectWriteGateManager gate;
    @Autowired private WorkspaceSyncManager workspace;
    @Autowired private MetaDataManager metadata;
    @Autowired private ProjectExchangeManager exchange;
    @Autowired private ProjectSnapshotManager snapshots;
    @Autowired private ProjectVersionArtifactManager artifacts;
    @Autowired private ProjectImportPlanManager plans;
    @Autowired private ProjectImportManager imports;
    @Autowired private ApplicationVersionOperationManager operations;
    @Autowired private PlatformTransactionManager transactions;
    private static final long TTL = 30 * 60 * 1000L;
    private static final Set<String> WRITE_FIELDS = Set.of("planId", "fingerprint", "expectedRevision", "expectedGeneration", "idempotencyKey");

    @Override
    public JSONObject create(String appId, JSONObject command, UserInfo user) throws Exception {
        fields(command, Set.of("uploadId", "selection", "targetDirectoryId", "idempotencyKey"));
        String key = key(command.get("idempotencyKey"));
        if (!(command.get("uploadId") instanceof String upload) || !(command.get("selection") instanceof JSONObject)) throw error("input");
        ApplicationInfo app = authorized(appId, user);
        JSONObject facts = copy(command); facts.remove("idempotencyKey"); String fingerprint = digest(facts);
        ApplicationImportSession prior = sessions.findByKey(appId, app.getProjectIdentity(), user.getUserCode(), key);
        if (prior != null) { if (!fingerprint.equals(prior.getRequestFingerprint())) throw error("idempotency_conflict"); return view(prior, user); }
        ProjectArchivePackage archive = exchange.uploadedArchive(appId, upload, user);
        validateExchangeSource(archive);
        // Validate the selection now, but persist the complete original source, including all N databases.
        ProjectArchivePackage selected = selected(archive, command.getJSONObject("selection"), user);
        String id = UuidOpt.getUuidAsString22();
        String artifact = artifacts.write(id, "import", archive);
        ApplicationImportSession value = new ApplicationImportSession();
        value.setSessionId(id); value.setTopUnit(app.getTopUnit()); value.setApplicationId(appId); value.setProjectIdentity(app.getProjectIdentity());
        value.setCreator(user.getUserCode()); value.setIdempotencyKey(key); value.setRequestFingerprint(fingerprint);
        value.setSessionState("SOURCE_FROZEN"); value.setSessionRevision(0L); value.setArtifactKey(artifact);
        value.setContentDigest(archive.manifest().getString("contentDigest"));
        value.setContextJson(JSONObject.of("selection", facts.get("selection"), "targetDirectoryId", facts.get("targetDirectoryId"), "uploadId", upload,
                "databaseMappings", new JSONArray(), "designs", new JSONArray(), "diagnostics", new JSONArray(), "verificationKeys", new JSONObject(), "usedDatabaseCount", usedDatabases(selected)));
        value.setPlanJson(new JSONObject()); value.setResultJson(new JSONObject()); value.setCreateTime(new Date()); value.setLastUpdateTime(new Date());
        ApplicationImportSession saved = tx().execute(status -> {
            ApplicationInfo locked = applications.getApplicationForUpdate(appId);
            if (!Objects.equals(app.getProjectIdentity(), locked.getProjectIdentity())) throw error("stale");
            ApplicationImportSession old = sessions.findByKey(appId, app.getProjectIdentity(), user.getUserCode(), key);
            if (old != null) { if (!fingerprint.equals(old.getRequestFingerprint())) throw error("idempotency_conflict"); return old; }
            sessions.saveNewObject(value); return value;
        });
        return view(saved, user);
    }

    @Override public JSONArray list(String appId, String idempotencyKey, UserInfo user) {
        ApplicationInfo app = authorized(appId, user); JSONArray values = new JSONArray();
        if (idempotencyKey != null) {
            ApplicationImportSession value = sessions.findByKey(appId, app.getProjectIdentity(), user.getUserCode(), key(idempotencyKey));
            if (value != null) values.add(view(value, user));
        } else for (ApplicationImportSession value : sessions.list(appId, app.getProjectIdentity(), user.getUserCode())) values.add(view(value, user));
        return values;
    }
    @Override public JSONObject get(String appId, String id, UserInfo user) { return view(owned(appId, id, user, false), user); }

    @Override public JSONObject designPlan(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        fields(command, Set.of("databaseMappings", "designTargets", "expectedSessionRevision", "expectedRevision", "expectedGeneration"));
        ApplicationImportSession session = owned(appId, id, user, false); idle(session, user);
        if (!"SOURCE_FROZEN".equals(session.getSessionState())) throw error("stage");
        long sessionRevision = revision(command.get("expectedSessionRevision"));
        if (sessionRevision != session.getSessionRevision()) throw error("stale");
        ApplicationInfo app = authorized(appId, user); requireProject(app, command);
        ProjectArchivePackage archive = source(session), selection = selected(archive, session.getContextJson().getJSONObject("selection"), user);
        Map<String, String> databaseMappings = databaseMappings(ProjectArchiveDatabases.read(archive), command.getJSONArray("databaseMappings"));
        Map<String, JSONObject> designTargets = new LinkedHashMap<>();
        if (!(command.get("designTargets") instanceof JSONArray targets)) throw error("input");
        for (Object item : targets) {
            if (!(item instanceof JSONObject row) || !Set.of("targetServiceId", "docId", "moduleId").containsAll(row.keySet())
                    || !(row.get("targetServiceId") instanceof String target) || !databaseMappings.containsValue(target)
                    || designTargets.putIfAbsent(target, row) != null) throw error("input");
        }
        JSONObject generations = new JSONObject();
        for (String target : new TreeSet<>(databaseMappings.values())) {
            database(app, target, user);
        }
        JSONArray diagnostics = new JSONArray(), tablePlans = new JSONArray(), documentPlans = new JSONArray();
        Map<String, JSONObject> byService = new LinkedHashMap<>(); Set<String> names = new HashSet<>();
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(selection)) {
            if (!"table".equals(definition.objectKey().getString("kind")) || !"FORMAL_BASELINE".equals(definition.state())) continue;
            JSONObject body = definition.body(); String sourceId = body.getString("tableId"), target = databaseMappings.get(body.getString("serviceId"));
            if (target == null) throw error("database_mapping");
            String name = TableStructureState.key(body.getString("tableName"));
            if (!names.add(target + "\n" + name)) { diagnostic(diagnostics, "table_collision", sourceId); continue; }
            TableStruct old = drafts.getTableByName(target, name); if (old != null) old = drafts.getObjectById(old.getTableId());
            String draftId = old == null ? UuidOpt.getUuidAsString22() : old.getTableId();
            TableStruct projected = ProjectMetadataDraftProjection.draft(body, target, draftId, sourceId);
            if (old != null) {
                DBType type = services.getObjectById(target).getDBType();
                if (!TableStructureState.canonical(old.toTableInfo(type), TableStructureState.draftSupplement(old), type, false)
                        .equals(TableStructureState.canonical(projected.toTableInfo(type), TableStructureState.draftSupplement(projected), type, false))) diagnostic(diagnostics, "draft_conflict", sourceId);
                // Equivalent existing designs keep their real identity, provenance and publication state.
                else projected = old;
            }
            JSONObject row = JSONObject.of("sourceTableId", sourceId, "sourceServiceId", body.getString("serviceId"), "targetServiceId", target,
                    "tableName", projected.getTableName(), "targetDraftId", draftId, "expectedDraftFingerprint", old == null ? null : old.getDraftFingerprint(),
                    "draft", JSON.toJSON(projected), "draftFingerprint", projected.getDraftFingerprint()); tablePlans.add(row);
            byService.computeIfAbsent(target, service -> documentPlan(app, service, designTargets.get(service), user));
        }
        JSONArray documentBindings = prepareDocumentBindings(selection, tablePlans, byService, designTargets, diagnostics);
        projectDraftRelations(selection, tablePlans, diagnostics);
        Map<String, JSONObject> mergedDocuments = new LinkedHashMap<>();
        for (var entry : byService.entrySet()) {
            JSONObject proposed = entry.getValue(), document = mergedDocuments.putIfAbsent(proposed.getString("docId"), proposed);
            if (document != null) {
                mergeResources(document.getJSONObject("content").getJSONArray("resources"), proposed.getJSONObject("content").getJSONArray("resources"));
                entry.setValue(document);
            }
        }
        for (JSONObject document : mergedDocuments.values()) {
            JSONObject content = document.getJSONObject("content"); JSONArray tables = content.getJSONArray("tables");
            for (Object item : tablePlans) {
                JSONObject row = (JSONObject) item; if (byService.get(row.getString("targetServiceId")) != document) continue;
                JSONObject table = ProjectMetadataDraftProjection.designTable(row.getJSONObject("draft").toJavaObject(TableStruct.class));
                JSONObject member = tables.stream().map(value -> (JSONObject) value).filter(value -> row.getString("targetServiceId").equals(value.getString("resourceId"))
                        && TableStructureState.key(row.getString("tableName")).equals(TableStructureState.key(value.getString("tableName")))).findFirst().orElse(null);
                if (member == null) tables.add(table);
                else { member.getJSONObject("sources").put("draft", table.getJSONObject("sources").get("draft")); table = member; }
                row.put("designMemberId", table.getString("id"));
                JSONArray positions = content.getJSONObject("graph").getJSONArray("tables"), ids = content.getJSONObject("graph").getJSONArray("tableIds");
                if (!ids.contains(table.getString("id"))) {
                    JSONObject position = row.getJSONObject("sourceLayout") == null ? new JSONObject() : copy(row.getJSONObject("sourceLayout"));
                    position.put("id", table.getString("id")); position.put("resourceId", row.getString("targetServiceId")); position.put("tableName", row.getString("tableName")); positions.add(position);
                    ids.add(table.getString("id"));
                }
                row.put("docId", document.getString("docId"));
            }
            documentPlans.add(document);
        }
        projectGraphRelations(selection, tablePlans, documentPlans, diagnostics);
        if (!documentPlans.isEmpty()) {
            JSONArray nodes = workspace.getSnapshot(appId).getJSONObject("fileTree").getJSONArray("nodes");
            allocateDocumentNames(documentPlans, nodes, session.getContextJson().getString("targetDirectoryId"));
            for (Object item : tablePlans) {
                JSONObject table = (JSONObject) item;
                for (Object value : documentPlans) {
                    JSONObject document = (JSONObject) value;
                    if (Objects.equals(table.getString("docId"), document.getString("docId"))) table.put("docName", document.getString("docName"));
                }
            }
        }
        Set<String> writtenServices = new TreeSet<>(); for (Object item : tablePlans) writtenServices.add(((JSONObject) item).getString("targetServiceId"));
        for (String target : writtenServices) resourceWrites.readState(target, user).getJSONObject("expectedGenerations").forEach((application, generation) -> {
            if (generations.containsKey(application) && !Objects.equals(generations.get(application), generation)) throw error("stale"); generations.put(application, generation);
        });
        JSONObject facts = JSONObject.of("sessionId", id, "sessionRevision", Long.toString(sessionRevision + 1), "sourceDigest", session.getContentDigest(),
                "expectedRevision", command.getString("expectedRevision"), "expectedGeneration", command.getString("expectedGeneration"),
                "expectedResourceGenerations", generations, "databaseMappings", command.get("databaseMappings"), "tables", tablePlans, "documents", documentPlans, "documentBindings", documentBindings,
                "diagnostics", diagnostics, "canExecute", diagnostics.isEmpty(), "expiresAtMillis", System.currentTimeMillis() + TTL);
        facts.put("planId", UuidOpt.getUuidAsString22()); facts.put("fingerprint", digest(facts));
        mutate(session, sessionRevision, user, value -> value.getPlanJson().put("design", facts));
        return planView(facts);
    }

    @Override public JSONObject design(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        validateWrite(command); ApplicationImportSession session = owned(appId, id, user, false);
        ApplicationVersionOperation previous = operationFor(session, command, "IMPORT_DESIGN", user);
        if (previous != null) return withOperation(session, previous, user);
        JSONObject plan = frozenStage(session, "design", command); idle(session, user);
        if (!"SOURCE_FROZEN".equals(session.getSessionState())) throw error("stage");
        source(session);
        OperationBeginResult begin = accept(session, command, "IMPORT_DESIGN", JSONObject.of("designPlan", plan), user);
        return runDesign(appId, begin.operation(), user);
    }

    @Override public JSONObject retryDesign(String appId, String operationId, UserInfo user) throws Exception {
        ApplicationVersionOperation operation = operations.getInternal(appId, operationId, user);
        if (!"IMPORT_DESIGN".equals(operation.getFrozenInputJson().getString("stage"))) throw error("stage");
        ApplicationImportSession session = owned(appId, operation.getFrozenInputJson().getString("sessionId"), user, false);
        if ("ABANDONED".equals(session.getSessionState())) throw error("stage");
        if (!operationId.equals(session.getContextJson().getString("activeOperationId"))) throw error("review_required");
        if (operation.getState() == ApplicationVersionOperation.State.SUCCEEDED) return withOperation(session, operation, user);
        if (operation.getState() == ApplicationVersionOperation.State.RUNNING) throw error("review_required");
        operation = operations.retry(appId, operationId, operation.getPhase(), user);
        return runDesign(appId, operation, user);
    }

    private JSONObject runDesign(String appId, ApplicationVersionOperation operation, UserInfo user) throws Exception {
        String sessionId = operation.getFrozenInputJson().getString("sessionId");
        try {
            if (operation.getPhase() == ApplicationVersionOperation.Phase.PREPARED) {
                ApplicationImportSession session = owned(appId, sessionId, user, false);
                String artifact = artifacts.write(operation.getOperationId(), "import", source(session));
                operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.ARTIFACT_READY,
                        new JSONObject(), artifact, null, session.getContentDigest(), user);
            }
            if (operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
                ApplicationVersionOperation accepted = operation;
                JSONObject plan = accepted.getFrozenInputJson().getJSONObject("designPlan");
                ProjectArchivePackage archive = artifacts.read(accepted.getArtifactKey(), accepted.getContentDigest());
                if (!Objects.equals(archive.manifest().getString("contentDigest"), plan.getString("sourceDigest"))) throw error("review_required");
                Set<String> serviceIds = new TreeSet<>(); for (Object item : plan.getJSONArray("tables")) serviceIds.add(((JSONObject) item).getString("targetServiceId"));
                var targets = serviceIds.isEmpty() ? null : resourceWrites.resolve(serviceIds, List.of(), List.of(), List.of());
                tx().execute(status -> {
                    java.util.function.Supplier<JSONObject> mutation = () -> writeDesign(appId, accepted, plan, user);
                    JSONObject result = targets == null ? gate.execute(appId, plan.getString("expectedGeneration"), user, ProjectWriteGateManager.WriteMode.CONTENT, mutation)
                            : resourceWrites.execute(targets, stringMap(plan.getJSONObject("expectedResourceGenerations")), user, mutation);
                    ApplicationInfo app = applications.getObjectById(appId);
                    result.put("appliedRevision", app.getProjectRevision().toString()); result.put("appliedGeneration", app.getGeneration().toString());
                    result.put("projectRevision", app.getProjectRevision().toString()); result.put("generation", app.getGeneration().toString());
                    result.put("changed", !plan.getString("expectedRevision").equals(result.getString("appliedRevision")));
                    result.put("stage", "IMPORT_DESIGN"); result.put("expectedRevision", plan.getString("expectedRevision")); result.put("expectedGeneration", plan.getString("expectedGeneration"));
                    operations.recordDbApplied(appId, accepted.getOperationId(), ApplicationVersionOperation.Phase.ARTIFACT_READY, JSONObject.of("sessionId", sessionId), result, user);
                    return result;
                });
                operation = operations.getInternal(appId, operation.getOperationId(), user);
            }
            if (operation.getPhase() != ApplicationVersionOperation.Phase.DB_APPLIED) throw error("review_required");
            operations.markSucceeded(appId, operation.getOperationId(), operation.getPhase(), operation.getResultJson(), user);
        } catch (Exception failure) {
            logger.error("Import table design failed application={} session={} operation={} phase={}", appId,
                    sessionId, operation.getOperationId(), operation.getOperationPhase(), diagnosticException(failure, Collections.newSetFromMap(new IdentityHashMap<>())));
            ApplicationVersionOperation current = operations.getInternal(appId, operation.getOperationId(), user);
            if (current.getState() != ApplicationVersionOperation.State.SUCCEEDED) {
                if (current.getPhase() == ApplicationVersionOperation.Phase.DB_APPLIED) operations.markNeedsReview(appId, current.getOperationId(), current.getPhase(), "IMPORT_DESIGN_RECEIPT", I18nSupport.getMessage("error.project_import_session.review_required"), user);
                else operations.markFailed(appId, current.getOperationId(), current.getPhase(), "IMPORT_DESIGN_FAILED", I18nSupport.getMessage("error.project_import_session.execution_failed"), user);
            }
        }
        return withOperation(owned(appId, sessionId, user, false), operations.getInternal(appId, operation.getOperationId(), user), user);
    }

    /** Native SQL/guard messages may contain connection details or source content. */
    private static Throwable diagnosticException(Throwable failure, Set<Throwable> seen) {
        if (failure == null || !seen.add(failure) || seen.size() > 16) return null;
        String type = failure.getClass().getName();
        if (failure instanceof SQLException sql) {
            String state = sql.getSQLState();
            type += " SQLState=" + (state != null && state.matches("[A-Za-z0-9]{5}") ? state : "unknown") + " vendorCode=" + sql.getErrorCode();
        }
        IllegalStateException safe = new IllegalStateException(type);
        safe.setStackTrace(failure.getStackTrace());
        Throwable cause = diagnosticException(failure.getCause(), seen);
        if (cause != null) safe.initCause(cause);
        for (Throwable suppressed : failure.getSuppressed()) {
            Throwable safeSuppressed = diagnosticException(suppressed, seen);
            if (safeSuppressed != null) safe.addSuppressed(safeSuppressed);
        }
        return safe;
    }

    private JSONObject writeDesign(String appId, ApplicationVersionOperation operation, JSONObject plan, UserInfo user) {
        ApplicationInfo app = applications.getApplicationForUpdate(appId); requireProject(app, plan);
        if (!Objects.equals(app.getProjectIdentity(), operation.getProjectIdentity())) throw error("stale");
        ApplicationImportSession session = owned(appId, plan.getString("sessionId"), user, true);
        if (!operation.getOperationId().equals(session.getContextJson().getString("activeOperationId"))
                || !session.getContentDigest().equals(plan.getString("sourceDigest")) || !"SOURCE_FROZEN".equals(session.getSessionState())) throw error("review_required");
        for (Object item : plan.getJSONArray("databaseMappings")) database(app, ((JSONObject) item).getString("targetServiceId"), user);
        for (Object item : plan.getJSONArray("tables")) {
            JSONObject row = (JSONObject) item; TableStruct old = drafts.getTableByName(row.getString("targetServiceId"), row.getString("tableName"));
            if (old != null) old = drafts.lockById(old.getTableId());
            if (old == null != (row.getString("expectedDraftFingerprint") == null) || old != null && (!old.getTableId().equals(row.getString("targetDraftId"))
                    || !old.getDraftFingerprint().equals(row.getString("expectedDraftFingerprint")))) throw error("stale");
            if (old == null) { TableStruct value = row.getJSONObject("draft").toJavaObject(TableStruct.class); value.setLastUpdator(user.getUserCode()); value.setLastUpdateTime(new Date()); drafts.saveNewObject(value); }
        }
        for (Object item : plan.getJSONArray("documents")) {
            JSONObject row = (JSONObject) item; ApplicationDocument old = documents.getDocumentForUpdate(row.getString("docId"));
            if (!Objects.equals(row.getString("expectedDocumentDigest"), old == null ? null : documentDigest(old))) throw error("stale");
            ApplicationDocument doc = old == null ? new ApplicationDocument() : old;
            doc.setDocId(row.getString("docId")); doc.setApplicationId(appId); doc.setModuleId(row.getString("moduleId"));
            doc.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN); doc.setDocName(row.getString("docName")); doc.setDocContent(row.getJSONObject("content").toJSONString());
            workspace.commitArtifact(appId, WorkspaceSyncOperation.document(old == null ? "create" : "update", doc, session.getContextJson().getString("targetDirectoryId")), user);
        }
        long revision = session.getSessionRevision();
        session.getContextJson().put("databaseMappings", plan.get("databaseMappings")); session.getContextJson().put("designs", plan.get("tables"));
        session.getContextJson().put("designDocuments", plan.get("documents")); session.getContextJson().put("diagnostics", new JSONArray());
        session.getContextJson().put("documentBindings", plan.get("documentBindings"));
        session.setSessionState(plan.getJSONArray("tables").isEmpty() ? "METADATA_VERIFIED" : "WAITING_PUBLICATION");
        advance(session, revision);
        return JSONObject.of("sessionId", session.getSessionId(), "designs", plan.get("tables"), "writtenDocuments", plan.getJSONArray("documents").size());
    }

    @Override public JSONObject verify(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        fields(command, Set.of("idempotencyKey")); String key = key(command.get("idempotencyKey")); ApplicationImportSession session = owned(appId, id, user, false); idle(session, user);
        source(session);
        if (session.getContextJson().getJSONObject("verificationKeys").containsKey(key)) return view(session, user);
        if (!Set.of("WAITING_PUBLICATION", "METADATA_VERIFIED").contains(session.getSessionState())) throw error("stage");
        ApplicationInfo app = authorized(appId, user); JSONArray evidence = new JSONArray(), diagnostics = new JSONArray();
        for (Object item : session.getContextJson().getJSONArray("designs")) {
            JSONObject row = (JSONObject) item; String serviceId = row.getString("targetServiceId"); database(app, serviceId, user);
            String sourceId = row.getString("sourceTableId"); TableStruct intended = row.getJSONObject("draft").toJavaObject(TableStruct.class);
            TableStruct current = drafts.getObjectById(row.getString("targetDraftId"));
            if (current == null || !serviceId.equals(current.getServiceId()) || !intended.getDraftFingerprint().equals(current.getDraftFingerprint())) { tableDiagnostic(diagnostics, "draft_changed", row, null); continue; }
            DataService service = services.getObjectById(serviceId); DBType type = service.getDBType();
            MetaTable actual = metadata.getMetaTableWithReferences(serviceId, intended.getTableName()); JSONObject physical;
            try {
                if (metadata.getRealTableDetails(serviceId, intended.getTableName()) == null) { tableDiagnostic(diagnostics, "physical_missing", row, null); continue; }
                physical = metadata.verifyRealTable(serviceId, intended.getTableName());
            } catch (RuntimeException unavailable) { tableDiagnostic(diagnostics, "physical_unavailable", row, null); continue; }
            if (actual == null) { tableDiagnostic(diagnostics, "metadata_missing", row, null); continue; }
            JSONArray unknown = physical.getJSONArray("unverified");
            if (unknown != null && unknown.stream().anyMatch(value -> !"check constraints, triggers and runtime behavior".equals(String.valueOf(value)))) {
                tableDiagnostic(diagnostics, "unsupported_structure", row, null); diagnostics.getJSONObject(diagnostics.size() - 1).put("unverified", unknown); continue;
            }
            try {
                verifyTable(intended, actual, physical, type);
                evidence.add(JSONObject.of("sourceTableId", sourceId, "targetServiceId", serviceId, "targetDraftId", intended.getTableId(),
                        "targetMetadataTableId", actual.getTableId(), "metadataDigest", digest(TableStructureState.snapshot(actual)), "physicalDigest", digest(physical), "verifiedAt", new Date()));
            } catch (ObjectException mismatch) {
                JSONObject detail = mismatch.getObjectData() instanceof JSONObject object ? object : null;
                tableDiagnostic(diagnostics, detail != null && detail.getBooleanValue("unsupported") ? "unsupported_structure" : "metadata_stale", row, detail);
            } catch (IllegalArgumentException unsupported) { tableDiagnostic(diagnostics, "unsupported_structure", row, null); }
        }
        // Relations are independently published by their normal domain path, and never synthesized here.
        JSONArray relationEvidence = verifyRelations(session, evidence, diagnostics, user);
        mutate(session, session.getSessionRevision(), user, value -> {
            value.getContextJson().put("verification", evidence); value.getContextJson().put("relationVerification", relationEvidence);
            value.getContextJson().put("diagnostics", diagnostics); value.getContextJson().getJSONObject("verificationKeys").put(key, new Date());
            value.setSessionState(diagnostics.isEmpty() ? "METADATA_VERIFIED" : "WAITING_PUBLICATION"); value.getPlanJson().remove("import");
        });
        return get(appId, id, user);
    }

    @Override public JSONObject importPlan(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        fields(command, Set.of("moduleBindings", "resourceBindings", "confirmedUpdateKeys", "expectedRevision", "expectedGeneration"));
        ApplicationImportSession session = owned(appId, id, user, false); idle(session, user);
        if (!"METADATA_VERIFIED".equals(session.getSessionState())) throw error("stage");
        JSONObject body = copy(command); JSONArray bindings = body.getJSONArray("resourceBindings"); if (bindings == null) throw error("input");
        for (Object item : session.getContextJson().getJSONArray("databaseMappings")) {
            JSONObject row = (JSONObject) item; bind(bindings, "service", JSONObject.of("serviceId", row.getString("sourceServiceId")), JSONObject.of("serviceId", row.getString("targetServiceId")));
        }
        JSONArray proofs = session.getContextJson().getJSONArray("verification"); if (proofs == null) proofs = new JSONArray();
        for (Object item : proofs) {
            JSONObject row = (JSONObject) item; MetaTable actual = metadata.getMetaTableWithReferences(row.getString("targetMetadataTableId"));
            if (actual == null || !row.getString("targetServiceId").equals(actual.getServiceId()) || !row.getString("metadataDigest").equals(digest(TableStructureState.snapshot(actual)))) throw error("metadata_changed");
            bind(bindings, "table", JSONObject.of("tableId", row.getString("sourceTableId")), JSONObject.of("tableId", actual.getTableId()));
        }
        JSONArray relations = session.getContextJson().getJSONArray("relationVerification");
        if (relations != null) for (Object item : relations) { JSONObject row = (JSONObject) item; bind(bindings, "relation", JSONObject.of("relationId", row.getString("sourceRelationId")), JSONObject.of("relationId", row.getString("targetRelationId"))); }
        bindPreparedDocuments(session, bindings, user);
        body.put("uploadId", session.getContextJson().getString("uploadId")); body.put("selection", session.getContextJson().get("selection")); body.put("targetDirectoryId", session.getContextJson().get("targetDirectoryId"));
        ProjectArchivePackage archive = source(session); JSONObject response = plans.planArchive(appId, body, archive, user);
        JSONObject facts = copy(response);
        if (response.getBooleanValue("canExecute")) {
            FrozenPlan plan = plans.getFrozenPlan(appId, response.getString("planId"), response.getString("fingerprint"), user);
            String selectedArtifact = artifacts.write(UuidOpt.getUuidAsString22(), "import", plan.archive());
            facts.put("applyPlan", plan.toFacts()); facts.put("artifactKey", selectedArtifact); facts.put("expiresAtMillis", response.getDate("expiresAt").getTime());
        }
        mutate(session, session.getSessionRevision(), user, value -> value.getPlanJson().put("import", facts)); response.put("sessionId", id); return response;
    }

    @Override public JSONObject execute(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        validateWrite(command); ApplicationImportSession session = owned(appId, id, user, false);
        ApplicationVersionOperation prior = operationFor(session, command, "IMPORT_CONTENT", user);
        if (prior != null) return withOperation(session, prior, user);
        idle(session, user); if (!"METADATA_VERIFIED".equals(session.getSessionState())) throw error("stage");
        source(session);
        verifyContentEvidence(session, user);
        JSONObject stage = frozenStage(session, "import", command);
        ProjectArchivePackage archive = artifacts.read(stage.getString("artifactKey"), stage.getString("contentDigest"));
        FrozenPlan plan = FrozenPlan.fromFacts(stage.getJSONObject("applyPlan"), archive);
        OperationBeginResult accepted = accept(session, command, "IMPORT_CONTENT", JSONObject.of("applyPlan", plan.toFacts(),
                "sourceProjectIdentity", archive.manifest().getString("sourceProjectIdentity"), "contentDigest", archive.manifest().getString("contentDigest"), "sourceArtifactKey", stage.getString("artifactKey")), user);
        JSONObject operation = imports.executeAccepted(appId, accepted.operation(), archive, user);
        return withOperation(owned(appId, id, user, false), operations.getInternal(appId, operation.getString("operationId"), user), user);
    }

    @Override public JSONObject abandon(String appId, String id, JSONObject command, UserInfo user) {
        fields(command, Set.of("expectedSessionRevision")); long expected = revision(command.get("expectedSessionRevision"));
        tx().executeWithoutResult(status -> {
            applications.getApplicationForUpdate(appId); ApplicationImportSession session = owned(appId, id, user, true);
            if ("ABANDONED".equals(session.getSessionState())) return;
            if (session.getSessionRevision() != expected) throw error("stale");
            String operationId = session.getContextJson().getString("activeOperationId");
            if (operationId != null) {
                ApplicationVersionOperation operation = operationDao.findForUpdate(operationId);
                if (operation == null || !session.getApplicationId().equals(operation.getApplicationId()) || !session.getTopUnit().equals(operation.getTopUnit())
                        || !session.getProjectIdentity().equals(operation.getProjectIdentity()) || !session.getCreator().equals(operation.getCreator())) throw error("review_required");
                if (!abandonable(operation)) throw error("review_required");
                if (operation.getState() == ApplicationVersionOperation.State.SUCCEEDED && "IMPORT_CONTENT".equals(session.getContextJson().getString("activeStage"))) throw error("stage");
                session.getContextJson().put("abandonedOperationId", operationId);
            }
            session.getContextJson().put("abandonmentVerified", true); session.setSessionState("ABANDONED"); session.setPlanJson(new JSONObject()); advance(session, expected);
        });
        return get(appId, id, user);
    }

    private void bindPreparedDocuments(ApplicationImportSession session, JSONArray bindings, UserInfo user) throws Exception {
        JSONArray designs = session.getContextJson().getJSONArray("designs"); if (designs == null || designs.isEmpty()) return;
        Map<String, String> docs = new LinkedHashMap<>();
        JSONArray prepared = session.getContextJson().getJSONArray("documentBindings");
        if (prepared != null) for (Object item : prepared) { JSONObject row = (JSONObject) item;
            docs.put(row.getString("sourceDocId"), row.getString("targetDocId")); bind(bindings, "document", JSONObject.of("docId", row.getString("sourceDocId")), JSONObject.of("docId", row.getString("targetDocId")));
        }
        JSONObject tree = workspace.getSnapshot(session.getApplicationId()).getJSONObject("fileTree");
        JSONArray nodes = tree == null ? null : tree.getJSONArray("nodes");
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(selected(source(session), session.getContextJson().getJSONObject("selection"), user))) {
            if (!"file-node".equals(definition.objectKey().getString("kind")) || !"db".equals(definition.body().getString("fileType"))) continue;
            String targetDoc = docs.get(definition.body().getString("remoteId")); if (targetDoc == null) continue;
            JSONObject node = nodes == null ? null : nodes.stream().map(value -> (JSONObject) value).filter(value -> targetDoc.equals(value.getString("remoteId")) && "db".equals(value.getString("fileType"))).findFirst().orElse(null);
            if (node == null) throw error("metadata_changed"); bind(bindings, "file-node", definition.sourceKey(), JSONObject.of("id", node.getString("id")));
        }
    }

    private OperationBeginResult accept(ApplicationImportSession session, JSONObject command, String stage, JSONObject facts, UserInfo user) {
        return tx().execute(status -> {
            applications.getApplicationForUpdate(session.getApplicationId());
            ApplicationImportSession locked = owned(session.getApplicationId(), session.getSessionId(), user, true); idle(locked, user);
            if (!Objects.equals(locked.getSessionRevision(), session.getSessionRevision())) throw error("stale");
            for (ApplicationVersionOperation pending : operationDao.listObjectsBySql("select * from F_APPLICATION_VERSION_OPERATION where APPLICATION_ID=? and PROJECT_IDENTITY=? "
                    + "and OPERATION_TYPE='IMPORT' and OPERATION_STATE<>'SUCCEEDED' order by OPERATION_ID for update",
                    new Object[]{locked.getApplicationId(), locked.getProjectIdentity()})) {
                String parentId = pending.getFrozenInputJson() == null ? null : pending.getFrozenInputJson().getString("sessionId");
                ApplicationImportSession parent = parentId == null ? null : sessions.getObjectById(parentId);
                if (parent == null || !"ABANDONED".equals(parent.getSessionState()) || !parent.getContextJson().getBooleanValue("abandonmentVerified")
                        || !pending.getOperationId().equals(parent.getContextJson().getString("abandonedOperationId")) || !abandonable(pending)) throw pending(pending, user);
            }
            JSONObject input = copy(facts); input.put("sessionId", session.getSessionId()); input.put("stage", stage);
            input.putIfAbsent("contentDigest", session.getContentDigest());
            OperationBeginResult begin = operations.beginInTransaction(session.getApplicationId(), ApplicationVersionOperation.Type.IMPORT,
                    command.getString("idempotencyKey"), requestDigest(session.getSessionId(), stage, command), command.getString("expectedRevision"), command.getString("expectedGeneration"), input, user);
            long revision = locked.getSessionRevision(); locked.getContextJson().put("activeOperationId", begin.operation().getOperationId()); locked.getContextJson().put("activeStage", stage); advance(locked, revision); return begin;
        });
    }

    private ApplicationVersionOperation operationFor(ApplicationImportSession session, JSONObject command, String stage, UserInfo user) {
        ApplicationVersionOperation operation = operations.getInternalByIdempotency(session.getApplicationId(), command.getString("idempotencyKey"), user);
        if (operation == null) return null;
        if (operation.getType() != ApplicationVersionOperation.Type.IMPORT || !requestDigest(session.getSessionId(), stage, command).equals(operation.getRequestFingerprint())
                || !session.getSessionId().equals(operation.getFrozenInputJson().getString("sessionId")) || !stage.equals(operation.getFrozenInputJson().getString("stage"))) throw error("idempotency_conflict");
        return operation;
    }

    private void idle(ApplicationImportSession session, UserInfo user) {
        if ("ABANDONED".equals(session.getSessionState())) throw error("stage");
        String id = session.getContextJson().getString("activeOperationId"); if (id == null) return;
        ApplicationVersionOperation operation = operations.getInternal(session.getApplicationId(), id, user);
        if (operation.getState() != ApplicationVersionOperation.State.SUCCEEDED) throw error("review_required");
        if ("IMPORT_CONTENT".equals(session.getContextJson().getString("activeStage"))) throw error("stage");
    }

    private void verifyContentEvidence(ApplicationImportSession session, UserInfo user) {
        JSONArray proofs = session.getContextJson().getJSONArray("verification");
        if (proofs == null) return;
        ApplicationInfo app = authorized(session.getApplicationId(), user);
        for (Object item : proofs) {
            JSONObject proof = (JSONObject) item; String serviceId = proof.getString("targetServiceId"); database(app, serviceId, user);
            MetaTable actual = metadata.getMetaTableWithReferences(proof.getString("targetMetadataTableId"));
            if (actual == null || !serviceId.equals(actual.getServiceId()) || !proof.getString("metadataDigest").equals(digest(TableStructureState.snapshot(actual)))) throw error("metadata_changed");
            JSONObject physical = metadata.verifyRealTable(serviceId, actual.getTableName());
            if (!proof.getString("physicalDigest").equals(digest(physical))) throw error("metadata_changed");
        }
    }

    @Override public void verifyAcceptedContent(String appId, String id, UserInfo user) {
        ApplicationVersionOperation operation = operations.getInternal(appId, id, user);
        if (operation.getType() != ApplicationVersionOperation.Type.IMPORT || !"IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"))) throw error("stage");
        ApplicationImportSession session = owned(appId, operation.getFrozenInputJson().getString("sessionId"), user, false);
        if (!"METADATA_VERIFIED".equals(session.getSessionState())) throw error("stage");
        if (!id.equals(session.getContextJson().getString("activeOperationId"))) throw error("review_required");
        verifyContentEvidence(session, user);
    }

    private JSONObject frozenStage(ApplicationImportSession session, String stage, JSONObject command) {
        JSONObject plan = session.getPlanJson().getJSONObject(stage);
        if (plan == null || !plan.getBooleanValue("canExecute") || plan.getLongValue("expiresAtMillis") <= System.currentTimeMillis()
                || !Objects.equals(plan.getString("planId"), command.getString("planId")) || !Objects.equals(plan.getString("fingerprint"), command.getString("fingerprint"))
                || !Objects.equals(plan.getString("expectedRevision"), command.getString("expectedRevision")) || !Objects.equals(plan.getString("expectedGeneration"), command.getString("expectedGeneration"))) throw error("stale");
        if ("design".equals(stage) && !session.getSessionRevision().toString().equals(plan.getString("sessionRevision"))) throw error("stale");
        return plan;
    }

    static Map<String, String> databaseMappings(JSONArray source, JSONArray mappings) {
        if (source == null || mappings == null) throw error("database_mapping"); Set<String> required = new TreeSet<>();
        for (Object item : source) required.add(((JSONObject) item).getString("serviceId")); Map<String, String> result = new LinkedHashMap<>();
        for (Object item : mappings) {
            if (!(item instanceof JSONObject row) || !row.keySet().equals(Set.of("sourceServiceId", "targetServiceId"))
                    || !(row.get("sourceServiceId") instanceof String from) || !(row.get("targetServiceId") instanceof String to) || to.isBlank()
                    || !required.contains(from) || result.putIfAbsent(from, to) != null) throw error("database_mapping");
        }
        if (!result.keySet().equals(required)) throw error("database_mapping"); return result;
    }

    static void validateExchangeSource(ProjectArchivePackage archive) {
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            if ("table".equals(definition.objectKey().getString("kind")) && !"FORMAL_BASELINE".equals(definition.state())) throw error("exchange_source");
            if (!"document".equals(definition.objectKey().getString("kind")) || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(definition.body().getString("docType"))) continue;
            JSONObject content = JSON.parseObject(definition.body().getString("docContent"));
            JSONArray tables = content == null ? null : content.getJSONArray("tables");
            if (tables != null) for (Object item : tables) { JSONObject member = (JSONObject) item, sources = member.getJSONObject("sources");
                if (sources != null && (sources.containsKey("draft") || sources.containsKey("physical"))) throw error("exchange_source");
            }
        }
    }

    private JSONArray prepareDocumentBindings(ProjectArchivePackage archive, JSONArray tablePlans, Map<String, JSONObject> byService,
                                              Map<String, JSONObject> targets, JSONArray diagnostics) {
        Map<String, JSONObject> tables = new LinkedHashMap<>(); for (Object item : tablePlans) { JSONObject row = (JSONObject) item; tables.put(row.getString("sourceTableId"), row); }
        Map<String, String> parents = new TreeMap<>(); byService.keySet().forEach(service -> parents.put(service, service));
        Map<String, Set<String>> documentServices = new LinkedHashMap<>(); Map<String, JSONObject> sourceGraphs = new LinkedHashMap<>();
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            if (!"document".equals(definition.objectKey().getString("kind")) || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(definition.body().getString("docType"))) continue;
            JSONObject content = JSON.parseObject(definition.body().getString("docContent")); if (content == null) continue;
            String docId = definition.sourceKey().getString("docId"); Set<String> services = new TreeSet<>(); JSONObject graph = content.getJSONObject("graph");
            if (graph != null) sourceGraphs.put(docId, graph);
            JSONArray members = content.getJSONArray("tables"); if (members == null) continue;
            for (Object item : members) {
                JSONObject member = (JSONObject) item, sources = member.getJSONObject("sources"), metadata = sources == null ? null : sources.getJSONObject("metadata");
                JSONObject table = metadata == null ? null : tables.get(metadata.getString("id")); if (table == null) continue;
                services.add(table.getString("targetServiceId"));
                if (graph != null && graph.getJSONArray("tables") != null && !table.containsKey("sourceLayout")) for (Object position : graph.getJSONArray("tables")) {
                    JSONObject layout = (JSONObject) position; if (!Objects.equals(member.getString("id"), layout.getString("id"))) continue;
                    JSONObject safe = new JSONObject(); if (layout.containsKey("position")) safe.put("position", layout.get("position"));
                    if (layout.getJSONArray("groupIds") != null) safe.put("groupIds", new JSONArray(layout.getJSONArray("groupIds").stream().map(value -> docId + "-" + value).toList())); table.put("sourceLayout", safe);
                }
            }
            if (!services.isEmpty()) { documentServices.put(docId, services); String root = root(parents, services.iterator().next()); for (String service : services) parents.put(root(parents, service), root); }
        }
        Map<String, Set<String>> components = new LinkedHashMap<>(); for (String service : parents.keySet()) components.computeIfAbsent(root(parents, service), ignored -> new TreeSet<>()).add(service);
        for (Set<String> component : components.values()) {
            Set<String> explicit = new TreeSet<>(); for (String service : component) { JSONObject target = targets.get(service); if (target != null && target.getString("docId") != null) explicit.add(target.getString("docId")); }
            if (explicit.size() > 1) { diagnostic(diagnostics, "design_document_split", String.join(",", component)); continue; }
            JSONObject chosen = explicit.isEmpty() ? byService.get(component.iterator().next()) : component.stream().map(byService::get).filter(value -> explicit.contains(value.getString("docId"))).findFirst().orElseThrow();
            for (String service : component) {
                JSONObject proposed = byService.get(service);
                mergeResources(chosen.getJSONObject("content").getJSONArray("resources"), proposed.getJSONObject("content").getJSONArray("resources"));
                byService.put(service, chosen);
            }
        }
        JSONArray result = new JSONArray();
        for (var entry : documentServices.entrySet()) {
            Set<String> destinations = new HashSet<>(); entry.getValue().forEach(service -> destinations.add(byService.get(service).getString("docId")));
            if (destinations.size() != 1) continue;
            JSONObject target = byService.get(entry.getValue().iterator().next()); result.add(JSONObject.of("sourceDocId", entry.getKey(), "targetDocId", target.getString("docId")));
            JSONObject graph = sourceGraphs.get(entry.getKey()); if (graph == null || graph.getJSONArray("groups") == null) continue;
            JSONArray groups = target.getJSONObject("content").getJSONObject("graph").getJSONArray("groups");
            for (Object item : graph.getJSONArray("groups")) { JSONObject group = copy((JSONObject) item); group.put("id", entry.getKey() + "-" + group.getString("id"));
                if (group.getString("parentId") != null) group.put("parentId", entry.getKey() + "-" + group.getString("parentId"));
                if (groups.stream().noneMatch(value -> group.getString("id").equals(((JSONObject) value).getString("id")))) groups.add(group);
            }
        }
        return result;
    }

    private static String root(Map<String, String> parents, String service) { String parent = parents.get(service); return parent.equals(service) ? parent : root(parents, parent); }
    private static void mergeResources(JSONArray target, JSONArray incoming) {
        for (Object item : incoming) { JSONObject resource = (JSONObject) item;
            if (target.stream().noneMatch(value -> Objects.equals(resource.getString("resourceId"), ((JSONObject) value).getString("resourceId")))) target.add(resource);
        }
    }

    private void projectDraftRelations(ProjectArchivePackage archive, JSONArray tablePlans, JSONArray diagnostics) {
        Map<String, JSONObject> tables = new LinkedHashMap<>(); for (Object item : tablePlans) { JSONObject row = (JSONObject) item; tables.put(row.getString("sourceTableId"), row); }
        for (Object item : tablePlans) { JSONObject row = (JSONObject) item;
            if (row.getString("expectedDraftFingerprint") == null) row.getJSONObject("draft").getJSONObject("metadataJson").getJSONObject("orm").put("relations", new JSONArray());
        }
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            if (!"relation".equals(definition.objectKey().getString("kind"))) continue;
            JSONObject relation = definition.body(), parent = tables.get(relation.getString("parentTableId")), child = tables.get(relation.getString("childTableId"));
            if (parent == null || child == null) { diagnostic(diagnostics, "relation_not_ready", relation.getString("relationId")); continue; }
            if (!parent.getString("targetServiceId").equals(child.getString("targetServiceId"))) {
                diagnostic(diagnostics, "relation_database_conflict", relation.getString("relationId"));
                JSONObject diagnostic = diagnostics.getJSONObject(diagnostics.size() - 1); diagnostic.put("parentTargetServiceId", parent.getString("targetServiceId")); diagnostic.put("childTargetServiceId", child.getString("targetServiceId")); continue;
            }
            if (parent.getString("expectedDraftFingerprint") != null) continue;
            for (String field : List.of("relationId", "lastUpdator", "lastUpdateTime")) relation.remove(field);
            relation.put("parentTableId", parent.getString("targetDraftId")); relation.put("childTableId", child.getString("targetDraftId"));
            parent.getJSONObject("draft").getJSONObject("metadataJson").getJSONObject("orm").getJSONArray("relations").add(relation);
        }
        for (Object item : tablePlans) { JSONObject row = (JSONObject) item; row.put("draftFingerprint", row.getJSONObject("draft").toJavaObject(TableStruct.class).getDraftFingerprint()); }
    }

    private void projectGraphRelations(ProjectArchivePackage archive, JSONArray tablePlans, JSONArray documentPlans, JSONArray diagnostics) {
        Map<String, JSONObject> tables = new LinkedHashMap<>(), documents = new LinkedHashMap<>();
        for (Object item : tablePlans) { JSONObject row = (JSONObject) item; tables.put(row.getString("sourceTableId"), row); }
        for (Object item : documentPlans) { JSONObject row = (JSONObject) item; documents.put(row.getString("docId"), row); }
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            if (!"relation".equals(definition.objectKey().getString("kind"))) continue; JSONObject body = definition.body(), parent = tables.get(body.getString("parentTableId")), child = tables.get(body.getString("childTableId"));
            if (parent == null || child == null || !Objects.equals(parent.getString("targetServiceId"), child.getString("targetServiceId"))) continue;
            if (!Objects.equals(parent.getString("docId"), child.getString("docId"))) { diagnostic(diagnostics, "design_document_split", body.getString("relationId")); continue; }
            JSONObject data = JSONObject.of("relationName", body.getString("relationName"), "relationComment", body.getString("relationComment"), "relationDetail", body.getJSONObject("relationDetail"));
            documents.get(parent.getString("docId")).getJSONObject("content").getJSONObject("graph").getJSONArray("relations").add(JSONObject.of("id", UuidOpt.getUuidAsString22(), "type", "relation",
                    "source", parent.getString("designMemberId"), "target", child.getString("designMemberId"), "data", data));
        }
    }

    private JSONObject documentPlan(ApplicationInfo app, String service, JSONObject target, UserInfo user) {
        String docId = target == null ? null : target.getString("docId"), moduleId = target == null ? null : target.getString("moduleId");
        ApplicationDocument old = docId == null ? null : documents.getDocumentById(docId);
        if (docId != null && (old == null || !app.getApplicationId().equals(old.getApplicationId()) || Boolean.TRUE.equals(old.isDeleted())
                || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(old.getDocType()))) throw error("design_target");
        if (old != null) moduleId = old.getModuleId();
        if (moduleId != null) { var module = modules.getObjectById(moduleId); if (module == null || !app.getApplicationId().equals(module.getApplicationId())) throw error("design_target"); }
        JSONObject content = old == null ? JSONObject.of("type", "database-er-module-table-design", "version", 2, "format", "unified", "resources", new JSONArray(), "tables", new JSONArray(),
                "graph", JSONObject.of("tables", new JSONArray(), "tableIds", new JSONArray(), "relations", new JSONArray(), "groups", new JSONArray())) : JSON.parseObject(old.getDocContent());
        if (content == null || content.getIntValue("version") != 2 || !(content.get("tables") instanceof JSONArray) || !(content.get("resources") instanceof JSONArray)
                || !(content.get("graph") instanceof JSONObject)) throw error("design_target");
        JSONObject graph = content.getJSONObject("graph"); for (String array : List.of("tables", "tableIds", "relations", "groups")) if (!(graph.get(array) instanceof JSONArray)) graph.put(array, new JSONArray());
        if (content.getJSONArray("resources").stream().noneMatch(value -> service.equals(((JSONObject) value).getString("resourceId")))) content.getJSONArray("resources").add(JSONObject.of("resourceId", service, "resourceName", services.getObjectById(service).getServiceName()));
        return JSONObject.of("targetServiceId", service, "docId", old == null ? UuidOpt.getUuidAsString22() : docId, "moduleId", moduleId,
                "docName", old == null ? services.getObjectById(service).getServiceName() : old.getDocName(), "expectedDocumentDigest", old == null ? null : documentDigest(old), "content", content);
    }

    /** Names are frozen during preflight; execution never renames or overwrites a different document. */
    static void allocateDocumentNames(JSONArray documents, JSONArray nodes, String parentId) {
        String parent = parentId == null || parentId.isBlank() ? null : parentId;
        if (parent != null && nodes.stream().noneMatch(value -> value instanceof JSONObject node
                && parent.equals(node.getString("id")) && "directory".equals(node.getString("type")))) throw error("design_target");
        Set<String> occupied = new HashSet<>();
        for (Object value : nodes) {
            JSONObject node = (JSONObject) value;
            String existingParent = node.getString("parentId");
            if (!Objects.equals(parent, existingParent == null || existingParent.isBlank() ? null : existingParent)) continue;
            occupied.add(WorkspaceFilePaths.segment(node.getString("type"), node.getString("fileType"), node.getString("name")).toLowerCase(Locale.ROOT));
        }
        for (Object value : documents) {
            JSONObject document = (JSONObject) value;
            if (document.getString("expectedDocumentDigest") != null) continue;
            String base = document.getString("docName"), name = base;
            for (int suffix = 2; !occupied.add(WorkspaceFilePaths.segment("file", "db", name).toLowerCase(Locale.ROOT)); suffix++)
                name = base + "(" + suffix + ")";
            document.put("docName", name); document.put("parentId", parent);
        }
    }

    static void verifyTable(TableStruct intended, MetaTable actual, JSONObject physical, DBType type) {
        if (actual == null || !intended.getServiceId().equals(actual.getServiceId()))
            throw verificationMismatch("metadata", "serviceId", intended.getServiceId(), actual == null ? null : actual.getServiceId(), false);
        if (physical == null || !"jdbc-verification".equals(physical.getString("source")))
            throw verificationMismatch("physical", "source", "jdbc-verification", physical == null ? null : physical.get("source"), true);
        MetaTable desired = intended.toTableInfo(type);
        requireStructure("metadata", TableStructureState.canonical(desired, new JSONObject(), type, false), TableStructureState.canonical(actual, new JSONObject(), type, false));
        MetaTable nativeTable = JSON.parseObject(physical.toJSONString(), MetaTable.class);
        try { nativeTable.setTableType(TableBaselineReader.tableType(physical.getString("tableType"))); }
        catch (IllegalArgumentException unsupported) { throw verificationMismatch("physical", "tableType", List.of("TABLE", "BASE TABLE", "VIEW"), physical.get("tableType"), true); }
        JSONArray nativeColumns = physical.getJSONArray("columns");
        if (nativeColumns == null) throw verificationMismatch("physical", "columns", "complete JDBC columns", null, true);
        for (var column : nativeTable.getColumns()) for (Object item : nativeColumns) { JSONObject row = (JSONObject) item;
            if (Objects.equals(column.getColumnName(), row.getString("columnName"))) { JSONObject definition = row.getJSONObject("defaultDefinition"); column.setColumnLength(row.getInteger("maxLength")); column.setDefaultValue(definition == null || !definition.getBooleanValue("present") ? null : definition.getString("expression")); }
        }
        requireStructure("physical", TableStructureState.physical(desired, type), TableStructureState.physical(nativeTable, type));
        try {
            if (!TableIndexPlanner.plan(intended, type, physical, true).isEmpty())
                throw verificationMismatch("physical", "indexes", TableStructureState.draftSupplement(intended).get("indexes"), physical.get("indexes"), false);
        } catch (ObjectException mismatch) {
            if (mismatch.getObjectData() instanceof JSONObject detail && detail.containsKey("differences")) throw mismatch;
            throw verificationMismatch("physical", "indexes", TableStructureState.draftSupplement(intended).get("indexes"), physical.get("indexes"), false);
        }
        JSONArray unknown = physical.getJSONArray("unverified");
        if (unknown != null && unknown.stream().anyMatch(value -> !"check constraints, triggers and runtime behavior".equals(String.valueOf(value))))
            throw verificationMismatch("physical", "unverified", List.of("check constraints, triggers and runtime behavior"), unknown, true);
    }

    private static ObjectException verificationMismatch(String layer, String field, Object expected, Object actual, boolean unsupported) {
        return verificationMismatch(layer, JSONArray.of(JSONObject.of("field", field, "expected", expected, "actual", actual)), unsupported);
    }
    private static ObjectException verificationMismatch(String layer, JSONArray differences, boolean unsupported) {
        return new ObjectException(JSONObject.of("layer", layer, "differences", differences, "differenceCount", differences.size(), "unsupported", unsupported),
                ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_session.metadata_not_ready"));
    }
    private static void requireStructure(String layer, JSONObject expected, JSONObject actual) {
        if (expected.equals(actual)) return;
        JSONArray differences = new JSONArray(); Set<String> fields = new TreeSet<>(expected.keySet()); fields.addAll(actual.keySet()); fields.remove("columns");
        for (String field : fields) if (!Objects.equals(expected.get(field), actual.get(field)))
            differences.add(JSONObject.of("field", field, "expected", expected.get(field), "actual", actual.get(field)));
        Map<String, JSONObject> left = comparisonColumns(expected), right = comparisonColumns(actual); Set<String> names = new TreeSet<>(left.keySet()); names.addAll(right.keySet());
        for (String name : names) {
            JSONObject wanted = left.get(name), found = right.get(name);
            if (wanted == null || found == null) { differences.add(JSONObject.of("columnName", name, "field", "presence", "expected", wanted != null, "actual", found != null)); continue; }
            Set<String> columnFields = new TreeSet<>(wanted.keySet()); columnFields.addAll(found.keySet());
            for (String field : columnFields) if (!Objects.equals(wanted.get(field), found.get(field)))
                differences.add(JSONObject.of("columnName", name, "field", field, "expected", wanted.get(field), "actual", found.get(field)));
        }
        // The named diff explains the existing strict equality; it must not hide duplicate/order differences.
        if (differences.isEmpty()) differences.add(JSONObject.of("field", "columns", "expected", expected.get("columns"), "actual", actual.get("columns")));
        throw verificationMismatch(layer, differences, false);
    }
    private static Map<String, JSONObject> comparisonColumns(JSONObject structure) {
        Map<String, JSONObject> result = new TreeMap<>();
        for (Object value : structure.getJSONArray("columns")) { JSONObject column = (JSONObject) value; result.put(column.getString(column.containsKey("columnName") ? "columnName" : "name"), column); }
        return result;
    }

    private static void tableDiagnostic(JSONArray diagnostics, String code, JSONObject table, JSONObject detail) {
        diagnostic(diagnostics, code, table.getString("sourceTableId")); JSONObject diagnostic = diagnostics.getJSONObject(diagnostics.size() - 1);
        diagnostic.put("tableName", table.getString("tableName")); diagnostic.put("targetServiceId", table.getString("targetServiceId")); diagnostic.put("targetDraftId", table.getString("targetDraftId"));
        if (detail != null) for (String field : List.of("layer", "differences", "differenceCount")) if (detail.containsKey(field)) diagnostic.put(field, detail.get(field));
    }

    private JSONArray verifyRelations(ApplicationImportSession session, JSONArray evidence, JSONArray diagnostics, UserInfo user) throws Exception {
        JSONArray result = new JSONArray(); Map<String, JSONObject> tables = new LinkedHashMap<>(); for (Object item : evidence) { JSONObject row = (JSONObject) item; tables.put(row.getString("sourceTableId"), row); }
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(selected(source(session), session.getContextJson().getJSONObject("selection"), user))) {
            if (!"relation".equals(definition.objectKey().getString("kind"))) continue; JSONObject body = definition.body();
            JSONObject parent = tables.get(body.getString("parentTableId")), child = tables.get(body.getString("childTableId"));
            if (parent == null || child == null || !parent.getString("targetServiceId").equals(child.getString("targetServiceId"))) { diagnostic(diagnostics, "relation_not_ready", body.getString("relationId")); continue; }
            MetaTable actual = metadata.getMetaTableWithReferences(parent.getString("targetMetadataTableId"));
            List<MetaRelation> matches = actual.getRelations() == null ? List.of() : actual.getRelations().stream().filter(value -> child.getString("targetMetadataTableId").equals(value.getChildTableId())
                    && Objects.equals(body.getString("relationName"), value.getRelationName()) && digest(body.getJSONObject("relationDetail")).equals(digest(value.getRelationDetail()))).toList();
            if (matches.size() != 1) diagnostic(diagnostics, "relation_not_ready", body.getString("relationId"));
            else result.add(JSONObject.of("sourceRelationId", body.getString("relationId"), "targetRelationId", matches.get(0).getRelationId()));
        }
        return result;
    }

    private void database(ApplicationInfo app, String id, UserInfo user) {
        DataService service = services.getObjectById(id);
        if (service == null || !"D".equals(service.getServiceType()) || !app.getTopUnit().equals(service.getTopUnit())
                || resourcePermissions.listApplicationResources(app.getApplicationId(), "1", null).stream().noneMatch(value -> id.equals(value.getResourceId()))) throw error("database_mapping");
        resourcePermissions.assertDataServicePower(id, user.getUserCode());
    }
    private ApplicationInfo authorized(String appId, UserInfo user) {
        ApplicationInfo app = applications.getObjectById(appId);
        if (app == null || user == null || user.getUserCode() == null || !"T".equals(app.getAppStatus()) || app.getProjectIdentity() == null || app.getProjectRevision() == null || app.getGeneration() == null) throw error("authorization");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), appId, user.getUserCode()); return app;
    }
    private ApplicationImportSession owned(String appId, String id, UserInfo user, boolean lock) {
        ApplicationInfo app = authorized(appId, user); ApplicationImportSession session = lock ? sessions.lock(id) : sessions.getObjectById(id);
        if (session == null || !appId.equals(session.getApplicationId()) || !app.getProjectIdentity().equals(session.getProjectIdentity()) || !app.getTopUnit().equals(session.getTopUnit()) || !user.getUserCode().equals(session.getCreator())) throw error("authorization"); return session;
    }
    private record SourceRead(ProjectArchivePackage archive, JSONObject diagnostic) {}

    private SourceRead readSource(ApplicationImportSession session) {
        try {
            return new SourceRead(artifacts.read(session.getArtifactKey(), session.getContentDigest()), null);
        } catch (ObjectException failure) {
            if (failure.getExceptionCode() != ObjectException.DATA_VALIDATE_ERROR) throw failure;
            String reason = "INVALID";
            for (String suffix : List.of("missing", "invalid", "conflict", "storage")) {
                if (Objects.equals(failure.getMessage(), I18nSupport.getMessage("error.project_artifact." + suffix))) {
                    reason = suffix.toUpperCase(Locale.ROOT);
                    break;
                }
            }
            return unavailableSource(session, reason, failure.getMessage());
        } catch (IOException failure) {
            return unavailableSource(session, "STORAGE", I18nSupport.getMessage("error.project_artifact.storage"));
        }
    }

    private static SourceRead unavailableSource(ApplicationImportSession session, String reason, String detail) {
        return new SourceRead(null, JSONObject.of("severity", "ERROR", "code", "import.session.source_unavailable",
                "sessionId", session.getSessionId(), "reasonCode", reason,
                "message", I18nSupport.getMessage("error.project_import_session.source_unavailable", detail)));
    }

    private ProjectArchivePackage source(ApplicationImportSession session) {
        SourceRead source = readSource(session);
        if (source.archive() == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, source.diagnostic().getString("message"));
        return source.archive();
    }
    private ProjectArchivePackage selected(ProjectArchivePackage archive, JSONObject selection, UserInfo user) {
        if (selection == null || !selection.keySet().equals(Set.of("mode", "nodeIds", "objectKeys")) || !(selection.get("nodeIds") instanceof JSONArray nodes) || !(selection.get("objectKeys") instanceof JSONArray objects)) throw error("input");
        return snapshots.selectArchive(archive, new ProjectSnapshotRequest("DRAFT".equals(archive.manifest().getString("snapshotType")) ? ProjectSnapshotRequest.SnapshotType.CURRENT : ProjectSnapshotRequest.SnapshotType.RELEASE,
                ProjectSnapshotRequest.SelectionMode.valueOf(selection.getString("mode")), nodes.toJavaList(String.class), objects.toJavaList(JSONObject.class)), user.getUserCode());
    }
    private JSONObject view(ApplicationImportSession session, UserInfo user) {
        JSONObject context = session.getContextJson(); String state = session.getSessionState(); String operationId = context.getString("activeOperationId"); JSONObject operation = null;
        if (operationId != null) { operation = operations.getOperation(session.getApplicationId(), operationId, user); if ("IMPORT_CONTENT".equals(context.getString("activeStage")) && "SUCCEEDED".equals(operation.getString("state"))) state = "COMPLETED"; }
        SourceRead source = readSource(session);
        JSONObject frozenSource = source.archive() == null ? null : ProjectExchangeManagerImpl.preview(source.archive());
        JSONArray diagnostics = new JSONArray();
        if (context.getJSONArray("diagnostics") != null) diagnostics.addAll(context.getJSONArray("diagnostics"));
        JSONObject result = JSONObject.of("sessionId", session.getSessionId(), "state", state, "sessionRevision", session.getSessionRevision().toString(), "contentDigest", session.getContentDigest(),
                "sourceAvailable", source.archive() != null, "source", frozenSource, "selection", context.get("selection"), "targetDirectoryId", context.get("targetDirectoryId"),
                "databaseCount", frozenSource == null ? null : frozenSource.getIntValue("databaseCount"), "usedDatabaseCount", context.getIntValue("usedDatabaseCount"),
                "databaseMappings", context.get("databaseMappings"), "designs", context.get("designs"), "designDocuments", publicDocuments(context.getJSONArray("designDocuments")), "diagnostics", diagnostics, "verification", context.get("verification"),
                "abandonmentVerified", context.getBooleanValue("abandonmentVerified"), "abandonedOperationId", context.get("abandonedOperationId"),
                "createTime", session.getCreateTime(), "lastUpdateTime", session.getLastUpdateTime(), "nextActions", switch (state) { case "SOURCE_FROZEN" -> List.of("design-plan", "replan", "abandon"); case "WAITING_PUBLICATION" -> List.of("publish-table", "sync-metadata", "verify", "reverify", "abandon"); case "METADATA_VERIFIED" -> List.of("import-plan", "replan", "reverify", "abandon"); default -> List.of(); });
        ApplicationVersionOperation original = null;
        if (operation != null) {
            result.put("operation", operation);
            if (!"ABANDONED".equals(state) && !"SUCCEEDED".equals(operation.getString("state"))) {
                original = operations.getInternal(session.getApplicationId(), operationId, user);
                result.put("nextActions", abandonable(original) ? List.of("query-operation", "retry-operation", "abandon") : List.of("query-operation", "retry-operation"));
            }
        }
        if (source.archive() == null) {
            List<String> actions = new ArrayList<>(List.of("restore-source", "create-session"));
            if (operation != null) actions.add("query-operation");
            if (!Set.of("COMPLETED", "ABANDONED").contains(state)) {
                if (operation != null && operation.getBooleanValue("canRetry")) actions.add("retry-operation");
                if (operation == null || "SUCCEEDED".equals(operation.getString("state")) || original != null && abandonable(original)) actions.add("abandon");
            }
            source.diagnostic().put("resolutionActions", actions);
            diagnostics.add(source.diagnostic());
            result.put("nextActions", actions);
        }
        return result;
    }
    private JSONObject withOperation(ApplicationImportSession session, ApplicationVersionOperation operation, UserInfo user) { JSONObject view = view(session, user); view.put("operation", operations.getOperation(session.getApplicationId(), operation.getOperationId(), user)); return view; }
    private void mutate(ApplicationImportSession session, long expected, UserInfo user, Consumer<ApplicationImportSession> change) {
        tx().executeWithoutResult(status -> { ApplicationImportSession locked = owned(session.getApplicationId(), session.getSessionId(), user, true); if (locked.getSessionRevision() != expected) throw error("stale"); change.accept(locked); advance(locked, expected); });
    }
    private void advance(ApplicationImportSession value, long expected) { if (sessions.advance(value, expected) != 1) throw error("stale"); value.setSessionRevision(expected + 1); }
    private TransactionTemplate tx() { return new TransactionTemplate(transactions); }
    private static void bind(JSONArray values, String kind, JSONObject source, JSONObject target) {
        TypedKey key = TypedKey.of(kind, source); JSONObject objectKey = JSONObject.of("kind", kind, "portableKey", key.portableKey());
        for (Object item : values) { JSONObject row = (JSONObject) item; if (objectKey.equals(row.getJSONObject("source"))) { if (!target.equals(row.getJSONObject("target"))) throw error("database_mapping"); return; } }
        values.add(JSONObject.of("source", objectKey, "target", target));
    }
    private static JSONObject planView(JSONObject facts) { JSONObject result = copy(facts); result.remove("tables"); result.remove("documents"); result.put("designs", facts.get("tables")); result.put("designDocuments", publicDocuments(facts.getJSONArray("documents"))); result.put("expiresAt", new Date(facts.getLongValue("expiresAtMillis"))); return result; }
    private static JSONArray publicDocuments(JSONArray documents) {
        JSONArray result = new JSONArray();
        if (documents != null) for (Object value : documents) {
            JSONObject document = (JSONObject) value;
            result.add(JSONObject.of("docId", document.getString("docId"), "docName", document.getString("docName"),
                    "moduleId", document.getString("moduleId"), "parentId", document.getString("parentId"),
                    "action", document.getString("expectedDocumentDigest") == null ? "CREATE" : "UPDATE"));
        }
        return result;
    }
    private static int usedDatabases(ProjectArchivePackage archive) {
        Set<String> databases = new HashSet<>(), used = new HashSet<>(); for (Object item : ProjectArchiveDatabases.read(archive)) databases.add(((JSONObject) item).getString("serviceId"));
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            String kind = definition.objectKey().getString("kind"); if (Set.of("application", "service", "resource-binding").contains(kind)) continue;
            SnapshotDefinition nativeRow = new SnapshotDefinition(kind, definition.sourceKey(), definition.state(), definition.version(), definition.fileType(), definition.scope(), definition.body());
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeRow)) if ("service".equals(reference.kind()) && databases.contains(reference.sourceKey().getString("serviceId"))) used.add(reference.sourceKey().getString("serviceId"));
        }
        return used.size();
    }
    private static String documentDigest(ApplicationDocument value) { return digest(JSONObject.of("docId", value.getDocId(), "applicationId", value.getApplicationId(), "moduleId", value.getModuleId(), "docType", value.getDocType(), "docName", value.getDocName(), "docContent", value.getDocContent(), "deleted", value.isDeleted())); }
    static boolean abandonable(ApplicationVersionOperation operation) {
        return operation.getState() == ApplicationVersionOperation.State.SUCCEEDED || operation.getState() == ApplicationVersionOperation.State.FAILED
                && Set.of(ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY).contains(operation.getPhase())
                && (operation.getCheckpointJson() == null || !operation.getCheckpointJson().getBooleanValue("dbApplied"));
    }
    private static String requestDigest(String id, String stage, JSONObject command) { JSONObject facts = copy(command); facts.remove("idempotencyKey"); facts.put("sessionId", id); facts.put("stage", stage); return digest(facts); }
    private static void requireProject(ApplicationInfo app, JSONObject command) { if (app.getProjectRevision() != revision(command.get("expectedRevision")) || app.getGeneration() != revision(command.get("expectedGeneration"))) throw error("stale"); }
    private static void validateWrite(JSONObject command) { fields(command, WRITE_FIELDS); key(command.get("idempotencyKey")); revision(command.get("expectedRevision")); revision(command.get("expectedGeneration")); }
    private static void fields(JSONObject value, Set<String> fields) { if (value == null || !value.keySet().equals(fields)) throw error("input"); }
    private static String key(Object value) { if (!(value instanceof String text) || !text.matches("[!-~]{1,64}")) throw error("input"); return text; }
    private static long revision(Object value) { if (!(value instanceof String text)) throw error("input"); return GitConfigValidator.parseRevision(text); }
    private static Map<String, String> stringMap(JSONObject values) { Map<String, String> result = new LinkedHashMap<>(); values.forEach((key, value) -> { if (!(value instanceof String text)) throw error("input"); result.put(key, text); }); return result; }
    private static String digest(Object value) { return ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(value)); }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(JSON.toJSONString(value, com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue)); }
    private static void diagnostic(JSONArray target, String code, String source) {
        List<String> actions = switch (code) {
            case "physical_missing" -> List.of("publish-table", "reverify", "abandon");
            case "metadata_missing" -> List.of("sync-metadata", "reverify", "abandon");
            case "metadata_stale" -> List.of("review-design", "publish-table", "sync-metadata", "reverify", "abandon");
            case "physical_unavailable" -> List.of("check-database-connection", "reverify", "abandon");
            case "unsupported_structure" -> List.of("review-unverified", "abandon", "create-session");
            case "draft_changed", "draft_conflict" -> List.of("review-design", "abandon", "create-session");
            case "relation_not_ready" -> List.of("publish-relation", "reverify", "abandon");
            case "relation_database_conflict", "table_collision", "design_document_split" -> List.of("change-database-mappings", "replan", "abandon");
            default -> List.of("replan", "abandon");
        };
        target.add(JSONObject.of("severity", "ERROR", "code", "import.session." + code, "sourceId", source,
                "message", I18nSupport.getMessage("error.project_import_session." + code), "resolutionActions", actions));
    }
    private static ObjectException error(String code) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_session." + code)); }
    private static ObjectException pending(ApplicationVersionOperation operation, UserInfo user) {
        boolean owner = Objects.equals(operation.getCreator(), user.getUserCode());
        String message = I18nSupport.getMessage("error.project_import_session.pending_operator", operation.getCreator(), operation.getOperationId());
        return new ObjectException(JSONObject.of("code", "IMPORT_OPERATION_UNRESOLVED", "operationId", operation.getOperationId(), "creator", operation.getCreator(),
                "canQuery", owner, "resolutionActions", owner ? List.of("query-operation", "retry-operation") : List.of("contact-original-operator")), ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
