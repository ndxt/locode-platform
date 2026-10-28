package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationImportMappingDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportMappingManager;
import net.locode.platform.application.service.ProjectImportMappingTargetLoader;
import net.locode.platform.application.service.ProjectImportMappingTargetLoader.TargetProof;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;

@Service("projectImportMappingManager")
@Transactional(readOnly = true)
public class ProjectImportMappingManagerImpl implements ProjectImportMappingManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private ApplicationImportMappingDao mappingDao;

    @Override
    public List<ResolvedMapping> resolveMappings(String applicationId, String expectedProjectIdentity, String sourceProjectIdentity,
                                                 List<ImportMappingObjectKey> sourceKeys, ProjectImportMappingTargetLoader targetLoader) {
        boolean currentRead = TransactionSynchronizationManager.isActualTransactionActive()
                && !TransactionSynchronizationManager.isCurrentTransactionReadOnly();
        ApplicationInfo application = application(currentRead ? applicationInfoDao.getApplicationForUpdate(applicationId)
                : applicationInfoDao.getObjectById(applicationId), expectedProjectIdentity);
        identity(sourceProjectIdentity);
        List<ImportMappingObjectKey> keys = checkedKeys(sourceKeys);
        Map<ImportMappingObjectKey, ApplicationImportMapping> existing = sources(application, sourceProjectIdentity, keys);
        List<ImportMappingObjectKey> targets = existing.values().stream().map(this::targetKey).distinct().toList();
        Map<ImportMappingObjectKey, TargetProof> proofs = proofs(application, targets, targetLoader, currentRead);
        reverse(application, targets, proofs);
        List<ResolvedMapping> result = new ArrayList<>();
        for (ImportMappingObjectKey key : keys) {
            ApplicationImportMapping mapping = existing.get(key);
            if (mapping != null) {
                String digest = proofs.get(targetKey(mapping)).contentDigest();
                TargetState state = state(proofs.get(targetKey(mapping)));
                result.add(new ResolvedMapping(key, mapping, digest,
                        state != TargetState.AVAILABLE || !Objects.equals(digest, mapping.getLastImportedTargetDigest()), state));
            }
        }
        return List.copyOf(result);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void recordMappings(String applicationId, String expectedProjectIdentity, String sourceProjectIdentity,
                               String operationId, List<MappingWrite> writes, ProjectImportMappingTargetLoader targetLoader) {
        // Also protects callers constructing the implementation directly, without a Spring transaction proxy.
        if (!TransactionSynchronizationManager.isActualTransactionActive()
                || TransactionSynchronizationManager.isCurrentTransactionReadOnly()
                || mappingDao.getDataSource() != applicationInfoDao.getDataSource()
                || !TransactionSynchronizationManager.hasResource(mappingDao.getDataSource())) throw invalid("transaction_required");
        ApplicationInfo application = application(applicationInfoDao.getApplicationForUpdate(applicationId), expectedProjectIdentity);
        identity(sourceProjectIdentity); identity(operationId);
        if (writes == null || writes.size() > 10000) throw invalid("key_invalid");
        List<ImportMappingObjectKey> sourceKeys = checkedKeys(writes.stream().map(write -> {
            if (write == null || write.sourceKey() == null || write.targetKey() == null
                    || !write.sourceKey().kind().equals(write.targetKey().kind())) throw invalid("key_invalid");
            digest(write.sourceDigest()); digest(write.targetDigest()); mode(write.mappingMode());
            if (write.sourceId() != null && write.sourceId().isBlank()) throw invalid("key_invalid");
            return write.sourceKey();
        }).toList());
        List<ImportMappingObjectKey> targetKeys = writes.stream().map(MappingWrite::targetKey).distinct().toList();
        Map<ImportMappingObjectKey, ApplicationImportMapping> existing = sources(application, sourceProjectIdentity, sourceKeys);
        Set<ImportMappingObjectKey> proofKeys = new LinkedHashSet<>(targetKeys);
        existing.values().forEach(value -> proofKeys.add(targetKey(value)));
        Map<ImportMappingObjectKey, TargetProof> proofs = proofs(application, List.copyOf(proofKeys), targetLoader, true);
        if (targetKeys.stream().anyMatch(key -> state(proofs.get(key)) != TargetState.AVAILABLE)) throw invalid("target_unavailable");
        Map<ImportMappingObjectKey, List<ApplicationImportMapping>> reverse = reverse(application, targetKeys, proofs);
        Map<ImportMappingObjectKey, List<MappingWrite>> targetWrites = new HashMap<>();
        for (MappingWrite write : writes) targetWrites.computeIfAbsent(write.targetKey(), ignored -> new ArrayList<>()).add(write);
        for (Map.Entry<ImportMappingObjectKey, List<MappingWrite>> entry : targetWrites.entrySet()) {
            List<ApplicationImportMapping> known = reverse.getOrDefault(entry.getKey(), List.of());
            boolean addsAnotherSource = entry.getValue().stream().anyMatch(write -> !existing.containsKey(write.sourceKey())
                    || !targetKey(existing.get(write.sourceKey())).equals(write.targetKey()));
            if (entry.getValue().size() > 1 || (addsAnotherSource && !known.isEmpty())) {
                boolean lineageAlias = entry.getValue().size() == 1 && ApplicationImportMapping.MODE_BOUND.equals(entry.getValue().get(0).mappingMode())
                        && lineageProof(entry.getKey(), proofs.get(entry.getKey()))
                        && entry.getValue().get(0).sourceId() != null
                        && entry.getValue().get(0).sourceId().equals(proofs.get(entry.getKey()).actualSourceId());
                if (!lineageAlias && (!proofs.get(entry.getKey()).multipleSourceBindingsAllowed()
                        || entry.getValue().stream().anyMatch(write -> !ApplicationImportMapping.MODE_BOUND.equals(write.mappingMode()))
                        || known.stream().anyMatch(row -> !ApplicationImportMapping.MODE_BOUND.equals(row.getMappingMode()))))
                    throw invalid("target_collision");
            }
        }
        Date now = new Date();
        List<ApplicationImportMapping> inserts = new ArrayList<>();
        List<ApplicationImportMappingDao.MappingUpdate> updates = new ArrayList<>();
        for (MappingWrite write : writes) {
            ApplicationImportMapping prior = existing.get(write.sourceKey());
            if (!write.targetDigest().equals(proofs.get(write.targetKey()).contentDigest())) throw invalid("target_changed");
            if (write.sourceId() != null && !"table".equals(write.sourceKey().kind())
                    && !write.sourceId().equals(proofs.get(write.targetKey()).actualSourceId())) throw invalid("target_changed");
            if (prior == null) {
                if (write.expectedMapping() != null) throw invalid("changed");
                inserts.add(newMapping(application, sourceProjectIdentity, operationId, write, now));
            } else {
                if (!ExpectedMapping.of(prior).equals(write.expectedMapping())) throw invalid("changed");
                boolean retarget = !targetKey(prior).equals(write.targetKey());
                if (retarget) {
                    if (ProjectImportIdentityResolver.ordinaryFile(write.sourceKey().kind()) || !write.confirmedUpdate() || !ApplicationImportMapping.MODE_BOUND.equals(write.mappingMode())
                            || state(proofs.get(targetKey(prior))) == TargetState.AVAILABLE) throw invalid("changed");
                } else if (!prior.getMappingMode().equals(write.mappingMode())) throw invalid("changed");
                // Equal transformed content may be reused. Changed content only follows explicit selected-object confirmation.
                if (!write.targetDigest().equals(prior.getLastImportedTargetDigest()) && !write.confirmedUpdate())
                    throw invalid("update_confirmation_required");
                ApplicationImportMapping next = newMapping(application, sourceProjectIdentity, operationId, write, now);
                next.setMappingId(prior.getMappingId()); next.setCreateTime(prior.getCreateTime());
                updates.add(new ApplicationImportMappingDao.MappingUpdate(next, prior));
            }
        }
        // No writes happen before the entire batch, ownership proofs and original mapping CAS have passed.
        mappingDao.insertMappings(inserts);
        mappingDao.updateMappings(updates);
    }

    private Map<ImportMappingObjectKey, ApplicationImportMapping> sources(ApplicationInfo application, String sourceIdentity,
                                                                         List<ImportMappingObjectKey> requested) {
        Map<IndexKey, ImportMappingObjectKey> keys = indexes(requested);
        Map<ImportMappingObjectKey, ApplicationImportMapping> result = new LinkedHashMap<>();
        for (ApplicationImportMapping row : mappingDao.listMappingsBySource(application, sourceIdentity, requested)) {
            validateRow(application, row);
            ImportMappingObjectKey stored = new ImportMappingObjectKey(row.getObjectKind(), row.getSourceKeyJson());
            ImportMappingObjectKey wanted = keys.get(new IndexKey(row.getObjectKind(), row.getPortableKey()));
            if (!sourceIdentity.equals(row.getSourceProjectIdentity()) || !stored.indexKey().equals(row.getPortableKey())
                    || !stored.equals(wanted)) throw invalid("source_collision");
            if (result.put(stored, row) != null) throw invalid("source_collision");
        }
        return result;
    }

    private Map<ImportMappingObjectKey, List<ApplicationImportMapping>> reverse(ApplicationInfo application,
            List<ImportMappingObjectKey> targets, Map<ImportMappingObjectKey, TargetProof> proofs) {
        Map<IndexKey, ImportMappingObjectKey> requested = indexes(targets);
        Map<ImportMappingObjectKey, List<ApplicationImportMapping>> result = new HashMap<>();
        for (ApplicationImportMapping row : mappingDao.listMappingsByTarget(application, targets)) {
            validateRow(application, row);
            ImportMappingObjectKey target = targetKey(row);
            if (!target.equals(requested.get(new IndexKey(row.getObjectKind(), row.getTargetId())))) throw invalid("target_collision");
            result.computeIfAbsent(target, ignored -> new ArrayList<>()).add(row);
        }
        for (Map.Entry<ImportMappingObjectKey, List<ApplicationImportMapping>> entry : result.entrySet()) {
            if (state(proofs.get(entry.getKey())) != TargetState.AVAILABLE) continue;
            if (entry.getValue().size() > 1 && !lineageProof(entry.getKey(), proofs.get(entry.getKey())) && (!proofs.get(entry.getKey()).multipleSourceBindingsAllowed()
                    || entry.getValue().stream().anyMatch(row -> !ApplicationImportMapping.MODE_BOUND.equals(row.getMappingMode()))))
                throw invalid("target_collision");
        }
        return result;
    }

    /** One proven native lineage may have exact aliases in different source-project namespaces. */
    private static boolean lineageProof(ImportMappingObjectKey key, TargetProof proof) {
        return Set.of("module", "page", "api", "flow").contains(key.kind())
                && proof.actualSourceId() != null && !proof.actualSourceId().isBlank();
    }

    private Map<ImportMappingObjectKey, TargetProof> proofs(ApplicationInfo application, List<ImportMappingObjectKey> targets,
                                                           ProjectImportMappingTargetLoader loader, boolean currentRead) {
        if (targets.isEmpty()) return Map.of();
        if (loader == null) throw invalid("target_unavailable");
        Map<ImportMappingObjectKey, TargetProof> result = loader.loadTargets(application, List.copyOf(targets), currentRead);
        if (result == null || !result.keySet().equals(new HashSet<>(targets))) throw invalid("target_unavailable");
        for (ImportMappingObjectKey key : targets) {
            TargetProof proof = result.get(key);
            if (proof == null || !proof.authorized() || !key.equals(proof.key())
                    || !application.getTopUnit().equals(proof.topUnit()) || !application.getApplicationId().equals(proof.applicationId())
                    || !application.getProjectIdentity().equals(proof.projectIdentity())) throw invalid("target_unavailable");
            if (proof.existing()) digest(proof.contentDigest());
            else if (proof.contentDigest() != null) throw invalid("target_unavailable");
            // Independent page/API identities can never be merged through a binding adapter flag.
            if (proof.multipleSourceBindingsAllowed() && Set.of("page", "api", "flow", "document", "directory", "file-node").contains(key.kind()))
                throw invalid("target_collision");
        }
        return result;
    }

    private static TargetState state(TargetProof proof) {
        return proof.deleted() ? TargetState.RECYCLED : !proof.existing() ? TargetState.MISSING : TargetState.AVAILABLE;
    }

    private ApplicationInfo application(ApplicationInfo application, String expectedIdentity) {
        identity(expectedIdentity);
        if (application == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus())
                || application.getTopUnit() == null || application.getApplicationId() == null) throw invalid("application_unavailable");
        if (!expectedIdentity.equals(application.getProjectIdentity())) throw invalid("project_identity_changed");
        return application;
    }

    private void validateRow(ApplicationInfo application, ApplicationImportMapping row) {
        if (!application.getTopUnit().equals(row.getTargetTopUnit()) || !application.getApplicationId().equals(row.getTargetApplicationId())
                || !application.getProjectIdentity().equals(row.getTargetProjectIdentity())) throw invalid("project_identity_changed");
        identity(row.getMappingId()); identity(row.getSourceProjectIdentity()); identity(row.getLastOperationId());
        digest(row.getLastSourceDigest()); digest(row.getLastImportedTargetDigest()); mode(row.getMappingMode());
        ImportMappingObjectKey source = new ImportMappingObjectKey(row.getObjectKind(), row.getSourceKeyJson());
        if (!source.keyJson().equals(row.getSourceKeyJson()) || !source.indexKey().equals(row.getPortableKey())) throw invalid("source_collision");
        targetKey(row);
    }

    private ImportMappingObjectKey targetKey(ApplicationImportMapping row) {
        ImportMappingObjectKey key = new ImportMappingObjectKey(row.getObjectKind(), row.getTargetKeyJson());
        if (!key.keyJson().equals(row.getTargetKeyJson()) || !key.indexKey().equals(row.getTargetId())) throw invalid("target_collision");
        return key;
    }

    private List<ImportMappingObjectKey> checkedKeys(List<ImportMappingObjectKey> keys) {
        if (keys == null || keys.size() > 10000 || keys.stream().anyMatch(Objects::isNull)
                || new HashSet<>(keys).size() != keys.size()) throw invalid("key_invalid");
        indexes(keys);
        return List.copyOf(keys);
    }

    private Map<IndexKey, ImportMappingObjectKey> indexes(List<ImportMappingObjectKey> keys) {
        Map<IndexKey, ImportMappingObjectKey> result = new HashMap<>();
        for (ImportMappingObjectKey key : keys) {
            ImportMappingObjectKey previous = result.putIfAbsent(new IndexKey(key.kind(), key.indexKey()), key);
            if (previous != null && !previous.equals(key)) throw invalid("source_collision");
        }
        return result;
    }

    private ApplicationImportMapping newMapping(ApplicationInfo application, String sourceIdentity, String operationId,
                                                MappingWrite write, Date now) {
        ApplicationImportMapping row = new ApplicationImportMapping();
        row.setMappingId(UuidOpt.getUuidAsString22()); row.setTargetTopUnit(application.getTopUnit());
        row.setTargetApplicationId(application.getApplicationId()); row.setTargetProjectIdentity(application.getProjectIdentity());
        row.setSourceProjectIdentity(sourceIdentity); row.setObjectKind(write.sourceKey().kind());
        row.setPortableKey(write.sourceKey().indexKey()); row.setSourceKeyJson(write.sourceKey().keyJson());
        row.setTargetId(write.targetKey().indexKey()); row.setTargetKeyJson(write.targetKey().keyJson()); row.setMappingMode(write.mappingMode());
        row.setLastSourceDigest(write.sourceDigest()); row.setLastImportedTargetDigest(write.targetDigest());
        row.setLastOperationId(operationId); row.setCreateTime(now); row.setLastUpdateTime(now);
        return row;
    }

    private static void identity(String value) { if (value == null || !value.matches("[A-Za-z0-9_-]{22}")) throw invalid("identity_invalid"); }
    private static void digest(String value) { if (value == null || !value.matches("[0-9a-f]{64}")) throw invalid("digest_invalid"); }
    private static void mode(String value) {
        if (!ApplicationImportMapping.MODE_CREATED.equals(value) && !ApplicationImportMapping.MODE_BOUND.equals(value)) throw invalid("mode_invalid");
    }
    private static ObjectException invalid(String suffix) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.project_import_mapping." + suffix));
    }
    private record IndexKey(String kind, String indexKey) { }
}
