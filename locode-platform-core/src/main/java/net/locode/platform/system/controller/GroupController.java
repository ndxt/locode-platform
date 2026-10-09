package net.locode.platform.system.controller;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.certification.GroupRole;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 * 用户组管理接口， 对应用户表 f_work_group
 * 用户 租户管理员（资源管理员、组织管理员）、项目开发组的成员管理
 */
@Tag(name = "用户组管理接口", description = "新建用户组，给用户组添加成员")
@Controller
@RequestMapping("/sys/group")
public class GroupController extends BaseController {

    @Autowired
    private WorkGroupManager workGroupManager;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @GetMapping(value = "/{groupId}")
    @Operation(summary = "查询工作组成员")
    @WrapUpResponseBody
    public PageQueryResult<WorkGroup> listMembers(@PathVariable String groupId,
                                                  HttpServletRequest request, PageDesc pageDesc) {
        List<WorkGroup> members = workGroupManager.listMembers(groupId, pageDesc);
        if(members==null || members.isEmpty()) {
            return PageQueryResult.createResult(members, pageDesc);
        }
        String topUnit = members.get(0).getTopUnit();
        SecurityMetadata.assertTenantUser(topUnit, SessionDataUtils.getSessionUserCode(request));
        return PageQueryResult.createResultMapDict(topUnit, members, pageDesc);
    }

    private boolean checkUserCanManageGroup(UserInfo userInfo, String topUnit, String groupId) {
        String userCode = userInfo.getUserCode();
        FileLibraryInfo library = fileLibraryManager.getFileLibraryInfoById(groupId);
        boolean standaloneLibrary = fileLibraryManager.isStandaloneFileLibrary(library);
        // Library ownership is not an additional grant of workgroup administration.
        if (standaloneLibrary) {
            if (StringUtils.isBlank(topUnit)
                    || !Strings.CS.equals(topUnit, library.getTopUnit())
                    || !fileLibraryManager.checkWebManageLibraryPower(userInfo, library)) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        I18nSupport.getMessage("error.403.permission_denied"));
            }
        }
        GroupRole roleAndParams = SecurityMetadata.getUserGroupRole(
                topUnit, userCode, groupId);
        if(roleAndParams==null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.not_workgroup_member"));
        }
        if(Strings.CS.equalsAny( roleAndParams.getRoleCode(),
                ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER,
                ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP,
                ConstValueRepo.GROUP_ROLE_TENANT_OWNER,
                ConstValueRepo.GROUP_ROLE_TENANT_ADMIN) ) {
            return standaloneLibrary;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.permission_denied"));
    }

    private void checkLibraryGroupMember(WorkGroup workGroup) {
        // Isolated library membership grants file access, not project development roles.
        if (!ConstValueRepo.GROUP_ROLE_PROJECT_MEMBER.equals(workGroup.getRoleCode())
                || StringUtils.isNotBlank(workGroup.getAuthParams())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.permission_denied"));
        }
        SecurityMetadata.assertTenantUser(workGroup.getTopUnit(), workGroup.getUserCode());
        WorkGroup existing = workGroupManager.getMember(workGroup.getGroupId(), workGroup.getUserCode());
        if (existing != null && !Strings.CS.equals(existing.getTopUnit(), workGroup.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.permission_denied"));
        }
    }

    @PostMapping
    @Operation(summary = "新增工作组成员")
    @WrapUpResponseBody
    @RecordOperationLog(content = "添加工作组成员：{workGroup.userCode}", module = "workGroup", method = "addMember", topUnit = "workGroup.topUnit")
    public WorkGroup createGroupMember(@RequestBody WorkGroup workGroup, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        if (checkUserCanManageGroup(currentUser, workGroup.getTopUnit(), workGroup.getGroupId())) {
            checkLibraryGroupMember(workGroup);
        }
        workGroup.setCreator(currentUser.getUserCode());
        workGroup.setCreateTime(DatetimeOpt.currentUtilDate());
        workGroupManager.createGroupMember(workGroup);
        return workGroup;
    }

    /**
     * 更新 项目库授权信息
     * @param workGroup {@link WorkGroup}
     */
    @PutMapping
    @Operation(summary =  "更新单个工作组成员")
    @WrapUpResponseBody
    @RecordOperationLog(content = "修改工作组成员：{workGroup.userCode}", module = "workGroup", method = "update", topUnit = "workGroup.topUnit")
    public void updateGroupMember(@RequestBody WorkGroup workGroup, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        if (checkUserCanManageGroup(currentUser, workGroup.getTopUnit(), workGroup.getGroupId())) {
            checkLibraryGroupMember(workGroup);
        }
        workGroupManager.updateGroupMember(workGroup);
    }

    @PostMapping("/handover")
    @Operation(summary = "转移项目组组长/项目经理")
    @WrapUpResponseBody
    @RecordOperationLog(content = "转移工作组组长：{workGroup.userCode}", module = "workGroup", method = "handover", topUnit = "workGroup.topUnit")
    public void leaderHandOver(@RequestBody WorkGroup workGroup, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        if (fileLibraryManager.isStandaloneFileLibrary(
                fileLibraryManager.getFileLibraryInfoById(workGroup.getGroupId()))) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.permission_denied"));
        }
        String roleCode = SecurityMetadata.getUserGroupRoleCode(
                workGroup.getTopUnit(), currentUser.getUserCode(), workGroup.getGroupId());

        if(!ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER.equals(roleCode)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.not_workgroup_leader"));
        }
        workGroup.setRoleCode(ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER);
        workGroup.setCreator(currentUser.getUserCode());
        // 业务逻辑写入到 service 层
        workGroupManager.leaderHandOver(workGroup, currentUser.getUserCode(),
                ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP);
    }

    /*
     * 删除单个  项目库授权信息
     */
    @DeleteMapping(value = "/{groupId}/{userCode}")
    @Operation(summary = "删除单个工作组成员")
    @WrapUpResponseBody
    public void deleteGroupMember(@PathVariable String groupId, @PathVariable String userCode,
                                  HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.getSessionUser(request);
        WorkGroup workGroup = workGroupManager.getMember(groupId, userCode);
        if(workGroup == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.404.not_found"));
        }
        checkUserCanManageGroup(currentUser, workGroup.getTopUnit(), groupId);
        workGroupManager.deleteGroupMember(groupId, userCode);
        OperationLogCenter.log(OperationLog.create()
            .module("workGroup").method("removeMember")
            .user(currentUser.getUserCode())
            .topUnit(workGroup.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("移除工作组成员：" + userCode));
    }

}
