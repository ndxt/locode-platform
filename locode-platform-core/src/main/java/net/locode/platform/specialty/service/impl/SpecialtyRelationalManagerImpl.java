package net.locode.platform.specialty.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.specialty.dao.SpecialtyCatalogDao;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.specialty.service.SpecialtyRelationalManager;
import net.locode.platform.specialty.service.SpecialtySearchManager;
import net.locode.platform.specialty.po.*;
import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import net.locode.platform.specialty.store.SpecialtyPrivateArchive;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.time.Instant;
import java.util.Date;
import java.util.HexFormat;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/** Confirms Git releases and records the exact result of each maintenance operation in the catalog. */
@Service("specialtyRelationalManager")
public class SpecialtyRelationalManagerImpl implements SpecialtyRelationalManager {
    private static final Set<String> RELEASES = Set.of("release_publish", SpecialtyBatchPublication.ACTION,
            "release_withdraw", SpecialtyManagerImpl.DELETE_ENTRY, "entry_metadata_publish","entry_source_region_publish");
    private final SpecialtyCatalogDao dao;
    private final SpecialtyCatalogGit git;
    private final SpecialtyPrivateArchive archive;
    private final SpecialtySearchManager search;
    private final SpecialtyWorkbenchQueries queries;

    public SpecialtyRelationalManagerImpl(SpecialtyCatalogDao dao, SpecialtyCatalogGit git, SpecialtyPrivateArchive archive,
                                     SpecialtySearchManager search) {
        this.dao = dao;
        this.git = git;
        this.archive = archive;
        this.search = search;
        this.queries = new SpecialtyWorkbenchQueries(dao,archive);
    }

    @Override
    public JSONObject execute(String action, JSONObject input, SpecialtyActor actor) {
        return switch (action) {
            case "search" -> search.search(input);
            case "facets" -> search.facets();
            case "read" -> detail(input);
            case "candidate_list" -> queries.list(input,actor);
            case "candidate_read","operation_read","merge_preview" -> dao.transaction(() -> {
                JSONObject control = dao.control("catalog",false);
                archive.verify(control.getString("archiveId"));
                if ("operation_read".equals(action)) {
                    String id = SpecialtyContent.token(input.get("operationId"),"operationId");
                    return replay(id,queries.operation(id),actor);
                }
                String id = SpecialtyContent.token(input.get("candidateId"), "candidateId");
                JSONObject item = SpecialtyManagerImpl.requireVisible(queries.candidate(id), actor);
                if ("candidate_read".equals(action)) {
                    JSONObject entry = item.getJSONObject("entry");
                    if ("published".equals(item.getString("status"))) {
                        item.put("isCurrent", item.getString("contentHash").equals(dao.publicHeadHash(entry.getString("entryId"))));
                    } else if ("withdrawn".equals(item.getString("status"))) {
                        item.put("isWithdrawnHead", item.getString("contentHash").equals(
                                dao.withdrawnHeadHash(entry.getString("entryId"), entry.getString("version"))));
                    }
                    return item;
                }
                String baseRef = item.getString("baseRef");
                String entryId = item.getJSONObject("entry").getString("entryId");
                String version = dao.headVersion(entryId);
                if (!"draft".equals(item.getString("status")) ||
                        !Objects.equals(baseRef, version == null ? null : entryId + "@" + version)) {
                    throw SpecialtyManagerImpl.conflict("base_changed");
                }
                String commit = dao.commit(control.getLongValue("confirmedSeq"));
                try {
                    JSONObject base = baseRef == null ? null : git.maintenanceRecord(commit, baseRef);
                    return SpecialtyManagerImpl.preview(item, base);
                } catch (IOException invalid) {
                    throw SpecialtyCatalogDao.inconsistent();
                }
            });
            default -> SpecialtyContent.copy(write(action, input, actor));
        };
    }

    private JSONObject detail(JSONObject input) {
        SpecialtyContent.fields(input, "entryId", "");
        String id = SpecialtyContent.entryId(input.get("entryId"));
        for (int attempt = 0; attempt < 2; attempt++) {
            SpecialtyCatalogDao.PublicHead head = dao.publicHead(id);
            if (head == null) throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "entry_missing");
            try {
                JSONObject detail = git.read(head.commit(), id);
                if (!head.contentHash().equals(detail.getString("contentHash"))) throw SpecialtyCatalogDao.inconsistent();
                if (dao.control("catalog",false).getLongValue("semanticSeq") <= head.confirmedSeq()) return detail;
            } catch (IOException invalid) { throw SpecialtyCatalogDao.inconsistent(); }
        }
        throw SpecialtyManagerImpl.conflict("storage.generation");
    }

    private JSONObject working(String action, JSONObject input, String parent, SpecialtyActor actor) {
        try {
            return new SpecialtyWorkingSet(dao,queries,archive,git,parent).prepare(action,input,actor);
        } catch (IOException invalid) { throw SpecialtyCatalogDao.inconsistent(); }
    }

    private JSONObject replay(String id, JSONObject receipt, SpecialtyActor actor) {
        if (receipt != null && actor.id().equals(receipt.get("actor"))
                && SpecialtyManagerImpl.allowed(actor).contains(receipt.getString("action"))
                && (!SpecialtyBatchPublication.ACTION.equals(receipt.getString("action")) || actor.channel().equals(receipt.get("channel")))) {
            JSONObject result = receipt.getJSONObject("result");
            if (result != null && (!actor.external() || externalResultAllowed(receipt.getString("action"), result))) {
                return JSONObject.of("operationId", id, "action", receipt.get("action"), "result", result);
            }
            if ("pending".equals(receipt.get("status")) && actor.channel().equals(receipt.get("channel"))) {
                return JSONObject.of("operationId", id, "action", receipt.get("action"), "status", "pending");
            }
        }
        throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "operation_missing");
    }

    private boolean externalResultAllowed(String action, JSONObject result) {
        if (SpecialtyBatchPublication.ACTION.equals(action)) return dao.batchReceiptAllowed(batchCandidateIds(result));
        if (Boolean.FALSE.equals(result.get("allowExternalAgent"))) return false;
        JSONObject evidence = result.getJSONObject("evidence");
        if (evidence != null && !Boolean.TRUE.equals(evidence.get("allowExternalAgent"))) return false;
        String candidateId = result.getString("candidateId");
        JSONObject current = candidateId == null ? null : queries.candidate(candidateId);
        return current == null || Boolean.TRUE.equals(current.getJSONObject("evidence").get("allowExternalAgent"));
    }

    private static List<String> batchCandidateIds(JSONObject result) {
        return result.getJSONArray("items").toList(JSONObject.class).stream().map(item -> item.getString("candidateId")).toList();
    }

    private record Reservation(JSONObject result, String release, long epoch) {}

    /** Called under the submission-row transaction. Candidates and the frozen release become visible together. */
    String reserveSubmissionBatch(List<JSONObject> snapshots, SpecialtyActor actor) {
        JSONObject control = dao.control("catalog", true);
        archive.verify(control.getString("archiveId"));
        if (control.get("activeReleaseId") != null) throw SpecialtyManagerImpl.conflict("pending");
        String parent = dao.commit(control.getLongValue("confirmedSeq"));
        JSONArray members = new JSONArray();
        Date now = new Date(dao.databaseTime());
        for (int i = 0; i < snapshots.size(); i++) {
            JSONObject input = snapshots.get(i);
            try {
                JSONObject state = working("candidate_create", input, parent, actor);
                String entryId = input.getJSONObject("entry").getString("entryId");
                if (!Objects.equals(input.getString("baseHash"), dao.publicHeadHash(entryId))) {
                    throw SpecialtyManagerImpl.conflict("base_changed");
                }
                JSONObject candidate = SpecialtyManagerImpl.edit(state, "candidate_create", input, actor);
                archive.putEvidence(candidate.getJSONObject("evidence"));
                saveCandidates(JSONArray.of(archive.store("candidate", candidate)), now);
                members.add(JSONObject.of("candidateId",candidate.getString("candidateId"),"expectedRevision",1,
                        "contentHash",candidate.getString("contentHash")));
            } catch (ObjectException problem) {
                throw SpecialtyBatchPublication.itemError(i, null, problem);
            }
        }
        String id = UUID.randomUUID().toString();
        JSONObject request = JSONObject.of("operationId",id,"items",members);
        reserve(SpecialtyBatchPublication.ACTION, request, actor, id, operationKey(SpecialtyBatchPublication.ACTION, request, actor));
        return id;
    }

    /** Resume with the exact identity and inputs already accepted by the catalog, after reauthorizing the caller. */
    void finishSubmissionBatch(String operationId) {
        Recovery batch = dao.transaction(() -> {
            JSONObject control = dao.control("catalog", true);
            SpecialtyOperation operation = dao.operation(operationId);
            if (operation == null || !SpecialtyBatchPublication.ACTION.equals(operation.getActionCode())
                    || !"web".equals(operation.getChannelCode())) throw SpecialtyCatalogDao.inconsistent();
            if ("succeeded".equals(operation.getStateCode())) return null;
            String release = operation.getReleaseId();
            if (!Objects.equals(release, control.get("activeReleaseId"))) throw SpecialtyCatalogDao.inconsistent();
            SpecialtyActor original = new SpecialtyActor(operation.getActorCode(), List.of("editor", "publisher"), "web");
            return new Recovery(new Reservation(null, release, control.getLongValue("workerEpoch")), operationId, original);
        });
        if (batch != null) completeRelease(batch.decision(), operationId, batch.actor());
    }

    private static String operationKey(String action, JSONObject input, SpecialtyActor actor) {
        return SpecialtyContent.hash(JSONObject.of("action",action,"input",input,"actor",actor.id(),"channel",actor.channel()));
    }

    private JSONObject write(String action, JSONObject input, SpecialtyActor actor) {
        String id = SpecialtyContent.token(input.get("operationId"),"operationId");
        String key = operationKey(action,input,actor);
        Reservation decision = dao.transaction(() -> reserve(action,input,actor,id,key));
        if (decision.result() != null) return decision.result();
        return completeRelease(decision, id, actor);
    }

    private JSONObject completeRelease(Reservation decision, String id, SpecialtyActor actor) {
        String release = decision.release();
        SpecialtyCatalogDao.FrozenRelease batch = dao.frozenRelease(release);
        JSONObject frozen = archive.load(batch.inputRef(), "batch");
        if (SpecialtyBatchPublication.ACTION.equals(frozen.get("action"))) {
            JSONArray changes = new JSONArray();
            for (JSONObject pointer : frozen.getJSONArray("candidates").toList(JSONObject.class)) {
                changes.add(SpecialtyManagerImpl.publicRecord(archive.load(pointer, "candidate")));
            }
            frozen.put("publicChanges", changes);
        }
        String oid;
        String manifestHash;
        String parent = frozen.getString("parent");
        try {
            oid = git.prepare(parent, release, frozen.getJSONArray("publicChanges"), batch.createdAtMillis());
            manifestHash = git.manifestHash(oid, SpecialtyCatalogGit.MANIFEST_PATH);
        } catch (IOException invalid) {
            throw SpecialtyCatalogDao.inconsistent();
        }
        dao.pinPreparedCommit(release, oid);
        try {
            git.publish(parent, oid);
        } catch (ObjectException expected) {
            throw expected;
        } catch (Exception failure) {
            throw SpecialtyContent.error(ResponseData.ERROR_INTERNAL_SERVER_ERROR, "storage.remote");
        }
        return dao.transaction(() -> confirm(release, decision.epoch(), id, actor, oid, manifestHash, frozen));
    }

    private long renewLease(JSONObject control, long clock) {
        long epoch = Math.addExact(control.getLongValue("workerEpoch"), 1);
        control.put("workerEpoch", epoch);
        control.put("leaseUntil", Instant.ofEpochMilli(clock + 120_000).toString());
        control.put("updatedAt", Instant.ofEpochMilli(clock).toString());
        dao.saveControl("catalog", control);
        return epoch;
    }

    private record Recovery(Reservation decision, String operation, SpecialtyActor actor) {}

    /** Resume only a previously authorized, exact frozen operation. No request or public action accepts a recovery identity. */
    @Override
    public void recoverPending() {
        Recovery recovery = dao.transaction(() -> {
            JSONObject control = dao.control("catalog", true);
            String release = control.getString("activeReleaseId");
            if (release == null) return null;
            archive.verify(control.getString("archiveId"));
            long now = dao.databaseTime();
            if (control.get("leaseUntil") != null && Instant.parse(control.getString("leaseUntil")).toEpochMilli() > now) return null;
            String id = dao.pendingOperation(release);
            if (id == null) throw SpecialtyCatalogDao.inconsistent();
            JSONObject op = queries.operation(id);
            JSONObject input = archive.load(dao.pendingRequest(id), "request");
            if (!id.equals(input.getString("operationId")) || !RELEASES.contains(op.getString("action"))
                    || !op.getString("key").equals(SpecialtyContent.hash(JSONObject.of("action", op.get("action"),
                    "input", input, "actor", op.get("actor"), "channel", op.get("channel"))))) throw SpecialtyCatalogDao.inconsistent();
            SpecialtyActor original = new SpecialtyActor(op.getString("actor"), List.of("editor", "publisher"), op.getString("channel"));
            return new Recovery(new Reservation(null, release, renewLease(control, now)), id, original);
        });
        if (recovery != null) completeRelease(recovery.decision(), recovery.operation(), recovery.actor());
    }

    private Reservation reserve(String action, JSONObject input, SpecialtyActor actor, String id, String key) {
        JSONObject control = dao.control("catalog",true);
        archive.verify(control.getString("archiveId"));
        JSONObject receipt = queries.operation(id);
        if (receipt != null) {
            if (!key.equals(receipt.get("key"))) throw SpecialtyManagerImpl.conflict("operation_reused");
            if (receipt.get("result") != null) return new Reservation(replay(id,receipt,actor).getJSONObject("result"),null,0);
            String release = receipt.getString("releaseId");
            if (release == null || !release.equals(control.get("activeReleaseId"))) throw SpecialtyCatalogDao.inconsistent();
            return new Reservation(null,release,control.getLongValue("workerEpoch"));
        }
        if (control.get("activeReleaseId") != null) throw SpecialtyManagerImpl.conflict("pending");
        String parent = dao.commit(control.getLongValue("confirmedSeq"));
        JSONObject state = working(action,input,parent,actor);
        boolean batchPublication = SpecialtyBatchPublication.ACTION.equals(action);
        JSONObject oldCandidates = batchPublication ? null : SpecialtyContent.copy(state.getJSONObject("candidates"));
        JSONObject result;
        JSONArray publicChanges = new JSONArray();
        switch (action) {
            case "source_register" -> result = SpecialtyManagerImpl.evidence(input,state,actor);
            case "candidate_create","candidate_update" -> result = SpecialtyManagerImpl.edit(state,action,input,actor);
            case "candidate_delete" -> result = SpecialtyManagerImpl.deleteCandidate(state,input,actor);
            case SpecialtyManagerImpl.DELETE_ENTRY -> result = prepareDeletion(state, input, publicChanges);
            case "release_publish","entry_metadata_publish","release_withdraw" -> {
                JSONObject record = SpecialtyManagerImpl.prepareRelease(state,action,input,actor);
                result = JSONObject.of("ref",record.get("ref"),"contentHash",record.get("contentHash"));
                publicChanges.add("release_withdraw".equals(action) ?
                        JSONObject.of("ref",record.get("ref"),"contentHash",record.get("contentHash"),"withdrawn",true) : record);
            }
            case "entry_source_region_publish" -> result = SpecialtyManagerImpl.prepareSourceRegionRelease(state,input,actor,publicChanges);
            case SpecialtyBatchPublication.ACTION -> result = SpecialtyBatchPublication.prepare(state, input.getJSONArray("items"), actor, publicChanges);
            default -> throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND,"unknown");
        }
        JSONArray candidates = new JSONArray();
        JSONObject changed = state.getJSONObject("candidates");
        List<String> candidateIds = batchPublication ? batchCandidateIds(result) : changed.keySet().stream()
                .filter(keyId -> !changed.get(keyId).equals(oldCandidates.get(keyId))).toList();
        Map<String,String> sourceHashes = new HashMap<>();
        for (int i = 0; i < candidateIds.size(); i++) {
            String candidateId = candidateIds.get(i);
            try {
                verifySourceVersions(parent, changed.getJSONObject(candidateId), sourceHashes);
            } catch (ObjectException problem) {
                if (batchPublication) throw SpecialtyBatchPublication.itemError(i, candidateId, problem);
                throw problem;
            }
        }
        for (String candidateId : candidateIds) candidates.add(archive.store("candidate", changed.getJSONObject(candidateId)));
        for (Object source : state.getJSONObject("sources").values()) archive.putEvidence((JSONObject) source);
        String release = publicChanges.isEmpty() ? null : "r-" + UUID.randomUUID();
        SpecialtyOperation operation = new SpecialtyOperation();
        operation.setOperationId(id);
        operation.setActionCode(action);
        operation.setActorCode(actor.id());
        operation.setChannelCode(actor.channel());
        operation.setRequestHash(HexFormat.of().parseHex(key));
        operation.setReleaseId(release);
        if (release != null) operation.setInputRef(archive.store("request", input));
        dao.insertOperation(operation);
        if (release == null) {
            Date finishedAt = new Date(dao.databaseTime());
            saveCandidates(candidates, finishedAt);
            if ("candidate_delete".equals(action)) dao.deleteCandidate(result.getString("candidateId"));
            if (SpecialtyManagerImpl.DELETE_ENTRY.equals(action)) deleteEntry(result);
            finish(id, result, input.getString("candidateId"), finishedAt);
            return new Reservation(result,null,0);
        }
        JSONArray batch = new JSONArray();
        boolean semantic = false;
        JSONObject headVersions = state.getJSONObject("headVersions");
        Map<String,JSONObject> vocabulary = SpecialtyCatalog.vocabulary(state);
        for (int n = 0; n < publicChanges.size(); n++) {
            JSONObject record = publicChanges.getJSONObject(n);
            boolean withdrawn = record.getBooleanValue("withdrawn");
            String ref = record.getString("ref");
            JSONObject item = JSONObject.of("itemNo",n+1,"operationId",id,
                    "ref",ref,"action",withdrawn ? "withdraw" : "publish","contentHash",record.get("contentHash"));
            if ("release_withdraw".equals(action)) item.put("withdrawalRef",archive.store("withdrawal",JSONObject.of("reason",input.get("reason"),"actor",actor.id())));
            batch.add(item);
            semantic = semantic || withdrawn || changesExistingMeaning(headVersions, vocabulary, record);
        }
        JSONObject payload = JSONObject.of("parent",parent,"action",action,"candidates",candidates,
                "result",result,"semantic",semantic,"candidateId",input.get("candidateId"));
        if (!batchPublication) payload.put("publicChanges", publicChanges);
        JSONObject frozen = archive.store("batch",payload);
        SpecialtyRelease prepared = new SpecialtyRelease();
        prepared.setReleaseId(release);
        prepared.setParentOid(parent);
        prepared.setManifestPath(SpecialtyCatalogGit.MANIFEST_PATH);
        prepared.setItemCount(batch.size());
        prepared.setChangesetJson(batch);
        prepared.setChangesetHash(HexFormat.of().parseHex(SpecialtyContent.hash(batch)));
        prepared.setFrozenInputRef(frozen);
        dao.insertRelease(prepared);
        control.put("activeReleaseId",release);
        return new Reservation(null, release, renewLease(control, dao.databaseTime()));
    }

    private static boolean changesExistingMeaning(JSONObject heads, Map<String,JSONObject> vocabulary, JSONObject record) {
        if (heads.containsKey(record.getJSONObject("entry").getString("entryId"))) return true;
        for (JSONObject tag : record.getJSONArray("tagDefinitions").toList(JSONObject.class)) {
            JSONObject old = vocabulary.get(SpecialtyCatalog.tagKey(tag));
            if (old != null && !old.equals(tag)) return true;
        }
        return false;
    }

    private void verifySourceVersions(String commit, JSONObject candidate, Map<String,String> checked) {
        try {
            for (JSONObject card : candidate.getJSONArray("sources").toList(JSONObject.class)) {
                String ref = SpecialtyContent.ref(card);
                String hash = SpecialtyContent.hash(card);
                String previous = checked.putIfAbsent(ref, hash);
                if (previous != null) {
                    if (!previous.equals(hash)) throw SpecialtyManagerImpl.conflict("source_version");
                } else if (commit != null) {
                    JSONObject existing = git.source(commit,ref);
                    if (existing != null && !hash.equals(SpecialtyContent.hash(existing))) throw SpecialtyManagerImpl.conflict("source_version");
                }
            }
        } catch (IOException invalid) { throw SpecialtyCatalogDao.inconsistent(); }
    }

    private JSONObject confirm(String release, long epoch, String id, SpecialtyActor actor, String oid, String manifest, JSONObject frozen) {
        JSONObject control = dao.control("catalog",true);
        archive.verify(control.getString("archiveId"));
        JSONObject op = queries.operation(id);
        if (op == null) throw SpecialtyCatalogDao.inconsistent();
        if (op.get("result") != null) return replay(id,op,actor).getJSONObject("result");
        if (!release.equals(control.get("activeReleaseId")) || control.getLongValue("workerEpoch") != epoch)
            throw SpecialtyManagerImpl.conflict("pending");
        long seq = Math.addExact(control.getLongValue("confirmedSeq"),1);
        if (!Objects.equals(frozen.getString("parent"),dao.commit(seq-1))) throw SpecialtyCatalogDao.inconsistent();
        JSONArray changes = frozen.getJSONArray("publicChanges");
        for (int i = 0; i < changes.size(); i++) {
            JSONObject record = changes.getJSONObject(i);
            String ref = record.getString("ref");
            String[] parts = ref.split("@",2);
            if (SpecialtyManagerImpl.DELETE_ENTRY.equals(frozen.get("action"))) {
                deleteEntry(record);
            } else if (record.getBooleanValue("withdrawn")) {
                dao.withdrawHead(parts[0], parts[1], seq);
            } else {
                JSONObject loc;
                try { loc = git.currentRecord(oid,parts[0]); }
                catch (IOException invalid) { throw SpecialtyCatalogDao.inconsistent(); }
                if (loc == null || !ref.equals(loc.getString("ref")) || !release.equals(loc.getString("releaseId")) || loc.getIntValue("itemNo")!=i+1 ||
                        !record.get("contentHash").equals(loc.get("contentHash"))) throw SpecialtyCatalogDao.inconsistent();
                SpecialtyEntry head = new SpecialtyEntry();
                head.setEntryId(parts[0]);
                head.setHeadVersion(parts[1]);
                head.setPublishSeq(seq);
                head.setPublishItemNo(i + 1);
                head.setContentHash(HexFormat.of().parseHex(loc.getString("contentHash")));
                dao.saveHead(head);
            }
        }
        Date finishedAt = new Date(dao.databaseTime());
        saveCandidates(frozen.getJSONArray("candidates"), finishedAt);
        JSONObject result = frozen.getJSONObject("result");
        result.put("releaseId",release);
        result.put("commit",oid);
        finish(id, result, frozen.getString("candidateId"), finishedAt);
        dao.confirmRelease(release, seq, oid, manifest);
        control.put("confirmedSeq",seq);
        control.put("confirmedReleaseId",release);
        if (frozen.getBooleanValue("semantic")) control.put("semanticSeq",seq);
        control.put("activeReleaseId",null);
        control.put("leaseUntil",null);
        control.put("updatedAt",java.time.Instant.now().toString());
        dao.saveControl("catalog",control);
        return result;
    }

    private JSONObject prepareDeletion(JSONObject state, JSONObject input, JSONArray changes) {
        SpecialtyContent.fields(input, "operationId ref expectedHash", "");
        String ref = SpecialtyContent.text(input.get("ref"), "ref");
        String[] parts = ref.split("@", 2);
        SpecialtyContent.check(parts.length == 2, "ref");
        String entryId = SpecialtyContent.entryId(parts[0]);
        JSONObject record = state.getJSONObject("records").getJSONObject(entryId);
        String hash = record == null ? dao.withdrawnHeadHash(entryId, parts[1]) : record.getString("contentHash");
        if (hash == null || (record != null && !ref.equals(record.getString("ref"))))
            throw SpecialtyContent.error(ResponseData.ERROR_NOT_FOUND, "entry_missing");
        if (!hash.equals(input.get("expectedHash"))) throw SpecialtyManagerImpl.conflict("hash_changed");
        if (record != null) changes.add(JSONObject.of("ref", ref, "contentHash", hash, "withdrawn", true));
        return JSONObject.of("ref", ref, "contentHash", hash, "deleted", true);
    }

    private void deleteEntry(JSONObject record) {
        String[] parts = record.getString("ref").split("@", 2);
        dao.deleteEntry(parts[0], parts[1], record.getString("contentHash"));
    }

    private void saveCandidates(JSONArray refs, Date finishedAt) {
        for (JSONObject pointer : refs.toList(JSONObject.class)) {
            JSONObject c = archive.load(pointer,"candidate");
            JSONObject e = c.getJSONObject("entry");
            JSONObject proof = c.getJSONObject("evidence");
            SpecialtyCandidate candidate = new SpecialtyCandidate();
            candidate.setCandidateId(c.getString("candidateId"));
            candidate.setRevisionNo(c.getLong("revision"));
            candidate.setStatusCode(c.getString("status"));
            candidate.setEntryId(e.getString("entryId"));
            candidate.setVersionCode(e.getString("version"));
            candidate.setBaseRef(c.getString("baseRef"));
            candidate.setTitleText(e.getString("title"));
            candidate.setContentHash(HexFormat.of().parseHex(c.getString("contentHash")));
            candidate.setEvidenceId(proof.getString("sourceId"));
            candidate.setAllowExternalAgent(proof.getBooleanValue("allowExternalAgent") ? 1 : 0);
            candidate.setSnapshotRef(pointer);
            candidate.setUpdatedAt(finishedAt);
            dao.saveCandidate(candidate);
        }
    }

    private void finish(String id, JSONObject result, String candidateId, Date finishedAt) {
        JSONObject pointer = JSONObject.of("kind","operationResult","object",archive.store("result",result));
        JSONObject evidence = result.getJSONObject("evidence");
        Boolean permit = evidence == null ? result.getBoolean("allowExternalAgent") : evidence.getBoolean("allowExternalAgent");
        SpecialtyOperation operation = new SpecialtyOperation();
        operation.setOperationId(id);
        operation.setCandidateId(result.getString("candidateId") == null ? candidateId : result.getString("candidateId"));
        operation.setResultRevision(result.getLong("revision"));
        operation.setSnapshotExternalOk(permit == null ? null : (permit ? 1 : 0));
        operation.setResultJson(pointer);
        operation.setFinishedAt(finishedAt);
        dao.completeOperation(operation);
    }
}
