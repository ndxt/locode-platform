package net.locode.platform.system.controller;

import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.system.po.WorkGroup;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 * 用户组管理接口， 对应用户表 f_work_group
 * 用户 租户管理员（资源管理员、组织管理员）、项目开发组的成员管理
 */
@Tag(name = "用户组管理接口", description = "新建用户组，给用户组添加成员")
@Controller
@RequestMapping("/group")
public class GroupController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    @GetMapping(value = "/{groupId}")
    @Operation(summary = "查询工作组成员")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public PageQueryResult<WorkGroup> listMembers(String groupId, String topUnit,
                                                  HttpServletRequest request, PageDesc pageDesc) {
        return null;
    }

}
