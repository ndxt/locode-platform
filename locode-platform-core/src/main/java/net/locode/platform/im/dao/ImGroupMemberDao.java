package net.locode.platform.im.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImGroupMember;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;
import java.util.Map;

@Repository("imGroupMemberDao")
public class ImGroupMemberDao extends BaseDaoImpl<ImGroupMember, JSONObject> {

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = super.getFilterField();
        filterField.put("groupId", "GROUP_ID = :groupId");
        filterField.put("userCode", "USER_CODE = :userCode");
        return filterField;
    }

    @Transactional
    public void addGroupMember(ImGroupMember member) {
        super.saveNewObject(member);
    }

    @Transactional
    public void removeGroupMember(String groupId, String userCode) {
        super.deleteObjectById(Map.of("groupId", groupId, "userCode", userCode));
    }

    @Transactional
    public void updateGroupMember(ImGroupMember member) {
        super.updateObject(member);
    }

    @Transactional
    public void updateLastReadTime(String groupId, String userCode, Date lastReadTime) {
        String sql = "UPDATE f_im_group_member SET LAST_READ_TIME = ? WHERE GROUP_ID = ? AND USER_CODE = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{lastReadTime, groupId, userCode});
    }

    public ImGroupMember getGroupMember(String groupId, String userCode) {
        return super.getObjectById(Map.of("groupId", groupId, "userCode", userCode));
    }

    public List<ImGroupMember> listGroupMembers(String groupId, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("groupId", groupId);
        return super.listObjectsByProperties(filterMap, pageDesc);
    }

    public List<ImGroupMember> listUserGroups(String userCode, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("userCode", userCode);
        return super.listObjectsByProperties(filterMap, pageDesc);
    }

    public boolean isGroupMember(String groupId, String userCode) {
        return super.getObjectById(Map.of("groupId", groupId, "userCode", userCode)) != null;
    }

    public int countGroupMembers(String groupId) {
        String sql = "SELECT COUNT(*) FROM f_im_group_member WHERE GROUP_ID = ?";
        Object count = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{groupId});
        return count != null ? ((Number) count).intValue() : 0;
    }

    /*public int countUserGroups(String userCode) {
        String sql = "SELECT COUNT(*) FROM f_im_group_member WHERE USER_CODE = ?";
        Object count = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{userCode});
        return count != null ? ((Number) count).intValue() : 0;
    }
*/
    @Transactional
    public void removeAllGroupMembers(String groupId) {
        String sql = "DELETE FROM f_im_group_member WHERE GROUP_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{groupId});
    }

    public List<String> listGroupMemberUserCodes(String groupId) {
        String sql = "SELECT USER_CODE FROM f_im_group_member WHERE GROUP_ID = ?";
        List<Object[]> objects = DatabaseOptUtils.listObjectsBySql(this, sql, new Object[]{groupId});
        return CollectionsOpt.mapCollectionToList(objects, obj -> StringBaseOpt.castObjectToString(obj[0]));
    }
}
