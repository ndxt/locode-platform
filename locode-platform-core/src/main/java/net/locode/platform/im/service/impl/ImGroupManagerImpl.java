package net.locode.platform.im.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.im.dao.ImGroupMemberDao;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImGroupMember;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@Transactional
public class ImGroupManagerImpl implements ImGroupManager {

    private static final Logger logger = LoggerFactory.getLogger(ImGroupManagerImpl.class);

    @Autowired
    private ImGroupDao imGroupDao;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private ImGroupMemberDao imGroupMemberDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Override
    public ImGroup createGroup(ImGroup group) {
        if (StringUtils.isBlank(group.getTopUnit()) || StringUtils.isBlank(group.getGroupName()) ) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_topunit_name_creator_required"));
        }

        // 验证创建人存在性
        UserInfo creatorUser = userInfoDao.getUserByCode(group.getCreator());
        if (creatorUser == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_creator_not_found"));
        }
        // 检查群组名称是否重复
        /*if (imGroupDao.isGroupNameExists(groupName, topUnit, null)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_group_name_exists"));
        } */
        Date now = DatetimeOpt.currentUtilDate();
        group.setCreateTime(now);
        group.setLastUpdateTime(now);
        group.setGroupType("G");

        imGroupDao.saveGroup(group);

        // 将创建人自动加入群组
        addGroupMember(group.getGroupId(), group.getCreator(), group.getCreator(), "O");
        return group;
    }

    @Override
    public void updateGroup(ImGroup group) {
        if (group == null || StringUtils.isBlank(group.getGroupId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_group_info_required"));
        }
        ImGroup existingGroup = imGroupDao.getGroupById(group.getGroupId());
        if (existingGroup == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.im_group_not_found"));
        }
        // 检查群组名称是否重复（排除自己）
        if (StringUtils.isNotBlank(group.getGroupName()) &&
            !group.getGroupName().equals(existingGroup.getGroupName()) &&
            imGroupDao.isGroupNameExists(group.getGroupName(), existingGroup.getTopUnit(), group.getGroupId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_group_name_exists"));
        }
        group.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        imGroupDao.updateGroup(group);
    }

    @Override
    public void deleteGroup(String groupId, String operator) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_groupid_operator_required"));
        }
        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.im_group_not_found"));
        }
        // 工作组群不能删除
        if ("W".equals(group.getGroupType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_workgroup_cannot_delete"));
        }
        imGroupMemberDao.getGroupMember(groupId, operator);
        // 只有创建人可以删除群组
        if (!operator.equals(group.getCreator())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_only_owner_can_delete"));
        }
        // 先删除所有群成员
        imGroupMemberDao.removeAllGroupMembers(groupId);
        // 再删除群组
        imGroupDao.deleteGroup(groupId);
    }

    @Override
    public ImGroupMember addGroupMember(String groupId, String userCode, String operator, String roleCode) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_groupid_usercode_required"));
        }
        // 验证群组存在性
        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.im_group_not_found"));
        }
        if("W".equals(group.getGroupType()) || "U".equals(group.getGroupType())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.im_workgroup_cannot_add_member"));
        }
        // 验证用户存在性
        UserInfo user = userInfoDao.getUserByCode(userCode);
        if (user == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.im_user_not_found"));
        }
        // 检查是否已经是群成员
        if (imGroupMemberDao.isGroupMember(groupId, userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_user_already_member"));
        }
        if(!Strings.CS.equalsAny(roleCode, "O", "M", "U")){
            roleCode = "U";
        }
        ImGroupMember member = new ImGroupMember();
        member.setGroupId(groupId);
        member.setUserCode(userCode);
        member.setRoleCode(roleCode);
        member.setJoinTime(DatetimeOpt.currentUtilDate());

        imGroupMemberDao.addGroupMember(member);
        return member;
    }

    @Override
    public List<ImGroupMember> addGroupMembers(String groupId, List<String> userCodes, String operator) {
        if (StringUtils.isBlank(groupId) || userCodes == null || userCodes.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_groupid_userlist_required"));
        }

        List<ImGroupMember> addedMembers = new ArrayList<>();
        for (String userCode : userCodes) {
            try {
                ImGroupMember member = addGroupMember(groupId, userCode, operator, null);
                addedMembers.add(member);
            } catch (ObjectException e) {
                logger.warn("添加群成员失败: groupId={}, userCode={}, error={}", groupId, userCode, e.getMessage());
                // 继续添加其他成员，忽略失败的
            }
        }
        return addedMembers;
    }

    @Override
    public void removeGroupMember(String groupId, String userCode, String operator) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode) || StringUtils.isBlank(operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_groupid_usercode_operator_required"));
        }

        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.im_group_not_found"));
        }

        // 工作组群不能退出
        if ("W".equals(group.getGroupType()) || "U".equals(group.getGroupType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_workgroup_cannot_exit"));
        }

        // 检查是否是群成员
        if (!imGroupMemberDao.isGroupMember(groupId, userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_user_not_member"));
        }

        // 群主不能被移除（除非是自己退群且群里只剩自己）
        if (userCode.equals(group.getCreator()) && !operator.equals(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_cannot_remove_owner"));
        }

        // 只有群主可以移除其他成员，或者用户自己退出
        if (!operator.equals(group.getCreator()) && !operator.equals(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_only_owner_can_remove"));
        }

        imGroupMemberDao.removeGroupMember(groupId, userCode);

        // 如果群主退出且群里没有其他成员，自动删除群组
        if (userCode.equals(group.getCreator()) && imGroupMemberDao.countGroupMembers(groupId) == 0) {
            imGroupDao.deleteGroup(groupId);
        }
    }

    @Override
    public void leaveGroup(String groupId, String userCode) {
        removeGroupMember(groupId, userCode, userCode);
    }

    @Override
    public void updateGroupMember(ImGroupMember groupMember) {
        if (groupMember == null || StringUtils.isBlank(groupMember.getGroupId()) ||
            StringUtils.isBlank(groupMember.getUserCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_member_info_required"));
        }

        imGroupMemberDao.updateGroupMember(groupMember);
    }

    @Override
    public ImGroup getGroupById(String groupId) {
        if (StringUtils.isBlank(groupId)) {
            return null;
        }
        return imGroupDao.getGroupById(groupId);
    }

    @Override
    public ImGroupMember getGroupMember(String groupId, String userCode) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            return null;
        }
        return imGroupMemberDao.getGroupMember(groupId, userCode);
    }

    @Override
    public List<ImGroupMember> listGroupMembers(String groupId) {
        if (StringUtils.isBlank(groupId)) {
            return new ArrayList<>();
        }
        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            return null;
        }
        if("W".equals(group.getGroupType())) {
            List<WorkGroup>  members = workGroupDao.listGroupMember(groupId);
            if(members==null || members.isEmpty()) return null;
            List<ImGroupMember> imMembers = new ArrayList<>();
            for(WorkGroup member:members){
                imMembers.add(ImGroupMember.from(member));
            }
            return imMembers;
        }
        if("U".equals(group.getGroupType())) {
            List<UserUnit> members = userUnitDao.listUnitUsersByUnitCode(groupId);
            if(members==null || members.isEmpty()) return null;
            List<ImGroupMember> imMembers = new ArrayList<>();
            Set<String> userCodes = new HashSet<>();
            for(UserUnit member : members){
                if(userCodes.contains(member.getUserCode())) continue;
                imMembers.add(ImGroupMember.from(member));
                userCodes.add(member.getUserCode());
            }
            return imMembers;
        }
        return imGroupMemberDao.listGroupMembers(groupId);
    }

    @Override
    public List<ImGroup> listUserGroups(String groupType, String topUnit,String userCode) {
        if (StringUtils.isBlank(userCode) || StringUtils.isBlank(topUnit)) {
            return new ArrayList<>();
        }
        if("W".equals(groupType)){
            return imGroupDao.listWorkGroupsByUser(topUnit, userCode);
        }
        if("U".equals(groupType)) {
            return imGroupDao.listUnitGroupsByUser(topUnit, userCode);
        }
        return imGroupDao.listGroupsByUser(topUnit, userCode);
    }


    @Override
    public List<ImGroup> searchGroups(String groupName, String topUnit, PageDesc pageDesc) {
        if (StringUtils.isBlank(groupName) || StringUtils.isBlank(topUnit)) {
            return new ArrayList<>();
        }
        return imGroupDao.searchGroupsByName(groupName, topUnit, pageDesc);
    }

    @Override
    public boolean isGroupMember(String groupId, String userCode) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            return false;
        }
        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            return false;
        }
        if("W".equals(group.getGroupType())) {
            return workGroupDao.getMember(groupId, userCode) != null;
        }
        if("U".equals(group.getGroupType())) {
            return userUnitDao.isInUnit(groupId, userCode);
        }
        return imGroupMemberDao.isGroupMember(groupId, userCode);
    }

    @Override
    public boolean isGroupAdmin(String groupId, String userCode) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            return false;
        }
        ImGroupMember groupMember = imGroupMemberDao.getGroupMember(groupId, userCode);
        return groupMember != null && Strings.CS.equalsAny(groupMember.getRoleCode(), "M", "O");
    }

    @Override
    public int countGroupMembers(String groupId) {
        if (StringUtils.isBlank(groupId)) {
            return 0;
        }
        return imGroupMemberDao.countGroupMembers(groupId);
    }

    @Override
    public List<String> listGroupMemberUserCodes(String groupId) {
        if (StringUtils.isBlank(groupId)) {
            return new ArrayList<>();
        }
        return imGroupMemberDao.listGroupMemberUserCodes(groupId);
    }
}
