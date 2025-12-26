package net.locode.platform.im.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImGroup;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Repository("imGroupDao")
public class ImGroupDao extends BaseDaoImpl<ImGroup, String> {

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = super.getFilterField();
        filterField.put("userCode", "GROUP_ID IN (SELECT gm.GROUP_ID FROM f_im_group_member gm WHERE gm.USER_CODE = :userCode) ");
        return filterField;
    }

    @Transactional
    public void saveGroup(ImGroup group) {
        super.saveNewObject(group);
    }

    @Transactional
    public void updateGroup(ImGroup group) {
        super.updateObject(group);
    }

    @Transactional
    public void deleteGroup(String groupId) {
        super.deleteObjectById(groupId);
    }

    public ImGroup getGroupById(String groupId) {
        return super.getObjectById(groupId);
    }

    public List<ImGroup> listGroupsByTopUnit(String topUnit, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("topUnit", topUnit);
        return super.listObjectsByProperties(filterMap, pageDesc);
    }

    public List<ImGroup> listGroupsByUser(String userCode, String topUnit, PageDesc pageDesc) {
        return this.listObjectsByProperties(Map.of("topUnit", topUnit, "userCode", userCode), pageDesc);
    }

    public List<ImGroup> searchGroupsByName(String groupName, String topUnit, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap(
            "topUnit", topUnit,
            "groupName", "%" + groupName + "%"
        );
        return super.listObjectsByProperties(filterMap, pageDesc);
    }

    public boolean isGroupNameExists(String groupName, String topUnit, String excludeGroupId) {
        StringBuilder sql = new StringBuilder("SELECT COUNT(*) FROM f_im_group WHERE GROUP_NAME = ? AND TOP_UNIT = ?");
        Object[] params;

        if (StringUtils.isNotBlank(excludeGroupId)) {
            sql.append(" AND GROUP_ID != ?");
            params = new Object[]{groupName, topUnit, excludeGroupId};
        } else {
            params = new Object[]{groupName, topUnit};
        }

        Object count = DatabaseOptUtils.getScalarObjectQuery(this, sql.toString(), params);
        return count != null && ((Number) count).intValue() > 0;
    }

    public int countGroupMembers(String groupId) {
        String sql = "SELECT COUNT(*) FROM f_im_group_member WHERE GROUP_ID = ?";
        Object count = DatabaseOptUtils.getScalarObjectQuery(this, sql, new Object[]{groupId});
        return count != null ? ((Number) count).intValue() : 0;
    }
}
