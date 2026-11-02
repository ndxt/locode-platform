package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.application.dao.*;
import net.locode.platform.application.dto.*;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.*;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.utils.*;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaRelationDao;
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
import java.io.InputStream;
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
    @Autowired private MetaTableDao metaTables;
    @Autowired private MetaColumnDao metaColumns;
    @Autowired private MetaRelationDao metaRelations;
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
    @Autowired private ProjectImportErPreparationManager erPreparation;
    @Autowired private ProjectImportNativeTargetLoader nativeTargets;
    @Autowired private ProjectImportPublicationRunner publications;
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
                "sourceManifestDigest", digest(archive.manifest()), "sourceProjectIdentity", archive.manifest().getString("sourceProjectIdentity"),
                "databaseMappings", new JSONArray(), "tableChoices", new JSONArray(), "tableGroups", new JSONArray(), "preparedBindings", new JSONArray(), "skippedObjectKeys", new JSONArray(),
                "designs", new JSONArray(), "diagnostics", new JSONArray(), "verificationKeys", new JSONObject(), "usedDatabaseCount", usedDatabases(selected)));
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
        if (idempotencyKey != null) key(idempotencyKey);
        List<ApplicationImportSession> rows = sessions.listObjectsBySql("select * from F_APPLICATION_IMPORT_SESSION where APPLICATION_ID=? and PROJECT_IDENTITY=? and TOP_UNIT=? order by CREATE_TIME desc,SESSION_ID",
                new Object[]{appId, app.getProjectIdentity(), app.getTopUnit()});
        for (ApplicationImportSession value : rows == null ? List.<ApplicationImportSession>of() : rows) {
            if (idempotencyKey != null && !idempotencyKey.equals(value.getIdempotencyKey())) continue;
            if (user.getUserCode().equals(operator(value))) values.add(summary(value, false));
            else if (value.getCreator().equals(user.getUserCode()) || canReview(app, user)) values.add(summary(value, canReview(app, user)));
        }
        return values;
    }
    @Override public JSONObject get(String appId, String id, UserInfo user) { return view(owned(appId, id, user, false), user); }

    @Override public JSONObject saveDecisions(String appId, String id, JSONObject command, UserInfo user) {
        fields(command, Set.of("expectedSessionRevision", "resourceBindings", "moduleBindings", "skippedObjectKeys", "confirmedUpdateKeys"));
        long expected = revision(command.get("expectedSessionRevision"));
        JSONObject choices = copy(command); choices.remove("expectedSessionRevision");
        for (Object value : choices.values()) if (!(value instanceof JSONArray rows) || rows.size() > 10000) throw error("input");
        if (ProjectArchiveSupport.canonicalBytes(choices).length > 2 * 1024 * 1024) throw error("input");
        ApplicationImportSession session = owned(appId, id, user, false);
        mutate(session, expected, user, locked -> {
            idle(locked, user);
            // These are user choices, not target proofs. The normal preflight still verifies every binding.
            locked.getContextJson().put("contentDecisions", choices);
            locked.getPlanJson().remove("import");
        });
        ApplicationImportSession saved = owned(appId, id, user, false);
        return JSONObject.of("sessionId", saved.getSessionId(), "sessionRevision", saved.getSessionRevision().toString(),
                "contentDecisions", saved.getContextJson().get("contentDecisions"));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void preparePublicationsWithinImport(String appId, String operationId, UserInfo user) {
        ApplicationVersionOperation operation = operations.getInternal(appId, operationId, user);
        if (operation.getState() != ApplicationVersionOperation.State.RUNNING
                || operation.getPhase() != ApplicationVersionOperation.Phase.ARTIFACT_READY
                || !"IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"))) throw error("stage");
        publications.prepare(operation, user);
    }

    @Override public void publishImported(String appId, String operationId, UserInfo user) {
        ApplicationVersionOperation operation = operations.getInternal(appId, operationId, user);
        if (operation.getState() != ApplicationVersionOperation.State.SUCCEEDED
                || !"IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"))) return;
        owned(appId, operation.getFrozenInputJson().getString("sessionId"), user, false);
        publications.run(operation, user, false);
    }

    @Override public JSONObject retryPublications(String appId, String id, JSONObject command, UserInfo user) {
        fields(command, Set.of("expectedSessionRevision"));
        ApplicationImportSession session = owned(appId, id, user, false);
        if (session.getSessionRevision() != revision(command.get("expectedSessionRevision"))) throw error("stale");
        String operationId = session.getContextJson().getString("activeOperationId");
        if (operationId == null || !"IMPORT_CONTENT".equals(session.getContextJson().getString("activeStage"))) throw error("stage");
        publications.run(operations.getInternal(appId, operationId, user), user, true);
        return view(owned(appId, id, user, false), user);
    }

    @Override public JSONObject designPlan(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        optionalFields(command, Set.of("databaseMappings", "tableChoices", "expectedSessionRevision", "expectedRevision", "expectedGeneration"), Set.of("skippedObjectKeys"));
        ApplicationImportSession session = owned(appId, id, user, false); idle(session, user);
        if (!Set.of("SOURCE_FROZEN", "WAITING_PUBLICATION", "METADATA_VERIFIED").contains(session.getSessionState())) throw error("stage");
        long sessionRevision = revision(command.get("expectedSessionRevision"));
        if (sessionRevision != session.getSessionRevision()) throw error("stale");
        ApplicationInfo app = authorized(appId, user); requireProject(app, command);
        ProjectArchivePackage archive = source(session), selection = selected(archive, session.getContextJson().getJSONObject("selection"), user);
        Map<String, String> databaseMappings = databaseMappings(ProjectArchiveDatabases.read(archive), command.getJSONArray("databaseMappings"));
        JSONArray skipped = skips(selection, command.getJSONArray("skippedObjectKeys"));
        if (!(command.get("tableChoices") instanceof JSONArray choices)) throw error("input");
        JSONObject generations = new JSONObject();
        for (String target : new TreeSet<>(databaseMappings.values())) {
            database(app, target, user);
        }
        JSONArray diagnostics = new JSONArray(), tablePlans = new JSONArray(), documentPlans = new JSONArray();
        JSONArray tableGroups = tableGroups(selection, databaseMappings, choices, skipped, diagnostics);
        Map<String, JSONObject> sourceTables = new LinkedHashMap<>();
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(selection)) {
            if (!"table".equals(definition.objectKey().getString("kind")) || !"FORMAL_BASELINE".equals(definition.state())) continue;
            sourceTables.put(definition.sourceKey().getString("tableId"), definition.body());
        }
        for (Object item : tableGroups) {
            JSONObject group = (JSONObject) item; String chosen = group.getString("chosenSourceTableId"); if (chosen == null) continue;
            JSONObject body = sourceTables.get(chosen); String target = group.getString("targetServiceId"), name = group.getString("tableName");
            TableStruct old = drafts.getTableByName(target, name); if (old != null) old = drafts.getObjectById(old.getTableId());
            String draftId = old == null ? UuidOpt.getUuidAsString22() : old.getTableId();
            TableStruct projected = ProjectMetadataDraftProjection.draftForImport(body, target, draftId, chosen);
            if (old != null) projected.setPublishStatus(Objects.equals(old.getDraftFingerprint(), projected.getDraftFingerprint()) ? old.getPublishStatus() : "W");
            JSONObject draft = (JSONObject) JSON.toJSON(projected); group.put("targetDraftId", draftId);
            for (Object candidate : group.getJSONArray("candidates")) {
                JSONObject source = (JSONObject) candidate;
                JSONObject row = JSONObject.of("sourceTableId", source.getString("sourceTableId"), "chosenSourceTableId", chosen,
                        "sourceServiceId", source.getString("sourceServiceId"), "targetServiceId", target,
                        "tableName", projected.getTableName(), "targetDraftId", draftId, "expectedDraftFingerprint", old == null ? null : old.getDraftFingerprint(),
                        "draft", draft, "draftFingerprint", projected.getDraftFingerprint());
                tablePlans.add(row);
                tableCapabilities(row, services.getObjectById(target).getDBType(), diagnostics);
            }
        }
        projectDraftRelations(selection, tablePlans, skipped, diagnostics);
        JSONObject erPlan = hasErrors(diagnostics) ? JSONObject.of("identities", new JSONArray(), "documents", new JSONArray())
                : erPreparation.plan(app, selection, tablePlans, databaseMappings, skipped, session.getContextJson().getString("targetDirectoryId"));
        if (erPlan.getJSONArray("diagnostics") != null) diagnostics.addAll(erPlan.getJSONArray("diagnostics"));
        documentPlans = erPlan.getJSONArray("documents");
        Set<String> writtenServices = new TreeSet<>(); for (Object item : tablePlans) writtenServices.add(((JSONObject) item).getString("targetServiceId"));
        for (String target : writtenServices) resourceWrites.readState(target, user).getJSONObject("expectedGenerations").forEach((application, generation) -> {
            if (generations.containsKey(application) && !Objects.equals(generations.get(application), generation)) throw error("stale"); generations.put(application, generation);
        });
        JSONObject facts = JSONObject.of("sessionId", id, "sessionRevision", Long.toString(sessionRevision + 1), "sourceDigest", session.getContentDigest(),
                "sourceProjectIdentity", archive.manifest().getString("sourceProjectIdentity"),
                "expectedRevision", command.getString("expectedRevision"), "expectedGeneration", command.getString("expectedGeneration"),
                "expectedResourceGenerations", generations, "databaseMappings", command.get("databaseMappings"), "tableChoices", choices, "tableGroups", tableGroups, "skippedObjectKeys", skipped,
                "expectedSessionState", session.getSessionState(), "tables", tablePlans, "documents", documentPlans, "erPlan", erPlan,
                "diagnostics", diagnostics, "canExecute", !hasErrors(diagnostics), "expiresAtMillis", System.currentTimeMillis() + TTL);
        facts.put("planId", UuidOpt.getUuidAsString22()); facts.put("fingerprint", digest(facts));
        mutate(session, sessionRevision, user, value -> value.getPlanJson().put("design", facts));
        return planView(facts);
    }

    @Override public JSONObject design(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        validateWrite(command); ApplicationImportSession session = owned(appId, id, user, false);
        ApplicationVersionOperation previous = operationFor(session, command, "IMPORT_DESIGN", user);
        if (previous != null) return withOperation(session, previous, user);
        JSONObject plan = frozenStage(session, "design", command); idle(session, user);
        if (!Set.of("SOURCE_FROZEN", "WAITING_PUBLICATION", "METADATA_VERIFIED").contains(session.getSessionState())) throw error("stage");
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
            if (!Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(current.getState())) {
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
        ApplicationVersionOperation lockedOperation = operations.getForUpdate(appId, operation.getOperationId(), user);
        if (lockedOperation.getType() != ApplicationVersionOperation.Type.IMPORT || lockedOperation.getState() != ApplicationVersionOperation.State.RUNNING
                || lockedOperation.getPhase() != ApplicationVersionOperation.Phase.ARTIFACT_READY) throw error("review_required");
        if (!operation.getOperationId().equals(session.getContextJson().getString("activeOperationId"))
                || !session.getContentDigest().equals(plan.getString("sourceDigest")) || !Objects.equals(plan.getString("expectedSessionState"), session.getSessionState())) throw error("review_required");
        for (Object item : plan.getJSONArray("databaseMappings")) database(app, ((JSONObject) item).getString("targetServiceId"), user);
        Set<String> writtenDrafts = new HashSet<>();
        for (Object item : plan.getJSONArray("tables")) {
            JSONObject row = (JSONObject) item; if (!writtenDrafts.add(row.getString("targetDraftId"))) continue;
            TableStruct old = drafts.getTableByName(row.getString("targetServiceId"), row.getString("tableName"));
            if (old != null) old = drafts.lockById(old.getTableId());
            if (old == null != (row.getString("expectedDraftFingerprint") == null) || old != null && (!old.getTableId().equals(row.getString("targetDraftId"))
                    || !old.getDraftFingerprint().equals(row.getString("expectedDraftFingerprint")))) throw error("stale");
            TableStruct value = row.getJSONObject("draft").toJavaObject(TableStruct.class);
            if (old == null || !Objects.equals(old.getDraftFingerprint(), value.getDraftFingerprint())) {
                value.setLastUpdator(user.getUserCode()); value.setLastUpdateTime(new Date());
                if (old == null) drafts.saveNewObject(value); else drafts.updateObject(value);
            }
        }
        JSONArray prepared = erPreparation.apply(app, plan.getJSONObject("erPlan"), plan.getString("sourceProjectIdentity"), operation.getOperationId(), user);
        long revision = session.getSessionRevision();
        session.getContextJson().put("databaseMappings", plan.get("databaseMappings")); session.getContextJson().put("designs", plan.get("tables"));
        session.getContextJson().put("tableChoices", plan.get("tableChoices")); session.getContextJson().put("tableGroups", plan.get("tableGroups"));
        session.getContextJson().put("skippedObjectKeys", plan.get("skippedObjectKeys"));
        session.getContextJson().put("preparedBindings", prepared); session.getContextJson().put("verification", new JSONArray()); session.getContextJson().put("relationVerification", new JSONArray());
        session.getContextJson().put("verificationKeys", new JSONObject());
        session.getContextJson().put("designDocuments", plan.get("documents")); session.getContextJson().put("diagnostics", new JSONArray());
        session.getPlanJson().remove("import");
        session.setSessionState(plan.getJSONArray("tables").isEmpty() ? "METADATA_VERIFIED" : "WAITING_PUBLICATION");
        advance(session, revision);
        return JSONObject.of("sessionId", session.getSessionId(), "designCount", writtenDrafts.size(), "writtenDocuments", plan.getJSONArray("documents").size(),
                "designDigest", digest(plan.getJSONArray("tables")), "preparedBindingsDigest", digest(prepared),
                "scope", plan.getJSONArray("skippedObjectKeys").isEmpty() ? "FULL" : "PARTIAL", "skippedObjects", plan.getJSONArray("skippedObjectKeys").size());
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
            // Publication may follow deliberate target-dialect edits. Keep the source frozen, but
            // verify the current target design rather than overwriting those edits with the source.
            if (current == null || !Objects.equals(row.getString("targetDraftId"), current.getTableId())
                    || !serviceId.equals(current.getServiceId())
                    || !TableStructureState.key(intended.getTableName()).equals(TableStructureState.key(current.getTableName()))) {
                tableDiagnostic(diagnostics, "draft_changed", row, null); continue;
            }
            DataService service = services.getObjectById(serviceId); DBType type = service.getDBType();
            MetaTable actual = metadata.getMetaTableWithReferences(serviceId, current.getTableName()); JSONObject physical;
            try {
                if (metadata.getRealTableDetails(serviceId, current.getTableName()) == null) { tableDiagnostic(diagnostics, "physical_missing", row, null); continue; }
                physical = metadata.verifyRealTable(serviceId, current.getTableName());
            } catch (RuntimeException unavailable) { tableDiagnostic(diagnostics, "physical_unavailable", row, null); continue; }
            if (actual == null) { tableDiagnostic(diagnostics, "metadata_missing", row, null); continue; }
            JSONArray unverified;
            try {
                unverified = verifyTable(current, actual, physical, type);
            } catch (ObjectException mismatch) {
                JSONObject detail = mismatch.getObjectData() instanceof JSONObject object ? object : null;
                if (detail == null || !detail.getBooleanValue("unsupported")) { tableDiagnostic(diagnostics, "metadata_stale", row, detail); continue; }
                unverified = JSONArray.of("comparison-capability");
            } catch (UnsupportedOperationException | IllegalArgumentException unsupported) { unverified = JSONArray.of("comparison-capability"); }
            if (!unverified.isEmpty()) tableWarning(diagnostics, "unsupported_structure", row, JSONObject.of("unverified", unverified));
            JSONArray adaptations = sourceDifferences(intended, current, type);
            JSONObject adaptation = JSONObject.of("sourceDifferences", adaptations, "sourceDifferenceCount", adaptations.size());
            if (!adaptations.isEmpty()) tableWarning(diagnostics, "draft_adapted", row, adaptation);
            evidence.add(JSONObject.of("sourceTableId", sourceId, "targetServiceId", serviceId, "targetDraftId", current.getTableId(),
                    "draftFingerprint", current.getDraftFingerprint(), "sourceDraftFingerprint", intended.getDraftFingerprint(),
                    "sourceDifferences", adaptations, "sourceDifferenceCount", adaptations.size(),
                    "chosenSourceTableId", row.getString("chosenSourceTableId"), "targetMetadataTableId", actual.getTableId(),
                    "verificationStatus", unverified.isEmpty() ? "VERIFIED" : "PARTIALLY_VERIFIED", "unverified", unverified,
                    "metadataDigest", metadataDigest(actual), "physicalDigest", digest(physical), "verifiedAt", new Date()));
        }
        // Relations are independently published by their normal domain path, and never synthesized here.
        JSONArray relationEvidence = verifyRelations(session, evidence, diagnostics, user);
        mutate(session, session.getSessionRevision(), user, value -> {
            value.getContextJson().put("verification", evidence); value.getContextJson().put("relationVerification", relationEvidence);
            value.getContextJson().put("diagnostics", diagnostics); value.getContextJson().getJSONObject("verificationKeys").put(key, new Date());
            value.setSessionState(!hasErrors(diagnostics) ? "METADATA_VERIFIED" : "WAITING_PUBLICATION"); value.getPlanJson().remove("import");
        });
        return get(appId, id, user);
    }

    private JSONArray preparedBindings(ApplicationImportSession session) {
        JSONArray result = new JSONArray(); JSONArray files = session.getContextJson().getJSONArray("preparedBindings");
        if (files != null) for (Object value : files) result.add(copy((JSONObject) value));
        ApplicationInfo app = applications.getObjectById(session.getApplicationId());
        acceptPreparedDocumentEdits(session, app, result);
        JSONArray verification = session.getContextJson().getJSONArray("verification"); if (verification == null) return result;
        for (Object value : verification) { JSONObject row = (JSONObject) value;
            TypedKey source = TypedKey.of("table", JSONObject.of("tableId", row.getString("sourceTableId"))), target = TypedKey.of("table", JSONObject.of("tableId", row.getString("targetMetadataTableId")));
            var actual = nativeTargets.loadNativeTargets(app, List.of(target)).get(target);
            if (actual == null || !actual.authorized() || !actual.existing() || actual.deleted() || actual.contentDigest() == null) throw error("metadata_changed");
            result.add(JSONObject.of("source", JSONObject.of("kind", source.kind(), "key", source.key()), "target", JSONObject.of("kind", target.kind(), "key", target.key()),
                    "targetDigest", actual.contentDigest(), "chosenSourceTableId", row.getString("chosenSourceTableId"),
                    "targetDraftId", row.getString("targetDraftId"), "draftFingerprint", row.getString("draftFingerprint"),
                    "unverified", row.getJSONArray("unverified") != null && !row.getJSONArray("unverified").isEmpty()));
        }
        return result;
    }

    /** Normal ER editing/publication may update the prepared file; freeze its current body for reuse, never rewrite it. */
    private void acceptPreparedDocumentEdits(ApplicationImportSession session, ApplicationInfo app, JSONArray bindings) {
        JSONArray documents = session.getContextJson().getJSONArray("designDocuments");
        if (documents == null || documents.isEmpty()) return;
        Map<TypedKey, JSONObject> registered = new LinkedHashMap<>();
        for (Object value : documents) {
            JSONObject row = (JSONObject) value;
            if (row.getString("sourceDocId") != null) registered.put(TypedKey.of("document", JSONObject.of("docId", row.getString("sourceDocId"))), row);
            if (row.getString("sourceNodeId") != null) registered.put(TypedKey.of("file-node", JSONObject.of("id", row.getString("sourceNodeId"))), row);
        }
        List<TypedKey> keys = bindings.stream().map(value -> (JSONObject) value)
                .filter(row -> registered.containsKey(preparedKey(row.getJSONObject("source"))))
                .map(row -> preparedKey(row.getJSONObject("target"))).distinct().toList();
        if (keys.isEmpty()) return;
        var actual = nativeTargets.loadNativeTargets(app, keys);
        for (Object value : bindings) {
            JSONObject binding = (JSONObject) value; TypedKey source = preparedKey(binding.getJSONObject("source"));
            JSONObject registeredDocument = registered.get(source); if (registeredDocument == null) continue;
            TypedKey target = preparedKey(binding.getJSONObject("target"));
            var proof = actual.get(target);
            if (proof == null || !target.equals(proof.key()) || !proof.authorized() || !proof.keyCapacityVerified()
                    || !proof.existing() || proof.deleted() || !"W".equals(proof.allowedAccess())
                    || proof.contentDigest() == null || proof.definitions().size() != 1 || binding.getBooleanValue("finalize")) throw error("prepared_document_changed");
            JSONObject body = proof.definitions().get(0).body();
            boolean document = "document".equals(source.kind());
            String idField = document ? "docId" : "id", expectedId = registeredDocument.getString(document ? "docId" : "nodeId");
            if (!source.kind().equals(target.kind()) || !Objects.equals(expectedId, target.key().getString(idField))
                    || !Objects.equals(expectedId, body.getString(idField))
                    || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(body.getString("docType"))
                    || (document ? !Objects.equals(app.getApplicationId(), body.getString("applicationId"))
                        || !Objects.equals(registeredDocument.getString("moduleId"), body.getString("moduleId"))
                        : !"file".equals(body.getString("type")) || !Objects.equals(registeredDocument.getString("docId"), body.getString("remoteId"))))
                throw error("prepared_document_changed");
            binding.put("targetDigest", proof.contentDigest());
        }
    }

    private static TypedKey preparedKey(JSONObject value) {
        return TypedKey.of(value.getString("kind"), value.getJSONObject("key"));
    }

    @Override public JSONObject importPlan(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        optionalFields(command, Set.of("moduleBindings", "resourceBindings", "confirmedUpdateKeys", "expectedRevision", "expectedGeneration"), Set.of("skippedObjectKeys"));
        ApplicationImportSession session = owned(appId, id, user, false); idle(session, user);
        if (!"METADATA_VERIFIED".equals(session.getSessionState())) throw error("stage");
        JSONObject body = copy(command); JSONArray bindings = body.getJSONArray("resourceBindings"); if (bindings == null) throw error("input");
        JSONArray skipped = new JSONArray();
        if (session.getContextJson().getJSONArray("skippedObjectKeys") != null) skipped.addAll(session.getContextJson().getJSONArray("skippedObjectKeys"));
        if (command.getJSONArray("skippedObjectKeys") != null) for (Object value : command.getJSONArray("skippedObjectKeys")) if (!skipped.contains(value)) skipped.add(value);
        body.put("skippedObjectKeys", skipped);
        for (Object item : session.getContextJson().getJSONArray("databaseMappings")) {
            JSONObject row = (JSONObject) item; bind(bindings, "service", JSONObject.of("serviceId", row.getString("sourceServiceId")), JSONObject.of("serviceId", row.getString("targetServiceId")));
        }
        JSONArray proofs = session.getContextJson().getJSONArray("verification"); if (proofs == null) proofs = new JSONArray();
        for (Object item : proofs) {
            JSONObject row = (JSONObject) item;
            TableStruct draft = drafts.getObjectById(row.getString("targetDraftId"));
            if (draft == null || !Objects.equals(row.getString("targetServiceId"), draft.getServiceId())
                    || !Objects.equals(row.getString("draftFingerprint"), draft.getDraftFingerprint())) throw error("metadata_changed");
            MetaTable actual = metadata.getMetaTableWithReferences(row.getString("targetMetadataTableId"));
            if (actual == null || !row.getString("targetServiceId").equals(actual.getServiceId()) || !row.getString("metadataDigest").equals(metadataDigest(actual))) throw error("metadata_changed");
            bind(bindings, "table", JSONObject.of("tableId", row.getString("sourceTableId")), JSONObject.of("tableId", actual.getTableId()));
        }
        JSONArray relations = session.getContextJson().getJSONArray("relationVerification");
        if (relations != null) for (Object item : relations) { JSONObject row = (JSONObject) item; bind(bindings, "relation", JSONObject.of("relationId", row.getString("sourceRelationId")), JSONObject.of("relationId", row.getString("targetRelationId"))); }
        body.put("uploadId", session.getContextJson().getString("uploadId")); body.put("selection", session.getContextJson().get("selection")); body.put("targetDirectoryId", session.getContextJson().get("targetDirectoryId"));
        ProjectArchivePackage archive = source(session); JSONObject response = plans.planArchivePrepared(appId, body, archive, preparedBindings(session), user);
        JSONObject facts = copy(response);
        if (response.getBooleanValue("canExecute")) {
            FrozenPlan plan = plans.getFrozenPlan(appId, response.getString("planId"), response.getString("fingerprint"), user);
            String selectedArtifact = artifacts.write(UuidOpt.getUuidAsString22(), "import", plan.archive());
            facts.put("applyPlan", plan.toFacts()); facts.put("artifactKey", selectedArtifact); facts.put("expiresAtMillis", response.getDate("expiresAt").getTime());
        }
        JSONObject choices = JSONObject.of("moduleBindings", command.get("moduleBindings"), "resourceBindings", command.get("resourceBindings"),
                "confirmedUpdateKeys", command.get("confirmedUpdateKeys"), "skippedObjectKeys", command.getJSONArray("skippedObjectKeys") == null ? new JSONArray() : command.getJSONArray("skippedObjectKeys"));
        mutate(session, session.getSessionRevision(), user, value -> {
            value.getPlanJson().put("import", facts); value.getContextJson().put("contentDecisions", copy(choices));
        }); response.put("sessionId", id); return response;
    }

    @Override public JSONObject execute(String appId, String id, JSONObject command, UserInfo user) throws Exception {
        validateWrite(command); ApplicationImportSession session = owned(appId, id, user, false);
        ApplicationVersionOperation prior = operationFor(session, command, "IMPORT_CONTENT", user);
        if (prior != null) return withOperation(session, prior, user);
        idle(session, user); if (!"METADATA_VERIFIED".equals(session.getSessionState())) throw error("stage");
        source(session);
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
                ApplicationVersionOperation operation = operations.getForUpdate(appId, operationId, user);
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

    @Override public JSONObject takeOver(String appId, String id, JSONObject command, UserInfo user) {
        fields(command, Set.of("expectedSessionRevision", "reason")); long expected = revision(command.get("expectedSessionRevision"));
        if (!(command.get("reason") instanceof String reason) || reason.isBlank() || reason.length() > 500) throw error("input");
        tx().executeWithoutResult(status -> {
            ApplicationInfo app = applications.getApplicationForUpdate(appId); authorized(appId, user); if (!canReview(app, user)) throw error("authorization");
            ApplicationImportSession session = sessions.lock(id); assertSessionProject(app, session);
            if (session.getSessionRevision() != expected) throw error("stale");
            String operationId = session.getContextJson().getString("activeOperationId");
            if (operationId != null) {
                ApplicationVersionOperation operation = operationDao.findForUpdate(operationId);
                if (operation == null || operation.getType() != ApplicationVersionOperation.Type.IMPORT
                        || !Objects.equals(session.getApplicationId(), operation.getApplicationId()) || !Objects.equals(session.getTopUnit(), operation.getTopUnit())
                        || !Objects.equals(session.getProjectIdentity(), operation.getProjectIdentity())) throw error("authorization");
                operations.takeOver(appId, operationId, JSONObject.of("expectedState", operation.getOperationState(), "expectedPhase", operation.getOperationPhase(), "reason", reason), user);
            }
            session.getContextJson().put("reviewOperator", user.getUserCode()); session.getContextJson().put("reviewReason", reason);
            session.getContextJson().put("reviewedAt", new Date().getTime()); advance(session, expected);
        });
        return get(appId, id, user);
    }

    @Override public JSONObject restoreSource(String appId, String id, InputStream zip, UserInfo user) throws Exception {
        ApplicationImportSession session = owned(appId, id, user, false);
        String manifestDigest = session.getContextJson().getString("sourceManifestDigest"), sourceIdentity = session.getContextJson().getString("sourceProjectIdentity");
        if (manifestDigest == null || sourceIdentity == null) throw error("source_facts_missing");
        if (zip == null) throw error("input");
        ProjectArchivePackage archive = ProjectArchiveIO.readZip(zip.readNBytes(Math.toIntExact(ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes() + 1)));
        if (!session.getContentDigest().equals(archive.manifest().getString("contentDigest")) || !manifestDigest.equals(digest(archive.manifest()))
                || !sourceIdentity.equals(archive.manifest().getString("sourceProjectIdentity"))) throw error("source_mismatch");
        artifacts.restoreSameArchive(session.getArtifactKey(), session.getContentDigest(), archive);
        mutate(session, session.getSessionRevision(), user, value -> {
            value.getContextJson().put("sourceRestoredBy", user.getUserCode()); value.getContextJson().put("sourceRestoredAt", new Date().getTime());
        });
        return get(appId, id, user);
    }

    private OperationBeginResult accept(ApplicationImportSession session, JSONObject command, String stage, JSONObject facts, UserInfo user) {
        return tx().execute(status -> {
            applications.getApplicationForUpdate(session.getApplicationId());
            ApplicationImportSession locked = owned(session.getApplicationId(), session.getSessionId(), user, true); idle(locked, user);
            if (!Objects.equals(locked.getSessionRevision(), session.getSessionRevision())) throw error("stale");
            for (ApplicationVersionOperation pending : operationDao.listObjectsBySql("select * from F_APPLICATION_VERSION_OPERATION where APPLICATION_ID=? and PROJECT_IDENTITY=? "
                    + "and OPERATION_TYPE='IMPORT' and OPERATION_STATE not in ('SUCCEEDED','ABANDONED') order by OPERATION_ID for update",
                    new Object[]{locked.getApplicationId(), locked.getProjectIdentity()})) {
                String parentId = pending.getFrozenInputJson() == null ? null : pending.getFrozenInputJson().getString("sessionId");
                ApplicationImportSession parent = parentId == null ? null : sessions.getObjectById(parentId);
                if (parent == null || !"ABANDONED".equals(parent.getSessionState()) || !parent.getContextJson().getBooleanValue("abandonmentVerified")
                        || !pending.getOperationId().equals(parent.getContextJson().getString("abandonedOperationId")) || !abandonable(pending)) throw pending(pending, user);
            }
            JSONObject input = copy(facts); input.put("sessionId", session.getSessionId()); input.put("stage", stage);
            input.put("tracking", JSONObject.of("kind", "IMPORT_DESIGN".equals(stage) ? "import-design" : "import", "command", copy(command), "sessionId", session.getSessionId()));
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

    private void verifyContentEvidence(ApplicationImportSession session, UserInfo user, boolean currentRead, JSONArray proofs) {
        if (proofs == null) return;
        ApplicationInfo app = authorized(session.getApplicationId(), user);
        Map<String, MetaTable> lockedMetadata = new HashMap<>();
        Map<String, String> verifiedDraftNames = new HashMap<>();
        if (currentRead) {
            // Apply has already acquired every actual draft key together with native targets in the
            // global role -> draft -> metadata -> column -> relation order. These are current rereads.
            for (String draftId : proofs.stream().map(value -> ((JSONObject) value).getString("targetDraftId")).distinct().sorted().toList()) {
                TableStruct actual = drafts.lockById(draftId);
                JSONObject proof = proofs.stream().map(value -> (JSONObject) value).filter(value -> draftId.equals(value.getString("targetDraftId"))).findFirst().orElseThrow();
                if (actual == null || !Objects.equals(proof.getString("targetServiceId"), actual.getServiceId())
                        || !Objects.equals(proof.getString("draftFingerprint"), actual.getDraftFingerprint())) throw error("metadata_changed");
                verifiedDraftNames.put(draftId, actual.getTableName());
            }
            List<String> ids = proofs.stream().map(value -> ((JSONObject) value).getString("targetMetadataTableId")).distinct().sorted().toList();
            if (!ids.isEmpty()) {
                String placeholders = String.join(",", Collections.nCopies(ids.size(), "?"));
                for (MetaTable table : metaTables.listObjectsBySql("select * from F_META_TABLE where TABLE_ID in (" + placeholders + ") order by TABLE_ID for update", ids.toArray())) lockedMetadata.put(table.getTableId(), table);
                List<MetaColumn> columns = metaColumns.listObjectsBySql("select * from F_META_COLUMN where TABLE_ID in (" + placeholders + ") order by TABLE_ID,COLUMN_NAME for update", ids.toArray());
                List<MetaRelation> relations = metaRelations.listObjectsBySql("select * from F_META_RELATION where PARENT_TABLE_ID in (" + placeholders + ") order by RELATION_ID for update", ids.toArray());
                for (MetaTable table : lockedMetadata.values()) {
                    table.setColumns(columns.stream().filter(value -> table.getTableId().equals(value.getTableId())).toList());
                    table.setRelations(relations.stream().filter(value -> table.getTableId().equals(value.getParentTableId())).toList());
                }
            }
        }
        for (Object item : proofs) {
            JSONObject proof = (JSONObject) item; String serviceId = proof.getString("targetServiceId"); database(app, serviceId, user);
            if (!currentRead) {
                TableStruct draft = drafts.getObjectById(proof.getString("targetDraftId"));
                if (draft == null || !Objects.equals(serviceId, draft.getServiceId()) || !Objects.equals(proof.getString("draftFingerprint"), draft.getDraftFingerprint())) throw error("metadata_changed");
                verifiedDraftNames.put(draft.getTableId(), draft.getTableName());
            }
            MetaTable actual = currentRead ? lockedMetadata.get(proof.getString("targetMetadataTableId")) : metadata.getMetaTableWithReferences(proof.getString("targetMetadataTableId"));
            if (actual == null || !serviceId.equals(actual.getServiceId()) || !proof.getString("metadataDigest").equals(metadataDigest(actual))) throw error("metadata_changed");
            // Verification froze the draft's requested identity, including case-fold audit fields.
            // Use that same fingerprint-checked request when rereading the native table; the
            // metadata row may legitimately store PostgreSQL's lowercase physical name.
            JSONObject physical = metadata.verifyRealTable(serviceId, verifiedDraftNames.get(proof.getString("targetDraftId")));
            if (!proof.getString("physicalDigest").equals(digest(physical))) throw error("metadata_changed");
        }
    }

    @Override
    @Transactional(propagation = Propagation.REQUIRED, timeout = 90)
    public void verifyAcceptedContent(String appId, String id, UserInfo user) {
        applications.getApplicationForUpdate(appId);
        ApplicationVersionOperation operation = operations.getInternal(appId, id, user);
        if (operation.getType() != ApplicationVersionOperation.Type.IMPORT || !"IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"))) throw error("stage");
        ApplicationImportSession session = owned(appId, operation.getFrozenInputJson().getString("sessionId"), user, true);
        if (!"METADATA_VERIFIED".equals(session.getSessionState())) throw error("stage");
        if (!id.equals(session.getContextJson().getString("activeOperationId"))) throw error("review_required");
        JSONArray prepared = operation.getFrozenInputJson().getJSONObject("applyPlan").getJSONArray("preparedBindings");
        JSONArray evidence = session.getContextJson().getJSONArray("verification"), selectedProofs = new JSONArray();
        if (prepared == null || evidence == null) throw error("metadata_changed");
        for (Object value : prepared) {
            JSONObject binding = (JSONObject) value, source = binding.getJSONObject("source");
            if (!"table".equals(source.getString("kind"))) continue;
            String sourceId = source.getJSONObject("key").getString("tableId");
            List<JSONObject> matches = evidence.stream().map(item -> (JSONObject) item).filter(item -> sourceId.equals(item.getString("sourceTableId"))).toList();
            if (matches.size() != 1) throw error("metadata_changed"); JSONObject proof = matches.get(0);
            if (!Objects.equals(binding.getString("targetDraftId"), proof.getString("targetDraftId"))
                    || !Objects.equals(binding.getString("draftFingerprint"), proof.getString("draftFingerprint"))
                    || !Objects.equals(binding.getJSONObject("target").getJSONObject("key").getString("tableId"), proof.getString("targetMetadataTableId"))) throw error("metadata_changed");
            selectedProofs.add(proof);
        }
        verifyContentEvidence(session, user, true, selectedProofs);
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

    /** Every collision is resolved by an explicit source choice, never iteration order. */
    static JSONArray tableGroups(ProjectArchivePackage archive, Map<String, String> mappings, JSONArray choices, JSONArray skipped, JSONArray diagnostics) {
        if (choices == null) throw error("input");
        Map<String, JSONObject> groups = new TreeMap<>();
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            if (!"table".equals(definition.objectKey().getString("kind")) || !"FORMAL_BASELINE".equals(definition.state())) continue;
            if (skipped.contains(definition.objectKey())) continue;
            JSONObject table = definition.body(); String target = mappings.get(table.getString("serviceId")), name = TableStructureState.key(table.getString("tableName"));
            if (target == null || name.isBlank()) throw error("database_mapping");
            JSONObject group = groups.computeIfAbsent(target + "\n" + name, ignored -> JSONObject.of("targetServiceId", target, "tableName", name,
                    "candidates", new JSONArray(), "sourceTableIds", new JSONArray()));
            String source = definition.sourceKey().getString("tableId"); group.getJSONArray("sourceTableIds").add(source);
            group.getJSONArray("candidates").add(JSONObject.of("sourceServiceId", table.getString("serviceId"), "sourceTableId", source, "tableName", table.getString("tableName")));
        }
        Set<String> supplied = new HashSet<>();
        for (Object value : choices) {
            if (!(value instanceof JSONObject choice) || !choice.keySet().equals(Set.of("targetServiceId", "tableName", "sourceTableId"))
                    || !(choice.get("targetServiceId") instanceof String target) || !(choice.get("tableName") instanceof String name)
                    || !(choice.get("sourceTableId") instanceof String source)) throw error("input");
            String key = target + "\n" + TableStructureState.key(name); JSONObject group = groups.get(key);
            if (!supplied.add(key) || group == null || group.getJSONArray("sourceTableIds").size() < 2
                    || !group.getJSONArray("sourceTableIds").contains(source)) throw error("input");
            group.put("chosenSourceTableId", source);
        }
        for (JSONObject group : groups.values()) {
            if (group.getJSONArray("sourceTableIds").size() == 1) group.put("chosenSourceTableId", group.getJSONArray("sourceTableIds").getString(0));
            else if (group.getString("chosenSourceTableId") == null) {
                diagnostic(diagnostics, "table_source_selection_required", null);
                JSONObject diagnostic = diagnostics.getJSONObject(diagnostics.size() - 1);
                for (String field : List.of("targetServiceId", "tableName", "candidates")) diagnostic.put(field, group.get(field));
            }
        }
        return new JSONArray(groups.values());
    }

    private static void tableCapabilities(JSONObject row, DBType type, JSONArray diagnostics) {
        JSONObject metadata = row.getJSONObject("draft").getJSONObject("metadataJson");
        JSONArray columns = metadata == null ? null : metadata.getJSONArray("columns"); if (columns == null) return;
        for (Object value : columns) {
            JSONObject column = (JSONObject) value; String fieldType = column.getString("fieldType"); String reason = null;
            if (FieldType.getAllTypeMap().keySet().stream().noneMatch(known -> known.equalsIgnoreCase(fieldType))) reason = "fieldType";
            else try { FieldType.mapToDatabaseType(fieldType, type); } catch (UnsupportedOperationException | IllegalArgumentException unsupported) { reason = "databaseTypeMapping"; }
            if (reason != null) {
                tableWarning(diagnostics, "unsupported_structure", row, JSONObject.of("unverified", JSONArray.of(JSONObject.of("columnName", column.getString("columnName"), "field", reason, "fieldType", fieldType))));
            }
        }
    }

    private static boolean hasErrors(JSONArray diagnostics) {
        return diagnostics.stream().anyMatch(value -> "ERROR".equals(((JSONObject) value).getString("severity")));
    }

    private static void tableWarning(JSONArray diagnostics, String code, JSONObject row, JSONObject detail) {
        tableDiagnostic(diagnostics, code, row, detail); diagnostics.getJSONObject(diagnostics.size() - 1).put("severity", "WARN");
        if (detail != null && detail.containsKey("unverified")) diagnostics.getJSONObject(diagnostics.size() - 1).put("unverified", detail.get("unverified"));
    }

    private void projectDraftRelations(ProjectArchivePackage archive, JSONArray tablePlans, JSONArray skipped, JSONArray diagnostics) {
        Map<String, JSONObject> tables = new LinkedHashMap<>(); for (Object item : tablePlans) { JSONObject row = (JSONObject) item; tables.put(row.getString("sourceTableId"), row); }
        for (Object item : tablePlans) { JSONObject row = (JSONObject) item;
            row.getJSONObject("draft").getJSONObject("metadataJson").getJSONObject("orm").put("relations", new JSONArray());
        }
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            if (!"relation".equals(definition.objectKey().getString("kind"))) continue;
            if (skipped.contains(definition.objectKey())) continue;
            JSONObject relation = definition.body(), parent = tables.get(relation.getString("parentTableId")), child = tables.get(relation.getString("childTableId"));
            if (parent == null || child == null) { diagnostic(diagnostics, "relation_not_ready", relation.getString("relationId")); continue; }
            if (!parent.getString("targetServiceId").equals(child.getString("targetServiceId"))) {
                diagnostic(diagnostics, "relation_database_conflict", relation.getString("relationId"));
                JSONObject diagnostic = diagnostics.getJSONObject(diagnostics.size() - 1); diagnostic.put("parentTargetServiceId", parent.getString("targetServiceId")); diagnostic.put("childTargetServiceId", child.getString("targetServiceId")); continue;
            }
            if (!Objects.equals(parent.getString("sourceTableId"), parent.getString("chosenSourceTableId"))) continue;
            for (String field : List.of("relationId", "lastUpdator", "lastUpdateTime")) relation.remove(field);
            relation.put("parentTableId", parent.getString("targetDraftId")); relation.put("childTableId", child.getString("targetDraftId"));
            parent.getJSONObject("draft").getJSONObject("metadataJson").getJSONObject("orm").getJSONArray("relations").add(relation);
        }
        for (Object item : tablePlans) { JSONObject row = (JSONObject) item; row.put("draftFingerprint", row.getJSONObject("draft").toJavaObject(TableStruct.class).getDraftFingerprint()); }
    }

    /** A completed check reports unsupported capabilities without inventing a successful physical proof. */
    static JSONArray verifyTable(TableStruct intended, MetaTable actual, JSONObject physical, DBType type) {
        JSONArray unverified = new JSONArray();
        if (actual == null || !intended.getServiceId().equals(actual.getServiceId()) || actual.getTableId() == null
                || !TableStructureState.key(intended.getTableName()).equals(TableStructureState.key(actual.getTableName())))
            throw verificationMismatch("metadata", "identity", intended.getTableName(), actual == null ? null : actual.getTableName(), false);
        JSONObject definition = intended.getMetadataJson(); JSONArray sourceColumns = definition == null ? null : definition.getJSONArray("columns");
        if (sourceColumns == null) { unverified.add("design-columns"); return unverified; }
        Set<String> names = new TreeSet<>(), unsupportedColumns = new TreeSet<>();
        for (Object value : sourceColumns) {
            JSONObject column = (JSONObject) value; String name = TableStructureState.key(column.getString("columnName"));
            if (name.isBlank() || !names.add(name)) throw error("input");
            String fieldType = column.getString("fieldType");
            boolean supported = FieldType.getAllTypeMap().keySet().stream().anyMatch(known -> known.equalsIgnoreCase(fieldType));
            try { if (supported) FieldType.mapToDatabaseType(fieldType, type); }
            catch (UnsupportedOperationException | IllegalArgumentException unavailable) { supported = false; }
            if (!supported) { unsupportedColumns.add(name); unverified.add("field-type:" + name); }
        }
        if (actual.getColumns() == null) unverified.add("metadata-columns");
        else requireColumnNames("metadata", names, actual.getColumns().stream().map(column -> TableStructureState.key(column.getColumnName())).toList());
        TableStruct comparable = JSON.parseObject(JSON.toJSONString(intended)).toJavaObject(TableStruct.class);
        comparable.getMetadataJson().getJSONArray("columns").removeIf(value -> unsupportedColumns.contains(TableStructureState.key(((JSONObject) value).getString("columnName"))));
        MetaTable desired = comparable.toTableInfo(type);
        if (actual.getColumns() != null) {
            MetaTable known = TableStructureState.snapshot(actual).toJavaObject(MetaTable.class);
            known.getColumns().removeIf(column -> unsupportedColumns.contains(TableStructureState.key(column.getColumnName())));
            requireStructure("metadata", comparableMetadata(desired, type), comparableMetadata(known, type));
        }
        if (physical == null || !"jdbc-verification".equals(physical.getString("source"))) { unverified.add("physical-evidence"); return unverified; }
        JSONArray physicalColumns = physical.getJSONArray("columns");
        if (physicalColumns == null) { unverified.add("physical-columns"); return unverified; }
        requireColumnNames("physical", names, physicalColumns.stream().map(value -> TableStructureState.key(((JSONObject) value).getString("columnName"))).toList());
        JSONObject knownPhysical = copy(physical);
        knownPhysical.getJSONArray("columns").removeIf(value -> unsupportedColumns.contains(TableStructureState.key(((JSONObject) value).getString("columnName"))));
        MetaTable nativeTable = knownPhysical.toJavaObject(MetaTable.class); boolean tableTypeSupported = true;
        try { nativeTable.setTableType(TableBaselineReader.tableType(physical.getString("tableType"))); }
        catch (IllegalArgumentException unavailable) { unverified.add("physical-table-type"); tableTypeSupported = false; }
        for (var column : nativeTable.getColumns()) for (Object item : knownPhysical.getJSONArray("columns")) {
            JSONObject row = (JSONObject) item;
            if (Objects.equals(column.getColumnName(), row.getString("columnName"))) {
                JSONObject defaultValue = row.getJSONObject("defaultDefinition"); column.setColumnLength(row.getInteger("maxLength"));
                column.setDefaultValue(defaultValue == null || !defaultValue.getBooleanValue("present") ? null : defaultValue.getString("expression"));
            }
        }
        if (tableTypeSupported) requireStructure("physical", TableStructureState.physical(desired, type), TableStructureState.physical(nativeTable, type));
        try {
            if (!TableIndexPlanner.plan(comparable, type, physical, true).isEmpty())
                throw verificationMismatch("physical", "indexes", TableStructureState.draftSupplement(intended).get("indexes"), physical.get("indexes"), false);
        } catch (ObjectException mismatch) {
            if (Objects.equals(mismatch.getMessage(), I18nSupport.getMessage("error.611.index_evidence_unavailable"))) unverified.add("physical-indexes");
            else if (mismatch.getObjectData() instanceof JSONObject detail && detail.containsKey("differences")) throw mismatch;
            else throw verificationMismatch("physical", "indexes", TableStructureState.draftSupplement(intended).get("indexes"), physical.get("indexes"), false);
        } catch (UnsupportedOperationException | IllegalArgumentException unavailable) { unverified.add("physical-indexes"); }
        JSONArray unknown = physical.getJSONArray("unverified"); if (unknown != null) for (Object value : unknown) if (!unverified.contains(value)) unverified.add(value);
        return unverified;
    }

    private static void requireColumnNames(String layer, Set<String> expected, List<String> actual) {
        Set<String> found = new TreeSet<>(actual);
        if (actual.size() == found.size() && expected.equals(found)) return;
        JSONArray differences = new JSONArray(); Set<String> names = new TreeSet<>(expected); names.addAll(found);
        for (String name : names) if (expected.contains(name) != found.contains(name)) differences.add(JSONObject.of("columnName", name,
                "field", "presence", "expected", expected.contains(name), "actual", found.contains(name)));
        if (differences.isEmpty()) differences.add(JSONObject.of("field", "column-presence", "expected", expected, "actual", actual));
        throw verificationMismatch(layer, differences, false);
    }

    /** Use centit-database's target dialect mapping before comparing metadata type/precision aliases. */
    private static JSONObject comparableMetadata(MetaTable table, DBType type) {
        JSONObject result = TableStructureState.canonical(table, new JSONObject(), type, false);
        Map<String, JSONObject> physical = comparisonColumns(TableStructureState.physical(table, type));
        for (Object value : result.getJSONArray("columns")) {
            JSONObject column = (JSONObject) value, nativeColumn = physical.get(column.getString("columnName"));
            if (nativeColumn == null) continue;
            column.put("fieldType", nativeColumn.get("type"));
            if (nativeColumn.containsKey("length")) { column.put("columnLength", nativeColumn.get("length")); column.put("scale", nativeColumn.get("scale")); }
            else { column.remove("columnLength"); column.remove("scale"); }
        }
        return result;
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
        throw verificationMismatch(layer, structureDifferences(expected, actual), false);
    }

    /** Source adaptation is an explanation, never a replacement for target physical verification. */
    static JSONArray sourceDifferences(TableStruct source, TableStruct target, DBType type) {
        if (Objects.equals(source.getDraftFingerprint(), target.getDraftFingerprint())) return new JSONArray();
        try {
            MetaTable sourceTable = source.toTableInfo(type), targetTable = target.toTableInfo(type);
            JSONObject expected = comparableMetadata(sourceTable, type), actual = comparableMetadata(targetTable, type);
            expected.put("indexes", TableStructureState.canonical(sourceTable, TableStructureState.draftSupplement(source), type, false).get("indexes"));
            actual.put("indexes", TableStructureState.canonical(targetTable, TableStructureState.draftSupplement(target), type, false).get("indexes"));
            expected.put("viewSql", TableStructureState.viewSql(source.extraViewSql()));
            actual.put("viewSql", TableStructureState.viewSql(target.extraViewSql()));
            return expected.equals(actual) ? new JSONArray() : structureDifferences(expected, actual);
        } catch (ObjectException | UnsupportedOperationException | IllegalArgumentException unsupportedSource) {
            // An unsupported source type may itself be what the developer repaired. Retain the
            // original source identity without converting it into a target-verification failure.
            return JSONArray.of(JSONObject.of("field", "definitionFingerprint", "expected", source.getDraftFingerprint(), "actual", target.getDraftFingerprint()));
        }
    }

    private static JSONArray structureDifferences(JSONObject expected, JSONObject actual) {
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
        return differences;
    }
    private static Map<String, JSONObject> comparisonColumns(JSONObject structure) {
        Map<String, JSONObject> result = new TreeMap<>();
        for (Object value : structure.getJSONArray("columns")) { JSONObject column = (JSONObject) value; result.put(column.getString(column.containsKey("columnName") ? "columnName" : "name"), column); }
        return result;
    }

    private static void tableDiagnostic(JSONArray diagnostics, String code, JSONObject table, JSONObject detail) {
        diagnostic(diagnostics, code, table.getString("sourceTableId")); JSONObject diagnostic = diagnostics.getJSONObject(diagnostics.size() - 1);
        diagnostic.put("tableName", table.getString("tableName")); diagnostic.put("targetServiceId", table.getString("targetServiceId")); diagnostic.put("targetDraftId", table.getString("targetDraftId"));
        if (detail != null) for (String field : List.of("layer", "differences", "differenceCount", "sourceDifferences", "sourceDifferenceCount")) if (detail.containsKey(field)) diagnostic.put(field, detail.get(field));
    }

    private JSONArray verifyRelations(ApplicationImportSession session, JSONArray evidence, JSONArray diagnostics, UserInfo user) throws Exception {
        JSONArray result = new JSONArray(); Map<String, JSONObject> tables = new LinkedHashMap<>(); for (Object item : evidence) { JSONObject row = (JSONObject) item; tables.put(row.getString("sourceTableId"), row); }
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(selected(source(session), session.getContextJson().getJSONObject("selection"), user))) {
            if (!"relation".equals(definition.objectKey().getString("kind"))) continue; JSONObject body = definition.body();
            if (session.getContextJson().getJSONArray("skippedObjectKeys") != null && session.getContextJson().getJSONArray("skippedObjectKeys").contains(definition.objectKey())) continue;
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
        assertSessionProject(app, session);
        if (!user.getUserCode().equals(operator(session))) throw error("authorization"); return session;
    }
    private static void assertSessionProject(ApplicationInfo app, ApplicationImportSession session) {
        if (session == null || !app.getApplicationId().equals(session.getApplicationId()) || !app.getProjectIdentity().equals(session.getProjectIdentity()) || !app.getTopUnit().equals(session.getTopUnit())) throw error("authorization");
    }
    private static String operator(ApplicationImportSession session) {
        String reviewer = session.getContextJson() == null ? null : session.getContextJson().getString("reviewOperator");
        return reviewer == null || reviewer.isBlank() ? session.getCreator() : reviewer;
    }
    private static boolean canReview(ApplicationInfo app, UserInfo user) {
        return user != null && (SecurityMetadata.isTenantAdmin(app.getTopUnit(), user.getUserCode())
                || ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER.equals(SecurityMetadata.getUserGroupRoleCode(app.getTopUnit(), user.getUserCode(), app.getApplicationId())));
    }
    private static JSONObject summary(ApplicationImportSession session, boolean canTakeOver) {
        return JSONObject.of("sessionId", session.getSessionId(), "state", session.getSessionState(), "sessionRevision", session.getSessionRevision().toString(),
                "creator", session.getCreator(), "reviewOperator", session.getContextJson().getString("reviewOperator"), "createTime", session.getCreateTime(),
                "lastUpdateTime", session.getLastUpdateTime(), "canTakeOver", canTakeOver, "sourceAvailable", null, "source", null, "nextActions", canTakeOver ? List.of("takeover") : List.of());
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
                "tableChoices", context.get("tableChoices"), "tableGroups", context.get("tableGroups"), "skippedObjectKeys", context.get("skippedObjectKeys"),
                "contentDecisions", context.get("contentDecisions"), "publication", ProjectImportPublicationRunner.publicReport(session.getResultJson().getJSONObject("publication")),
                "verificationStatus", verificationStatus(context),
                "creator", session.getCreator(), "reviewOperator", context.get("reviewOperator"), "canTakeOver", false,
                "abandonmentVerified", context.getBooleanValue("abandonmentVerified"), "abandonedOperationId", context.get("abandonedOperationId"),
                "createTime", session.getCreateTime(), "lastUpdateTime", session.getLastUpdateTime(), "nextActions", switch (state) { case "SOURCE_FROZEN" -> List.of("design-plan", "replan", "abandon"); case "WAITING_PUBLICATION" -> List.of("publish-table", "sync-metadata", "verify", "reverify", "replan", "abandon"); case "METADATA_VERIFIED" -> List.of("import-plan", "replan", "reverify", "abandon"); default -> List.of(); });
        JSONObject importPlan = session.getPlanJson() == null ? null : session.getPlanJson().getJSONObject("import");
        if (importPlan != null) result.put("importReport", JSONObject.of("diagnostics", importPlan.get("diagnostics"), "counts", importPlan.get("counts"),
                "canExecute", importPlan.get("canExecute"), "planId", importPlan.get("planId"), "retention", importPlan.get("retention")));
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
    private TransactionTemplate tx() { TransactionTemplate template = new TransactionTemplate(transactions); template.setTimeout(30); return template; }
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
                    "sourceDocId", document.getString("sourceDocId"), "sourceNodeId", document.getString("sourceNodeId"), "targetNodeId", document.getString("nodeId"), "restoring", document.getBooleanValue("restoring"),
                    "action", document.getString("expectedDocumentDigest") == null ? "CREATE" : "UPDATE"));
        }
        return result;
    }
    private static int usedDatabases(ProjectArchivePackage archive) {
        Set<String> databases = new HashSet<>(), used = new HashSet<>(); for (Object item : ProjectArchiveDatabases.read(archive)) databases.add(((JSONObject) item).getString("serviceId"));
        for (ProjectArchiveIO.DecodedDefinition definition : ProjectArchiveIO.decodeDefinitions(archive)) {
            String kind = definition.objectKey().getString("kind"); if (Set.of("application", "service", "resource-binding").contains(kind)) continue;
            SnapshotDefinition nativeRow = new SnapshotDefinition(kind, definition.sourceKey(), definition.state(), definition.version(), definition.docType(), definition.scope(), definition.body());
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeRow)) if ("service".equals(reference.kind()) && databases.contains(reference.sourceKey().getString("serviceId"))) used.add(reference.sourceKey().getString("serviceId"));
        }
        return used.size();
    }
    private static String metadataDigest(MetaTable table) {
        JSONObject snapshot = TableStructureState.snapshot(table);
        snapshot.put("columns", new JSONArray(snapshot.getJSONArray("columns").stream().sorted(Comparator.comparing(value -> ((JSONObject) value).getString("columnName"))).toList()));
        snapshot.put("relations", new JSONArray(snapshot.getJSONArray("relations").stream().sorted(Comparator.comparing(value -> ((JSONObject) value).getString("relationId"))).toList()));
        return digest(snapshot);
    }
    private static String verificationStatus(JSONObject context) {
        JSONArray designs = context.getJSONArray("designs"), evidence = context.getJSONArray("verification");
        if (designs == null || designs.isEmpty()) return "NOT_REQUIRED";
        if (evidence == null || evidence.size() != designs.size()) return "NOT_VERIFIED";
        return evidence.stream().allMatch(value -> "VERIFIED".equals(((JSONObject) value).getString("verificationStatus"))) ? "VERIFIED" : "PARTIALLY_VERIFIED";
    }
    static boolean abandonable(ApplicationVersionOperation operation) {
        return operation.getState() == ApplicationVersionOperation.State.SUCCEEDED || operation.getState() == ApplicationVersionOperation.State.FAILED
                && Set.of(ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY).contains(operation.getPhase())
                && (operation.getCheckpointJson() == null || !operation.getCheckpointJson().getBooleanValue("dbApplied"));
    }
    private static String requestDigest(String id, String stage, JSONObject command) { JSONObject facts = copy(command); facts.remove("idempotencyKey"); facts.put("sessionId", id); facts.put("stage", stage); return digest(facts); }
    private static void requireProject(ApplicationInfo app, JSONObject command) { if (app.getProjectRevision() != revision(command.get("expectedRevision")) || app.getGeneration() != revision(command.get("expectedGeneration"))) throw error("stale"); }
    private static void validateWrite(JSONObject command) { fields(command, WRITE_FIELDS); key(command.get("idempotencyKey")); revision(command.get("expectedRevision")); revision(command.get("expectedGeneration")); }
    private static void fields(JSONObject value, Set<String> fields) { if (value == null || !value.keySet().equals(fields)) throw error("input"); }
    private static void optionalFields(JSONObject value, Set<String> required, Set<String> optional) {
        if (value == null || !value.keySet().containsAll(required)) throw error("input"); Set<String> allowed = new HashSet<>(required); allowed.addAll(optional);
        if (!allowed.containsAll(value.keySet())) throw error("input");
    }
    private static JSONArray skips(ProjectArchivePackage archive, JSONArray requested) {
        JSONArray result = new JSONArray(); if (requested == null) return result;
        Set<JSONObject> keys = new HashSet<>(); for (Object value : archive.manifest().getJSONArray("objects")) keys.add(((JSONObject) value).getJSONObject("objectKey"));
        for (Object value : requested) {
            if (!(value instanceof JSONObject key) || !key.keySet().equals(Set.of("kind", "portableKey")) || !keys.contains(key) || result.contains(key)) throw error("input");
            result.add(copy(key));
        }
        return result;
    }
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
            case "unsupported_structure" -> List.of("review-unverified", "continue", "reverify", "abandon");
            case "draft_adapted" -> List.of("continue");
            case "table_source_selection_required" -> List.of("choose-table-source", "replan", "abandon");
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
        String reviewer = operation.getCheckpointJson() == null ? null : operation.getCheckpointJson().getString("reviewOperator");
        boolean owner = Objects.equals(reviewer == null ? operation.getCreator() : reviewer, user.getUserCode());
        String message = I18nSupport.getMessage("error.project_import_session.pending_operator", operation.getCreator(), operation.getOperationId());
        return new ObjectException(JSONObject.of("code", "IMPORT_OPERATION_UNRESOLVED", "operationId", operation.getOperationId(), "creator", operation.getCreator(),
                "canQuery", owner, "resolutionActions", owner ? List.of("query-operation", "retry-operation") : List.of("contact-original-operator")), ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
