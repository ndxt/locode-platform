package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.im.dao.ImConversationDao;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.im.dao.ImGroupMemberDao;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImGroupMember;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.UnitInfo;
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
    private static final String OWNER = "O";
    private static final String MANAGER = "M";
    private static final String MEMBER = "U";

    @Autowired
    private ImGroupDao imGroupDao;

    @Autowired
    private WorkGroupDao workGroupDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private ImGroupMemberDao imGroupMemberDao;

    @Autowired
    private UnitInfoDao unitInfoDao;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ImConversationDao imConversationDao;

    @Override
    public ImGroup createGroup(ImGroup group, List<String> initialUserCodes) {
        if (StringUtils.isAnyBlank(group.getTopUnit(), group.getGroupName(), group.getCreator())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_topunit_name_creator_required"));
        }

        assertActiveTenantMember(group, group.getCreator());
        Date now = DatetimeOpt.currentUtilDate();
        group.setCreateTime(now);
        group.setLastUpdateTime(now);
        group.setLastUpdator(group.getCreator());
        group.setGroupType("G");

        imGroupDao.saveGroup(group);

        // 将创建人自动加入群组
        saveGroupMember(group.getGroupId(), group.getCreator(), OWNER, null);
        if (initialUserCodes != null) {
            List<String> initialMembers = initialUserCodes.stream()
                    .map(StringUtils::trimToEmpty)
                    .filter(code -> !group.getCreator().equals(code))
                    .distinct().toList();
            for (String code : initialMembers) {
                assertActiveTenantMember(group, code);
                saveGroupMember(group.getGroupId(), code, MEMBER, null);
            }
        }
        return group;
    }

    @Override
    public ImGroup openUnitGroup(String applicationId, String unitCode, String operator) {
        if (StringUtils.isAnyBlank(applicationId, unitCode, operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_unit_group_context_required"));
        }
        ApplicationInfo application = applicationManager.getAppRunningInfoById(applicationId);
        JSONObject setup = application == null ? null : application.getAppSetUp();
        JSONObject im = setup != null && setup.get("im") instanceof JSONObject config ? config : null;
        if (im == null || !Boolean.TRUE.equals(im.get("unitAsImGroup"))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_unit_group_disabled"));
        }

        String topUnit = application.getTopUnit();
        UnitInfo unit = unitInfoDao.getUnitByIdForUpdate(unitCode);
        if (unit == null || StringUtils.isBlank(topUnit) || !topUnit.equals(unit.getTopUnit())
                || !userUnitDao.lockDirectMembership(topUnit, operator, unit.getUnitCode())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_unit_group_membership_required"));
        }
        ImGroup group = imGroupDao.getGroupForUpdate(unit.getUnitCode());
        if (group != null) {
            if (!"U".equals(group.getGroupType()) || !topUnit.equals(group.getTopUnit())
                    || Boolean.TRUE.equals(group.getIsDeleted())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.im_unit_group_conflict"));
            }
            if (StringUtils.isBlank(group.getGroupNotice())) {
                group.setGroupNotice(defaultUnitGroupNotice(unit.getUnitName()));
            }
            return group;
        }

        Date now = DatetimeOpt.currentUtilDate();
        group = new ImGroup();
        group.setGroupId(unit.getUnitCode());
        group.setTopUnit(topUnit);
        group.setGroupType("U");
        group.setGroupName(unit.getUnitName());
        group.setGroupNotice(defaultUnitGroupNotice(unit.getUnitName()));
        group.setCreator(operator);
        group.setLastUpdator(operator);
        group.setCreateTime(now);
        group.setLastUpdateTime(now);
        imGroupDao.saveGroup(group);
        return group;
    }

    private String defaultUnitGroupNotice(String unitName) {
        return I18nSupport.getMessage("im.unit_group_default_notice", unitName);
    }

    @Override
    public void updateGroup(ImGroup group) {
        if (group == null || StringUtils.isBlank(group.getGroupId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_group_info_required"));
        }
        ImGroup existingGroup = requireOrdinaryGroupForUpdate(group.getGroupId(), "error.611.im_only_owner_can_modify");
        if (!Objects.equals(existingGroup.getTopUnit(), group.getTopUnit())
                || !hasGroupAdminRole(group.getGroupId(), group.getLastUpdator())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_only_owner_can_modify"));
        }
        // 检查群组名称是否重复（排除自己）
        if (StringUtils.isNotBlank(group.getGroupName()) &&
            !group.getGroupName().equals(existingGroup.getGroupName()) &&
            imGroupDao.isGroupNameExists(group.getGroupName(), existingGroup.getTopUnit(), group.getGroupId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_group_name_exists"));
        }
        if (StringUtils.isNotBlank(group.getGroupName())) {
            existingGroup.setGroupName(group.getGroupName());
        }
        if (group.getGroupNotice() != null) {
            existingGroup.setGroupNotice(group.getGroupNotice());
        }
        existingGroup.setLastUpdator(group.getLastUpdator());
        existingGroup.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        imGroupDao.updateGroup(existingGroup);
    }

    @Override
    public void deleteGroup(String groupId, String operator) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_groupid_operator_required"));
        }
        ImGroup group = requireOrdinaryGroupForUpdate(groupId, "error.611.im_workgroup_cannot_delete");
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
    public ImGroupMember addGroupMember(String groupId, String userCode, String operator, String groupAlias) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_groupid_usercode_required"));
        }
        ImGroup group = requireOrdinaryGroupForUpdate(groupId, "error.611.im_workgroup_cannot_add_member");
        if (StringUtils.isBlank(operator) || !imGroupMemberDao.isGroupMember(groupId, operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_only_member_can_add"));
        }
        assertActiveTenantMember(group, operator);
        return addInvitedMember(group, userCode, groupAlias);
    }

    private ImGroupMember addInvitedMember(ImGroup group, String userCode, String groupAlias) {
        assertActiveTenantMember(group, userCode);
        if (imGroupMemberDao.isGroupMember(group.getGroupId(), userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_user_already_member"));
        }
        ImGroupMember member = saveGroupMember(group.getGroupId(), userCode, MEMBER, groupAlias);
        imConversationDao.createConversationIfAbsent(userCode, "G", group.getGroupId(),
                group.getGroupName(), member.getJoinTime());
        return member;
    }

    private ImGroupMember saveGroupMember(String groupId, String userCode, String roleCode, String groupAlias) {
        ImGroupMember member = new ImGroupMember();
        member.setGroupId(groupId);
        member.setUserCode(userCode);
        member.setRoleCode(roleCode);
        member.setGroupAlias(StringUtils.trimToNull(groupAlias));
        member.setJoinTime(DatetimeOpt.currentUtilDate());

        imGroupMemberDao.addGroupMember(member);
        return member;
    }

    @Override
    public List<ImGroupMember> addGroupMembers(String groupId, List<String> userCodes, String operator) {
        if (StringUtils.isBlank(groupId) || userCodes == null || userCodes.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_groupid_userlist_required"));
        }
        ImGroup group = requireOrdinaryGroupForUpdate(groupId, "error.611.im_workgroup_cannot_add_member");
        if (!hasGroupAdminRole(groupId, operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_only_group_admin_can_batch_add"));
        }
        assertActiveTenantMember(group, operator);

        List<ImGroupMember> addedMembers = new ArrayList<>();
        for (String userCode : userCodes) {
            try {
                ImGroupMember member = addInvitedMember(group, userCode, null);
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
        assertMemberOperationContext(groupId, userCode, operator);
        ImGroup group = requireOrdinaryGroupForUpdate(groupId, "error.611.im_workgroup_cannot_exit");
        if (operator.equals(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_use_leave_group"));
        }
        if (!hasGroupAdminRole(groupId, operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_only_group_admin_can_remove"));
        }
        ImGroupMember member = requireGroupMember(groupId, userCode);
        if (isOwner(group, member)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_cannot_remove_owner"));
        }
        imGroupMemberDao.removeGroupMember(groupId, userCode);
    }

    @Override
    public void leaveGroup(String groupId, String userCode) {
        assertMemberOperationContext(groupId, userCode, userCode);
        ImGroup group = requireOrdinaryGroupForUpdate(groupId, "error.611.im_workgroup_cannot_exit");
        ImGroupMember member = requireGroupMember(groupId, userCode);
        if (!userCode.equals(group.getCreator())) {
            imGroupMemberDao.removeGroupMember(groupId, userCode);
            return;
        }

        List<ImGroupMember> remaining = imGroupMemberDao.listGroupMembers(groupId).stream()
                .filter(candidate -> !userCode.equals(candidate.getUserCode())).toList();
        if (remaining.isEmpty()) {
            imGroupMemberDao.removeGroupMember(groupId, userCode);
            imGroupDao.deleteGroup(groupId);
            return;
        }

        ImGroupMember successor = remaining.stream()
                .sorted(Comparator.comparing((ImGroupMember candidate) -> !MANAGER.equals(candidate.getRoleCode()))
                        .thenComparing(ImGroupMember::getJoinTime, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(ImGroupMember::getUserCode))
                .filter(candidate -> userUnitDao.hasActiveTenantMembership(group.getTopUnit(), candidate.getUserCode()))
                .findFirst().orElse(null);
        if (successor == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_group_owner_successor_required"));
        }
        successor.setRoleCode(OWNER);
        imGroupMemberDao.updateGroupMember(successor);
        group.setCreator(successor.getUserCode());
        group.setLastUpdator(userCode);
        group.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        imGroupDao.updateGroup(group);
        imGroupMemberDao.removeGroupMember(groupId, member.getUserCode());
    }

    @Override
    public ImGroupMember updateGroupMemberRole(String groupId, String userCode, String operator, String roleCode) {
        assertMemberOperationContext(groupId, userCode, operator);
        if (!Strings.CS.equalsAny(roleCode, MANAGER, MEMBER)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_group_role_invalid"));
        }
        ImGroup group = requireOrdinaryGroupForUpdate(groupId, "error.611.im_builtin_group_role_read_only");
        if (!hasGroupAdminRole(groupId, operator) || (MEMBER.equals(roleCode) && !operator.equals(group.getCreator()))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_group_role_change_forbidden"));
        }
        ImGroupMember member = requireGroupMember(groupId, userCode);
        if (isOwner(group, member)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_group_owner_role_immutable"));
        }
        if (!roleCode.equals(member.getRoleCode())) {
            member.setRoleCode(roleCode);
            imGroupMemberDao.updateGroupMember(member);
        }
        return member;
    }

    private void assertMemberOperationContext(String groupId, String userCode, String operator) {
        if (StringUtils.isAnyBlank(groupId, userCode, operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_groupid_usercode_operator_required"));
        }
    }

    private boolean isOwner(ImGroup group, ImGroupMember member) {
        return member.getUserCode().equals(group.getCreator()) || OWNER.equals(member.getRoleCode());
    }

    private ImGroup requireOrdinaryGroupForUpdate(String groupId, String wrongTypeMessage) {
        ImGroup group = imGroupDao.getGroupForUpdate(groupId);
        if (group == null || Boolean.TRUE.equals(group.getIsDeleted())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.im_group_not_found"));
        }
        if (!"G".equals(group.getGroupType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage(wrongTypeMessage));
        }
        return group;
    }

    private ImGroupMember requireGroupMember(String groupId, String userCode) {
        ImGroupMember member = imGroupMemberDao.getGroupMember(groupId, userCode);
        if (member == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_user_not_member"));
        }
        return member;
    }

    private void assertActiveTenantMember(ImGroup group, String userCode) {
        if (StringUtils.isBlank(userCode) || !userUnitDao.hasActiveTenantMembership(group.getTopUnit(), userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.im_active_group_tenant_member_required", userCode));
        }
    }

    @Override
    public ImGroup getGroupById(String groupId) {
        if (StringUtils.isBlank(groupId)) {
            return null;
        }
        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group != null && "U".equals(group.getGroupType()) && StringUtils.isBlank(group.getGroupNotice())) {
            group.setGroupNotice(defaultUnitGroupNotice(group.getGroupName()));
        }
        return group;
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
            return List.of();
        }
        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null || Boolean.TRUE.equals(group.getIsDeleted())) {
            return List.of();
        }
        if("W".equals(group.getGroupType())) {
            List<WorkGroup>  members = workGroupDao.listGroupMember(groupId);
            if (members == null) {
                return List.of();
            }
            List<ImGroupMember> imMembers = new ArrayList<>();
            for(WorkGroup member:members){
                imMembers.add(ImGroupMember.from(member));
            }
            return imMembers;
        }
        if("U".equals(group.getGroupType())) {
            List<UserUnit> members = userUnitDao.listActiveUnitUsers(group.getTopUnit(), groupId);
            if (members == null) {
                return List.of();
            }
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
    public List<ImGroup> listUserGroups(String groupType, String topUnit, String userCode) {
        if (StringUtils.isBlank(userCode)) {
            return List.of();
        }
        if ("W".equals(groupType)) {
            return imGroupDao.listWorkGroupsByUser(userCode);
        }
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.topunit_missing_in_call", "/im/group/my"));
        }
        if ("U".equals(groupType)) {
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
        if (group == null || Boolean.TRUE.equals(group.getIsDeleted())) {
            return false;
        }
        if("W".equals(group.getGroupType())) {
            return workGroupDao.getMember(groupId, userCode) != null;
        }
        if("U".equals(group.getGroupType())) {
            return userUnitDao.hasDirectMembership(group.getTopUnit(), userCode, groupId);
        }
        return imGroupMemberDao.isGroupMember(groupId, userCode);
    }

    private boolean hasGroupAdminRole(String groupId, String userCode) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            return false;
        }
        ImGroupMember groupMember = imGroupMemberDao.getGroupMember(groupId, userCode);
        return groupMember != null && Strings.CS.equalsAny(groupMember.getRoleCode(), MANAGER, OWNER);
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
        return listGroupMembers(groupId).stream()
                .map(ImGroupMember::getUserCode)
                .filter(StringUtils::isNotBlank)
                .distinct()
                .toList();
    }
}
