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
import java.util.HashMap;
import java.util.Map;

@Repository("imGroupDao")
public class ImGroupDao extends BaseDaoImpl<ImGroup, String> {

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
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

    public ImGroup getGroupForUpdate(String groupId) {
        List<ImGroup> groups = listObjectsBySql("select * from f_im_group where GROUP_ID = ? for update",
                new Object[]{groupId});
        return groups == null || groups.isEmpty() ? null : groups.get(0);
    }

    public List<ImGroup> listGroupsByTopUnit(String topUnit, PageDesc pageDesc) {
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("topUnit", topUnit);
        return super.listObjectsByProperties(filterMap, pageDesc);
    }
    public List<ImGroup> listWorkGroupsByUser(String userCode) {
        String sql = "select g.* from F_WORK_GROUP m " +
                "join F_APPLICATION_INFO a on a.APPLICATION_ID = m.GROUP_ID " +
                "join F_IM_GROUP g on g.GROUP_ID = a.APPLICATION_ID " +
                "where m.USER_CODE = ? and a.APP_STATUS = 'T' and g.GROUP_TYPE = 'W' and g.IS_DELETED = 'F'";
        return listObjectsBySql(sql, new Object[]{userCode});
    }

    public List<ImGroup> listUnitGroupsByUser(String topUnit,String userCode) {
        String sql = "select distinct a.* " +
                " from f_im_group a join F_USER_UNIT b on a.GROUP_ID = b.UNIT_CODE and a.TOP_UNIT = b.TOP_UNIT " +
                " join F_UNIT_INFO u on u.UNIT_CODE = b.UNIT_CODE and u.TOP_UNIT = b.TOP_UNIT " +
                " join F_USER_INFO p on p.USER_CODE = b.USER_CODE " +
                " where a.is_deleted = 'F' and a.GROUP_TYPE = 'U' and a.TOP_UNIT = ? and b.USER_CODE = ? " +
                " and u.UNIT_STATUS = 'T' and p.USER_STATUS = 'T'";
        return this.listObjectsBySql(sql, new Object[]{topUnit, userCode});
    }
    public List<ImGroup> listGroupsByUser(String topUnit,String userCode) {
        String sql = "select a.* " +
                " from f_im_group a join f_im_group_member b on a.GROUP_ID = b.GROUP_ID " +
                " where a.is_deleted= 'F' and a.GROUP_TYPE = 'G' and a.TOP_UNIT = ? and b.USER_CODE = ?";
        return this.listObjectsBySql(sql, new Object[]{topUnit, userCode});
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
