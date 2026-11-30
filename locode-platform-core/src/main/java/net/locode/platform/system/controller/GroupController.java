package net.locode.platform.system.controller;

import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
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

    @GetMapping(value = "/{groupId}")
    @Operation(summary = "查询工作组成员")
    @WrapUpResponseBody
    public PageQueryResult<WorkGroup> listMembers(@PathVariable String groupId,
                                                  HttpServletRequest request, PageDesc pageDesc) {
        List<WorkGroup> members = workGroupManager.listAccessibleMembers(
                groupId, SessionDataUtils.assertGetSessionUser(request), pageDesc);
        if(members==null || members.isEmpty()) {
            return PageQueryResult.createResult(members, pageDesc);
        }
        String topUnit = members.get(0).getTopUnit();
        return PageQueryResult.createResultMapDict(topUnit, members, pageDesc);
    }

    @PostMapping
    @Operation(summary = "新增工作组成员")
    @WrapUpResponseBody
    @RecordOperationLog(content = "添加工作组成员：{workGroup.userCode}", module = "workGroup", method = "addMember", topUnit = "workGroup.topUnit")
    public WorkGroup createGroupMember(@RequestBody WorkGroup workGroup, HttpServletRequest request) {
        return workGroupManager.createGroupMember(workGroup, SessionDataUtils.assertGetSessionUser(request));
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
        workGroupManager.updateGroupMember(workGroup, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/handover")
    @Operation(summary = "转移项目组组长/项目经理")
    @WrapUpResponseBody
    @RecordOperationLog(content = "转移工作组组长：{workGroup.userCode}", module = "workGroup", method = "handover", topUnit = "workGroup.topUnit")
    public void leaderHandOver(@RequestBody WorkGroup workGroup, HttpServletRequest request) {
        workGroupManager.leaderHandOver(workGroup, SessionDataUtils.assertGetSessionUser(request));
    }

    /*
     * 删除单个  项目库授权信息
     */
    @DeleteMapping(value = "/{groupId}/{userCode}")
    @Operation(summary = "删除单个工作组成员")
    @WrapUpResponseBody
    public void deleteGroupMember(@PathVariable String groupId, @PathVariable String userCode,
                                  HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        WorkGroup workGroup = workGroupManager.deleteGroupMember(groupId, userCode, currentUser);
        OperationLogCenter.log(OperationLog.create()
            .module("workGroup").method("removeMember")
            .user(currentUser.getUserCode())
            .topUnit(workGroup.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("移除工作组成员：" + userCode));
    }

}
