package net.locode.platform.application.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.CompileProblems;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProblemManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 * 编译问题管理，对应老版本的 Questions
 */
@Tag(name = "应用编译问题", description = "记录应用的编译问题，包括：页面、接口、流程的配置问题")
@Controller
@RequestMapping("/app/problem")
public class ProblemController extends BaseController {

    @Autowired
    private ProblemManager problemManager;

    @Autowired
    private ApplicationManager applicationManager;

    private void checkDeveloperPermission(String applicationId, UserInfo currentUser) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(),
                applicationId, currentUser.getUserCode());
    }

    /**
     * 1. 新建问题
     */
    @Operation(summary = "新建编译问题", description = "创建一个新的编译问题记录")
    @PostMapping
    @WrapUpResponseBody
    public CompileProblems createProblem(
            @Parameter(description = "编译问题信息") @RequestBody CompileProblems problem,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkDeveloperPermission(problem.getApplicationId(), currentUser);
        return problemManager.createProblem(problem);
    }

    /**
     * 2. 根据关联对象查询问题列表
     */
    @Operation(summary = "根据关联对象查询问题列表", description = "根据关联对象ID查询相关的编译问题")
    @GetMapping("/relation/{relationId}")
    @WrapUpResponseBody
    public PageQueryResult<CompileProblems> listByRelationId(
            @Parameter(description = "关联对象ID", required = true) @PathVariable String relationId,
            @Parameter(description = "应用ID", required = true) @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkDeveloperPermission(applicationId, currentUser);
        List<CompileProblems> problems = problemManager.listByRelationId(applicationId, relationId, pageDesc);
        return PageQueryResult.createResult(problems, pageDesc);
    }

    /**
     * 3. 根据应用查询问题列表
     */
    @Operation(summary = "根据应用查询问题列表", description = "根据应用ID查询所有编译问题")
    @GetMapping("/application/{applicationId}")
    @WrapUpResponseBody
    public PageQueryResult<CompileProblems> listByApplicationId(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkDeveloperPermission(applicationId, currentUser);
        List<CompileProblems> problems = problemManager.listByApplicationId(applicationId, pageDesc);
        return PageQueryResult.createResult(problems, pageDesc);
    }

    /**
     * 4. 查询问题详情
     */
    @Operation(summary = "查询问题详情", description = "根据问题ID获取详细信息")
    @GetMapping("/{problemId}")
    @WrapUpResponseBody
    public CompileProblems getProblemById(
            @Parameter(description = "问题ID", required = true) @PathVariable String problemId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        CompileProblems problem = problemManager.getProblemById(problemId);
        if (problem == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.problem_not_found"));
        }
        checkDeveloperPermission(problem.getApplicationId(), currentUser);
        return problem;
    }

    /**
     * 5. 删除某一个对象相关的所有问题
     */
    @Operation(summary = "删除关联对象的所有问题", description = "删除与指定对象相关的所有编译问题")
    @DeleteMapping("/relation/{relationId}")
    @WrapUpResponseBody
    public ResponseData deleteByRelationId(
            @Parameter(description = "关联对象ID", required = true) @PathVariable String relationId,
            @Parameter(description = "应用ID", required = true) @RequestParam String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkDeveloperPermission(applicationId, currentUser);
        problemManager.deleteByRelationId(applicationId, relationId);
        return ResponseData.makeSuccessResponse();
    }
}
