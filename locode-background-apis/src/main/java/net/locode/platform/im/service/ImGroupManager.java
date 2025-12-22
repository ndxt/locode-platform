package net.locode.platform.im.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImGroupMember;

import java.util.List;

public interface ImGroupManager {

    /**
     * 创建群组
     * @param group 工作组
     * @return 群组对象
     */
    ImGroup createGroup(ImGroup group);

    /**
     * 更新群组信息
     * @param group 群组对象
     */
    void updateGroup(ImGroup group);

    /**
     * 删除群组（只有创建人可以删除普通群，工作组群不可删除）
     * @param groupId 群组ID
     * @param operator 操作人
     */
    void deleteGroup(String groupId, String operator);

    /**
     * 添加群成员
     * @param groupId 群组ID
     * @param userCode 用户代码
     * @param operator 操作人
     * @param roleCode 角色代码 O M U
     * @return 群成员对象
     */
    ImGroupMember addGroupMember(String groupId, String userCode, String operator, String roleCode);

    /**
     * 批量添加群成员
     * @param groupId 群组ID
     * @param userCodes 用户代码列表
     * @param operator 操作人
     * @return 添加成功的群成员列表
     */
    List<ImGroupMember> addGroupMembers(String groupId, List<String> userCodes, String operator);

    /**
     * 移除群成员（群主可以移除其他成员，成员可以退出群组）
     * @param groupId 群组ID
     * @param userCode 用户代码
     * @param operator 操作人
     */
    void removeGroupMember(String groupId, String userCode, String operator);

    /**
     * 用户退出群组
     * @param groupId 群组ID
     * @param userCode 用户代码
     */
    void leaveGroup(String groupId, String userCode);

    /**
     * 更新群成员信息
     * @param groupMember 群成员对象
     */
    void updateGroupMember(ImGroupMember groupMember);

    /**
     * 获取群组信息
     * @param groupId 群组ID
     * @return 群组对象
     */
    ImGroup getGroupById(String groupId);

    /**
     * 获取群成员信息
     * @param groupId 群组ID
     * @param userCode 用户代码
     * @return 群成员对象
     */
    ImGroupMember getGroupMember(String groupId, String userCode);

    /**
     * 获取群成员列表
     * @param groupId 群组ID
     * @param pageDesc 分页信息
     * @return 群成员列表
     */
    List<ImGroupMember> listGroupMembers(String groupId, PageDesc pageDesc);

    /**
     * 获取用户加入的群组列表
     * @param userCode 用户代码
     * @param topUnit 租户代码
     * @param pageDesc 分页信息
     * @return 群组列表
     */
    List<ImGroup> listUserGroups(String userCode, String topUnit, PageDesc pageDesc);


    /**
     * 搜索群组
     * @param groupName 群组名称（模糊搜索）
     * @param topUnit 租户代码
     * @param pageDesc 分页信息
     * @return 群组列表
     */
    List<ImGroup> searchGroups(String groupName, String topUnit, PageDesc pageDesc);

    /**
     * 检查用户是否是群成员
     * @param groupId 群组ID
     * @param userCode 用户代码
     * @return 是否是群成员
     */
    boolean isGroupMember(String groupId, String userCode);

    /**
     * 检查用户是否是群主
     * @param groupId 群组ID
     * @param userCode 用户代码
     * @return 是否是群主
     */
    boolean isGroupAdmin(String groupId, String userCode);

    /**
     * 统计群成员数量
     * @param groupId 群组ID
     * @return 成员数量
     */
    int countGroupMembers(String groupId);

    /**
     * 获取群成员用户代码列表
     * @param groupId 群组ID
     * @return 用户代码列表
     */
    List<String> listGroupMemberUserCodes(String groupId);
}
