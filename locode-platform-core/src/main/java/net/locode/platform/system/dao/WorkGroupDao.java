package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.system.po.WorkGroup;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.List;


/**
 * FileLibraryAccessDao  Repository.
 * create by scaffold 2020-08-18 13:38:15
 *
 * @author codefan@sina.com
 * 项目库授权信息
 */

@Repository
public class WorkGroupDao extends BaseDaoImpl<WorkGroup, JSONObject> {

    public WorkGroup getMember(String groupId, String userCode) {
        return this.getObjectById(
                CollectionsOpt.createHashMap("groupId", groupId,
                        "userCode", userCode));
    }

    public void leaderHandOver(WorkGroup workGroup, String grantor, String replaceRole) {
        WorkGroup grantorMember = getMember(workGroup.getGroupId(), grantor);
        if(grantorMember==null) return;
        workGroup.setRoleCode(grantorMember.getRoleCode());
        workGroup.setAuthParams(grantorMember.getAuthParams());
        workGroup.setCreator(grantor);
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        this.mergeObject(workGroup);

        if(StringUtils.isBlank(replaceRole)){
            this.deleteObject(grantorMember);
        }else {
            grantorMember.setRoleCode(replaceRole);
            this.updateObject(grantorMember);
        }
    }

    public void deleteMember(String groupId, String userCode) {
        this.deleteObjectById(
                CollectionsOpt.createHashMap("groupId", groupId,
                        "userCode", userCode));
    }
    public void deleteUserFromTenant(String topUnit, String userCode) {
        assert topUnit != null && userCode != null;
        this.deleteObjectsByProperties(
                CollectionsOpt.createHashMap("topUnit", topUnit,
                        "userCode", userCode));
    }

    public List<WorkGroup> listMemberByRole(String groupId, String roleCode){
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("groupId", groupId,
                "roleCode", roleCode));
    }

    public List<WorkGroup> listGroupMember(String groupId){
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("groupId", groupId));
    }

    /** Current membership read after locking the owning application or library. */
    public List<WorkGroup> listGroupMembersForUpdate(String groupId) {
        return listObjectsBySql("select * from F_WORK_GROUP where GROUP_ID=? order by USER_CODE for update",
                new Object[]{groupId});
    }
}
