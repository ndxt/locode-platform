package net.locode.platform.system.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;

import java.util.List;

public interface WorkGroupManager {
    WorkGroup getMember(String groupId, String userCode);

    WorkGroup createGroupMember(WorkGroup workGroup, UserInfo currentUser);

    void updateGroupMember(WorkGroup workGroup, UserInfo currentUser);

    void leaderHandOver(WorkGroup workGroup, UserInfo currentUser);

    WorkGroup deleteGroupMember(String groupId, String userCode, UserInfo currentUser);

    List<WorkGroup> listAccessibleMembers(String groupId, UserInfo currentUser, PageDesc pageDesc);

    List<WorkGroup> listMembersByRole(String groupId, String role);
}
