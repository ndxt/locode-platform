package net.locode.platform.system.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.WorkGroup;

import java.util.List;

public interface WorkGroupManager {
    WorkGroup getMember(String groupId, String userCode);

    void createGroupMember(WorkGroup workGroup);

    void updateGroupMember(WorkGroup workGroup);

    void leaderHandOver(WorkGroup workGroup, String grantor, String replaceRole);

    void deleteGroupMember(String groupId, String userCode);

    List<WorkGroup> listMembers(String groupId, PageDesc pageDesc);

    List<WorkGroup> listMembersByRole(String groupId, String role);
}
