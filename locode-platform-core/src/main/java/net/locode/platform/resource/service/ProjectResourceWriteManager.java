package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.*;
import java.util.function.Supplier;

/** 共享表/元数据写入先锁实际关联项目，再锁服务；不把共享对象伪装为单项目。 */
@Service("projectResourceWriteManager")
public class ProjectResourceWriteManager {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private DataServiceDao services;
    @Autowired private ApplicationResourcesManager resourcePermissions;
    @Autowired private ProjectWriteGateManager gate;
    @Autowired private MetaDataCache cache;

    public record Targets(Set<String> serviceIds, Map<String, String> serviceTenants, Map<String, String> draftServices,
                          Map<String, String> metadataServices, Map<String, String> relationEndpoints) { }

    /** 完整正文不在 App 锁之前读取，也不在写事务中建立旧 read view。 */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Targets resolve(Collection<String> serviceIds, Collection<String> draftIds,
                           Collection<String> metadataIds, Collection<String> relationIds) {
        Map<String, String> drafts = owners("F_TABLE_STRUCT", draftIds, false);
        Map<String, String> metadata = owners("F_META_TABLE", metadataIds, false);
        Map<String, String> relations = relations(relationIds, false);
        for (String endpoints : relations.values()) {
            metadata.putAll(owners("F_META_TABLE", Arrays.asList(endpoints.split("\n", -1)), false));
        }
        Set<String> all = new TreeSet<>(serviceIds);
        all.addAll(drafts.values()); all.addAll(metadata.values());
        if (all.isEmpty() || all.stream().anyMatch(value -> value == null || value.isBlank())) throw invalid();
        Map<String, String> tenants = new TreeMap<>();
        for (String id : all) {
            JSONArray rows = query("select TOP_UNIT from F_DATA_SERVICE where SERVICE_ID=?", id);
            if (rows.size() != 1 || rows.getJSONObject(0).getString("topUnit") == null) throw invalid();
            tenants.put(id, rows.getJSONObject(0).getString("topUnit"));
        }
        return new Targets(Set.copyOf(all), Map.copyOf(tenants), Map.copyOf(drafts), Map.copyOf(metadata), Map.copyOf(relations));
    }

    @Transactional(readOnly = true)
    public JSONObject readState(String serviceId, UserInfo user) {
        resourcePermissions.assertDataServicePower(serviceId, user.getUserCode());
        JSONObject generations = new JSONObject();
        for (String applicationId : affected(Set.of(serviceId), false))
            generations.put(applicationId, gate.projectState(applicationId).getString("generation"));
        return JSONObject.of("serviceId", serviceId, "expectedGenerations", generations);
    }

    @Transactional
    public <T> T execute(Targets targets, Map<String, String> expectedGenerations, UserInfo user, Supplier<T> mutation) {
        if (targets == null || expectedGenerations == null || user == null || mutation == null) throw invalid();
        // supplied keys are locked before any platform resource/body reads. The current binding set is
        // checked under service locks, including newly attached/detached Apps since the editor read.
        Supplier<T> locked = () -> {
            for (String serviceId : new TreeSet<>(targets.serviceIds())) {
                var rows = services.listObjectsBySql("select * from F_DATA_SERVICE where SERVICE_ID=? for update", new Object[]{serviceId});
                if (rows.size() != 1) throw invalid();
                var service = rows.get(0);
                if (!Objects.equals(service.getTopUnit(), targets.serviceTenants().get(serviceId))) throw invalid();
                resourcePermissions.assertDataServicePower(serviceId, user.getUserCode());
                for (String applicationId : expectedGenerations.keySet()) {
                    var application = applications.getApplicationForUpdate(applicationId);
                    if (application == null || !Objects.equals(application.getTopUnit(), service.getTopUnit())) throw invalid();
                }
            }
            Set<String> affected = affected(targets.serviceIds(), true);
            if (!affected.equals(expectedGenerations.keySet())) throw invalid();
            assertTargets(targets);
            Map<String, String> before = fingerprints(targets.serviceIds());
            var evict = new java.util.concurrent.atomic.AtomicBoolean(true);
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCompletion(int status) {
                    // Existing metadata managers may populate the shared cache from this transaction.
                    // A rollback must evict those values as well as a committed native change.
                    if (evict.get()) targets.serviceIds().forEach(cache::evictDataServiceMetadata);
                }
            });
            T result = mutation.get();
            Map<String, String> after = fingerprints(targets.serviceIds());
            Set<String> changedServices = new TreeSet<>();
            before.forEach((serviceId, fingerprint) -> { if (!fingerprint.equals(after.get(serviceId))) changedServices.add(serviceId); });
            if (!changedServices.isEmpty()) {
                for (String applicationId : affected(changedServices, true)) gate.markChanged(applicationId);
            } else evict.set(false);
            return result;
        };
        // Resource administrators retain their actual resource authority; developers must have
        // authority for every affected project. Neither path skips per-service authorization.
        boolean resourceAdmin = true;
        for (String serviceId : targets.serviceIds()) {
            String tenant = targets.serviceTenants().get(serviceId);
            String role = SecurityMetadata.getUserGroupRoleCode(tenant, user.getUserCode(), tenant);
            resourceAdmin &= Set.of(ConstValueRepo.GROUP_ROLE_RESOURCE_ADMIN, ConstValueRepo.GROUP_ROLE_TENANT_ADMIN,
                    ConstValueRepo.GROUP_ROLE_TENANT_OWNER).contains(role == null ? "" : role);
        }
        return resourceAdmin ? gate.executeSharedResourceConfiguration(expectedGenerations, user, locked)
                : gate.executeShared(expectedGenerations, user, locked);
    }

    private void assertTargets(Targets target) {
        if (!owners("F_TABLE_STRUCT", target.draftServices().keySet(), true).equals(target.draftServices())
                || !owners("F_META_TABLE", target.metadataServices().keySet(), true).equals(target.metadataServices())
                || !relations(target.relationEndpoints().keySet(), true).equals(target.relationEndpoints())) throw invalid();
    }

    private Map<String, String> owners(String table, Collection<String> ids, boolean lock) {
        Map<String, String> result = new TreeMap<>();
        for (String id : new TreeSet<>(ids)) {
            JSONArray rows = query("select TABLE_ID,SERVICE_ID from " + table + " where TABLE_ID=?" + (lock ? " for update" : ""), id);
            if (rows.size() != 1 || rows.getJSONObject(0).getString("serviceId") == null) throw invalid();
            result.put(id, rows.getJSONObject(0).getString("serviceId"));
        }
        return result;
    }

    private Map<String, String> relations(Collection<String> ids, boolean lock) {
        Map<String, String> result = new TreeMap<>();
        for (String id : new TreeSet<>(ids)) {
            JSONArray rows = query("select PARENT_TABLE_ID,CHILD_TABLE_ID from F_META_RELATION where RELATION_ID=?" + (lock ? " for update" : ""), id);
            if (rows.size() != 1) throw invalid();
            JSONObject row = rows.getJSONObject(0);
            String parent = row.getString("parentTableId"), child = row.getString("childTableId");
            if (parent == null || child == null || parent.contains("\n") || child.contains("\n")) throw invalid();
            result.put(id, parent + "\n" + child);
        }
        return result;
    }

    private Set<String> affected(Set<String> serviceIds, boolean lock) {
        Set<String> result = new TreeSet<>();
        for (String id : new TreeSet<>(serviceIds)) for (Object value : query(
                "select APPLICATION_ID from F_APPLICATION_RESOURCES where RESOURCE_ID=? and RESOURCE_TYPE='1' order by APPLICATION_ID" + (lock ? " for update" : ""), id))
            result.add(((JSONObject) value).getString("applicationId"));
        return result;
    }

    private Map<String, String> fingerprints(Set<String> serviceIds) {
        Map<String, String> result = new TreeMap<>();
        for (String id : new TreeSet<>(serviceIds)) {
            JSONObject content = JSONObject.of(
                    "drafts", query("select * from F_TABLE_STRUCT where SERVICE_ID=? order by TABLE_ID for update", id),
                    "tables", query("select * from F_META_TABLE where SERVICE_ID=? order by TABLE_ID for update", id),
                    "columns", query("select c.* from F_META_COLUMN c join F_META_TABLE t on t.TABLE_ID=c.TABLE_ID where t.SERVICE_ID=? order by c.TABLE_ID,c.COLUMN_NAME for update", id),
                    "relations", query("select r.* from F_META_RELATION r where r.PARENT_TABLE_ID in (select TABLE_ID from F_META_TABLE where SERVICE_ID=?) or r.CHILD_TABLE_ID in (select TABLE_ID from F_META_TABLE where SERVICE_ID=?) order by r.RELATION_ID for update", id, id));
            result.put(id, net.locode.platform.application.utils.ProjectArchiveSupport.sha256(
                    net.locode.platform.application.utils.ProjectArchiveSupport.canonicalBytes(content)));
        }
        return result;
    }

    private JSONArray query(String sql, Object... args) {
        // The generic JSON query omits large columns. Draft JSON/metadata must participate in
        // the change proof, otherwise a table-only mutation could silently skip App counters.
        List<JSONObject> rows = new org.springframework.jdbc.core.JdbcTemplate(applications.getDataSource()).query(sql, (result, index) -> {
            JSONObject row = new JSONObject();
            var metadata = result.getMetaData();
            for (int i = 1; i <= metadata.getColumnCount(); i++) {
                Object value = result.getObject(i);
                if (value instanceof java.sql.Clob text) value = text.getSubString(1, Math.toIntExact(text.length()));
                row.put(com.centit.support.database.utils.FieldType.mapPropName(metadata.getColumnLabel(i)), value);
            }
            return row;
        }, args);
        return new JSONArray(rows);
    }

    private static ObjectException invalid() {
        String message = I18nSupport.getMessage("error.project_write.shared_resource_changed");
        return new ObjectException(JSONObject.of("status", "rejected", "code", "PROJECT_SHARED_RESOURCE_CHANGED", "message", message, "retryable", false),
                ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
