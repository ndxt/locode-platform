package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.im.dto.CreateImGroupRequest;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImGroupMember;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.im.service.ImMessageSender;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "即时通讯群管理", description = "提供即时通讯的REST API，群组管理")
@Controller
@RequestMapping("/im/group")
public class ImGroupController extends BaseController {

    @Autowired
    private ImGroupManager imGroupManager;

    @Autowired
    private ImMessageSender imMessageSender;

    // ===== 群组管理接口 =====

    @Operation(summary = "创建群组")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "group.topUnit")
    @RecordOperationLog(content = "创建群组：{group.groupName}", module = "im", method = "create", topUnit = "group.topUnit")
    public ImGroup createGroup(@RequestBody CreateImGroupRequest group, HttpServletRequest request) {
        if (StringUtils.isBlank(group.getGroupName())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_group_name_required"));
        }
        ImGroup newGroup = new ImGroup();
        newGroup.setTopUnit(group.getTopUnit());
        newGroup.setGroupName(group.getGroupName());
        newGroup.setGroupNotice(group.getGroupNotice());
        newGroup.setCreator(SessionDataUtils.assertGetSessionUserCode(request));
        return imMessageSender.createGroup(newGroup, group.getUserCodes());
    }

    @Operation(summary = "打开或创建机构群")
    @PostMapping("/unit/{unitCode}/open")
    @WrapUpResponseBody
    @CertificateFilter
    public ImGroup openUnitGroup(@PathVariable String unitCode, @RequestBody JSONObject body,
                                 HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        String applicationId = body.get("applicationId") instanceof String value ? value : null;
        return imGroupManager.openUnitGroup(applicationId, unitCode, currentUser);
    }

    @Operation(summary = "更新群组信息")
    @PutMapping("/{groupId}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "group.topUnit")
    @RecordOperationLog(content = "修改群组：{groupId}", module = "im", method = "update", topUnit = "group.topUnit")
    public void updateGroup(@PathVariable String groupId, @RequestBody ImGroup group, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);

        group.setGroupId(groupId);
        group.setLastUpdator(currentUser);
        imGroupManager.updateGroup(group);
    }

    @Operation(summary = "删除群组")
    @DeleteMapping("/{groupId}")
    @WrapUpResponseBody
    @CertificateFilter
    public void deleteGroup(@PathVariable String groupId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        ImGroup group = imGroupManager.getGroupById(groupId);
        OperationLogCenter.log(OperationLog.create()
            .module("im").method("delete")
            .user(currentUser)
            .topUnit(group != null ? group.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除群组：" + groupId));
        imGroupManager.deleteGroup(groupId, currentUser);
    }

    @Operation(summary = "获取群组信息")
    @GetMapping("/{groupId}")
    @WrapUpResponseBody
    @CertificateFilter
    public ImGroup getGroup(@PathVariable String groupId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        // 验证是否是群成员
        if (!imGroupManager.isGroupMember(groupId, currentUser)) {
           throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_not_member_view_group"));
        }
        return imGroupManager.getGroupById(groupId);
    }

    @Operation(summary = "获取我加入的群组列表", description = "工作组按当前账号参与的有效项目查询，普通群和机构群须指定租户")
    @GetMapping("/my")
    @WrapUpResponseBody
    @CertificateFilter
    public List<ImGroup> listMyGroups(@RequestParam(required = false) String topUnit,
                                      @RequestParam String groupType, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        return imGroupManager.listUserGroups(groupType, topUnit, currentUser);
    }

    @Operation(summary = "搜索群组")
    @GetMapping("/search")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<ImGroup> searchGroups(@RequestParam String topUnit, @RequestParam String groupName,
                                                 PageDesc pageDesc) {
        List<ImGroup> groups = imGroupManager.searchGroups(groupName, topUnit, pageDesc);
        return PageQueryResult.createResult(groups, pageDesc);
    }

    // ===== 群成员管理接口 =====
    @Operation(summary = "添加群成员")
    @PostMapping("/{groupId}/members")
    @WrapUpResponseBody
    @CertificateFilter
    public ImGroupMember addGroupMember(@PathVariable String groupId, @RequestBody JSONObject requestBody,
                                       HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        String userCode = requestBody.getString("userCode");
        String groupAlias = requestBody.getString("groupAlias");
        ImGroupMember result = imGroupManager.addGroupMember(groupId, userCode, currentUser, groupAlias);
        ImGroup group = imGroupManager.getGroupById(groupId);
        OperationLogCenter.log(OperationLog.create()
            .module("im").method("addMember")
            .user(currentUser)
            .topUnit(group != null ? group.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("添加群成员：" + groupId));
        return result;
    }

    @Operation(summary = "批量添加群成员")
    @PostMapping("/{groupId}/members/batch")
    @WrapUpResponseBody
    @CertificateFilter
    public List<ImGroupMember> addGroupMembers(@PathVariable String groupId, @RequestBody JSONObject requestBody,
                                              HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        List<String> userCodes = requestBody.getList("userCodes", String.class);
        return imGroupManager.addGroupMembers(groupId, userCodes, currentUser);
    }

    @Operation(summary = "设置普通群成员角色")
    @PutMapping("/{groupId}/members/{userCode}/role")
    @WrapUpResponseBody
    @CertificateFilter
    public ImGroupMember updateGroupMemberRole(@PathVariable String groupId, @PathVariable String userCode,
                                               @RequestBody JSONObject body, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        String roleCode = body.get("roleCode") instanceof String value ? value : null;
        return imGroupManager.updateGroupMemberRole(groupId, userCode, currentUser, roleCode);
    }

    @Operation(summary = "移除群成员")
    @DeleteMapping("/{groupId}/members/{userCode}")
    @WrapUpResponseBody
    @CertificateFilter
    public void removeGroupMember(@PathVariable String groupId, @PathVariable String userCode,
                                  HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        ImGroup group = imGroupManager.getGroupById(groupId);
        OperationLogCenter.log(OperationLog.create()
            .module("im").method("removeMember")
            .user(currentUser)
            .topUnit(group != null ? group.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("移除群成员：" + userCode + "，群组：" + groupId));
        imGroupManager.removeGroupMember(groupId, userCode, currentUser);
    }

    @Operation(summary = "退出群组")
    @PostMapping("/{groupId}/leave")
    @WrapUpResponseBody
    @CertificateFilter
    public void leaveGroup(@PathVariable String groupId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        imGroupManager.leaveGroup(groupId, currentUser);
    }

    @Operation(summary = "获取群成员列表")
    @GetMapping("/{groupId}/members")
    @WrapUpResponseBody
    @CertificateFilter
    public List<ImGroupMember> listGroupMembers(@PathVariable String groupId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        // 验证是否是群成员
        if (!imGroupManager.isGroupMember(groupId, currentUser)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_not_member_view_list"));
        }
        return imGroupManager.listGroupMembers(groupId);
    }
}
