package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.po.RoleInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;

/** 角色写入锁前只读定位；全局角色保护真实租户 App 集合，实际计数只针对已有内容引用。 */
@Service("projectRoleWriteTargetResolver")
public class ProjectRoleWriteTargetResolver {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private RoleInfoDao roleInfoDao;
    @Autowired private RolePowerDao rolePowerDao;

    public record RoleTarget(RoleInfo role, Set<String> protectedApplications, Set<String> affectedApplications) { }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public RoleTarget roleTarget(String roleCode) { return target(requireRole(roleInfoDao.getObjectById(roleCode))); }

    public RoleTarget lockAndAssertRoleTarget(String roleCode, RoleTarget before) {
        RoleTarget actual = target(requireRole(roleInfoDao.getRoleByCodeForUpdate(roleCode)));
        if (!Objects.equals(before.role().getTopUnit(), actual.role().getTopUnit())
                || !Objects.equals(before.role().getApplicationId(), actual.role().getApplicationId())
                || !Objects.equals(before.role().getRoleType(), actual.role().getRoleType())
                || !before.protectedApplications().equals(actual.protectedApplications())
                || !before.affectedApplications().equals(actual.affectedApplications())) throw invalid();
        return actual;
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public String powerApplication(String powerType, String targetId) { return actualPowerApplication(powerType, targetId); }

    public void assertPowerApplication(String applicationId, String powerType, String targetId) {
        if (!Objects.equals(applicationId, actualPowerApplication(powerType, targetId))) throw invalid();
    }

    private String actualPowerApplication(String powerType, String targetId) {
        if (!Set.of(RolePower.POWER_TYPE_API, RolePower.POWER_TYPE_MODULE).contains(StringUtils.defaultString(powerType))
                || StringUtils.isBlank(targetId)) throw invalid();
        String applicationId = rolePowerDao.findTargetApplicationId(powerType, targetId);
        if (StringUtils.isBlank(applicationId)) throw invalid();
        return applicationId;
    }

    private RoleTarget target(RoleInfo role) {
        Set<String> affected = new TreeSet<>();
        boolean projectRole = "S".equals(role.getRoleType());
        if (projectRole) {
            if (StringUtils.isBlank(role.getApplicationId())) throw invalid();
            affected.add(role.getApplicationId());
        }
        JSONArray powers = DatabaseOptUtils.listObjectsBySqlAsJson(applicationInfoDao,
                "select distinct APPLICATION_ID from ("
                        + "select m.APPLICATION_ID from F_ROLE_POWER p join F_MODULE_INFO m on p.POWER_TYPE='M' and m.MODULE_ID=p.OPT_API_ID where p.ROLE_CODE=? union "
                        + "select a.APPLICATION_ID from F_ROLE_POWER p join F_OPT_API_DRAFT a on p.POWER_TYPE='A' and a.OPT_API_ID=p.OPT_API_ID where p.ROLE_CODE=? union "
                        + "select a.APPLICATION_ID from F_ROLE_POWER p join F_OPT_API_INFO a on p.POWER_TYPE='A' and a.OPT_API_ID=p.OPT_API_ID where p.ROLE_CODE=?) owners",
                new Object[]{role.getRoleCode(), role.getRoleCode(), role.getRoleCode()});
        for (int i = 0; powers != null && i < powers.size(); i++) affected.add(powers.getJSONObject(i).getString("applicationId"));
        // 同快照合同读取原生正式及草稿流程的 RO 角色引用，不扫描正文字符串或运行 UserRole。
        JSONArray flows = DatabaseOptUtils.listObjectsBySqlAsJson(applicationInfoDao,
                "select FLOW_CODE,FLOW_VERSION,APPLICATION_ID,FLOW_JSON_DESC from F_FLOW_DEFINE", new Object[]{});
        for (int i = 0; flows != null && i < flows.size(); i++) {
            JSONObject body = flows.getJSONObject(i);
            SnapshotDefinition definition = new SnapshotDefinition("flow", JSONObject.of("flowCode", body.get("flowCode")),
                    "CURRENT", body.getString("flowVersion"), null, "PROJECT", body);
            addReferencedApplication(role.getRoleCode(), definition, affected);
        }
        JSONArray ontologyDocuments = DatabaseOptUtils.listObjectsBySqlAsJson(applicationInfoDao,
                "select DOC_ID,APPLICATION_ID,DOC_TYPE,DOC_CONTENT from F_APPLICATION_DOCUMENT where DOC_TYPE=?",
                new Object[]{ApplicationDocument.DOC_TYPE_ONTOLOGY});
        for (int i = 0; ontologyDocuments != null && i < ontologyDocuments.size(); i++) {
            JSONObject body = ontologyDocuments.getJSONObject(i);
            addReferencedApplication(role.getRoleCode(), new SnapshotDefinition("document", JSONObject.of("docId", body.get("docId")),
                    "CURRENT", null, null, "PROJECT", body), affected);
        }
        JSONArray publishedOntologies = DatabaseOptUtils.listObjectsBySqlAsJson(applicationInfoDao,
                "select ONTOLOGY_ID,VERSION,APPLICATION_ID,DEFINITION_JSON from F_ONTOLOGY_DEFINE", new Object[]{});
        for (int i = 0; publishedOntologies != null && i < publishedOntologies.size(); i++) {
            JSONObject body = publishedOntologies.getJSONObject(i);
            addReferencedApplication(role.getRoleCode(), new SnapshotDefinition("ontology", JSONObject.of("ontologyId", body.get("ontologyId")),
                    "PUBLISHED", body.getString("version"), null, "PROJECT", body), affected);
        }
        Set<String> protectedApplications = new TreeSet<>();
        if (projectRole) protectedApplications.add(role.getApplicationId());
        else {
            boolean systemRole = "F".equals(role.getRoleType()) && "system".equals(role.getTopUnit());
            JSONArray applications = DatabaseOptUtils.listObjectsBySqlAsJson(applicationInfoDao,
                    systemRole ? "select APPLICATION_ID from F_APPLICATION_INFO" : "select APPLICATION_ID from F_APPLICATION_INFO where TOP_UNIT=?",
                    systemRole ? new Object[]{} : new Object[]{role.getTopUnit()});
            for (int i = 0; applications != null && i < applications.size(); i++) protectedApplications.add(applications.getJSONObject(i).getString("applicationId"));
        }
        if (!protectedApplications.containsAll(affected)) throw invalid();
        return new RoleTarget(role, Set.copyOf(protectedApplications), Set.copyOf(affected));
    }

    private static void addReferencedApplication(String roleCode, SnapshotDefinition definition, Set<String> affected) {
        if (ProjectSnapshotReferences.extract(definition, new JSONArray()).stream().anyMatch(reference ->
                "role".equals(reference.kind()) && roleCode.equals(reference.sourceKey().getString("roleCode"))))
            affected.add(definition.body().getString("applicationId"));
    }

    private static RoleInfo requireRole(RoleInfo role) { if (role == null) throw invalid(); return role; }
    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_write.target"));
    }
}
