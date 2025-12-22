package net.locode.platform.im.service.impl;

import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.im.dao.ImGroupMemberDao;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImGroupMember;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

@Service
@Transactional
public class ImGroupManagerImpl implements ImGroupManager {

    private static final Logger logger = LoggerFactory.getLogger(ImGroupManagerImpl.class);

    @Autowired
    private ImGroupDao imGroupDao;

    @Autowired
    private ImGroupMemberDao imGroupMemberDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Override
    public ImGroup createGroup(ImGroup group) {
        if (StringUtils.isBlank(group.getTopUnit()) || StringUtils.isBlank(group.getGroupName()) ) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "租户代码、群组名称和创建人不能为空");
        }

        // 验证创建人存在性
        UserInfo creatorUser = userInfoDao.getUserByCode(group.getCreator());
        if (creatorUser == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "创建人不存在");
        }
        // 检查群组名称是否重复
        /*if (imGroupDao.isGroupNameExists(groupName, topUnit, null)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组名称已存在");
        } */
        Date now = new Date();
        group.setCreateTime(now);
        group.setLastUpdateTime(now);

        imGroupDao.saveGroup(group);

        // 将创建人自动加入群组
        addGroupMember(group.getGroupId(), group.getCreator(), group.getCreator(), "O");

        return group;
    }

    @Override
    public void updateGroup(ImGroup group) {
        if (group == null || StringUtils.isBlank(group.getGroupId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组信息不能为空");
        }

        ImGroup existingGroup = imGroupDao.getGroupById(group.getGroupId());
        if (existingGroup == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组不存在");
        }

        // 检查群组名称是否重复（排除自己）
        if (StringUtils.isNotBlank(group.getGroupName()) &&
            !group.getGroupName().equals(existingGroup.getGroupName()) &&
            imGroupDao.isGroupNameExists(group.getGroupName(), existingGroup.getTopUnit(), group.getGroupId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组名称已存在");
        }

        group.setLastUpdateTime(new Date());
        imGroupDao.updateGroup(group);
    }

    @Override
    public void deleteGroup(String groupId, String operator) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(operator)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组ID和操作人不能为空");
        }

        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组不存在");
        }

        // 工作组群不能删除
        if ("W".equals(group.getGroupType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作组群不能删除");
        }
        imGroupMemberDao.getGroupMember(groupId, operator);
        // 只有创建人可以删除群组
        if (!operator.equals(group.getCreator())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "只有群主可以删除群组");
        }

        // 先删除所有群成员
        imGroupMemberDao.removeAllGroupMembers(groupId);
        // 再删除群组
        imGroupDao.deleteGroup(groupId);
    }

    @Override
    public ImGroupMember addGroupMember(String groupId, String userCode, String operator, String roleCode) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组ID和用户代码不能为空");
        }

        // 验证群组存在性
        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组不存在");
        }

        // 验证用户存在性
        UserInfo user = userInfoDao.getUserByCode(userCode);
        if (user == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户不存在");
        }

        // 检查是否已经是群成员
        if (imGroupMemberDao.isGroupMember(groupId, userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户已经是群成员");
        }

        if(!StringUtils.equalsAny(roleCode, "O", "M", "U")){
            roleCode = "U";
        }

        ImGroupMember member = new ImGroupMember();
        member.setGroupId(groupId);
        member.setUserCode(userCode);
        member.setRoleCode(roleCode);
        member.setJoinTime(new Date());

        imGroupMemberDao.addGroupMember(member);
        return member;
    }

    @Override
    public List<ImGroupMember> addGroupMembers(String groupId, List<String> userCodes, String operator) {
        if (StringUtils.isBlank(groupId) || userCodes == null || userCodes.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组ID和用户列表不能为空");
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组ID、用户代码和操作人不能为空");
        }

        ImGroup group = imGroupDao.getGroupById(groupId);
        if (group == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群组不存在");
        }

        // 工作组群不能退出
        if ("W".equals(group.getGroupType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工作组群不能退出");
        }

        // 检查是否是群成员
        if (!imGroupMemberDao.isGroupMember(groupId, userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户不是群成员");
        }

        // 群主不能被移除（除非是自己退群且群里只剩自己）
        if (userCode.equals(group.getCreator()) && !operator.equals(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不能移除群主");
        }

        // 只有群主可以移除其他成员，或者用户自己退出
        if (!operator.equals(group.getCreator()) && !operator.equals(userCode)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "只有群主可以移除群成员，或者用户自己退出群组");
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "群成员信息不能为空");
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
    public List<ImGroupMember> listGroupMembers(String groupId, PageDesc pageDesc) {
        if (StringUtils.isBlank(groupId)) {
            return new ArrayList<>();
        }
        return imGroupMemberDao.listGroupMembers(groupId, pageDesc);
    }

    @Override
    public List<ImGroup> listUserGroups(String userCode, String topUnit, PageDesc pageDesc) {
        if (StringUtils.isBlank(userCode) || StringUtils.isBlank(topUnit)) {
            return new ArrayList<>();
        }
        return imGroupDao.listGroupsByUser(userCode, topUnit, pageDesc);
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
        return imGroupMemberDao.isGroupMember(groupId, userCode);
    }

    @Override
    public boolean isGroupAdmin(String groupId, String userCode) {
        if (StringUtils.isBlank(groupId) || StringUtils.isBlank(userCode)) {
            return false;
        }
        ImGroupMember groupMember = imGroupMemberDao.getGroupMember(groupId, userCode);
        return groupMember != null && StringUtils.equalsAny(groupMember.getRoleCode(), "M", "O");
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
