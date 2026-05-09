package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.GitVersionService;
import net.locode.platform.application.vo.GitObjectVersion;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Git版本管理", description = "基于Git的对象版本历史管理，替代HistoryVersion")
@Controller
@RequestMapping("/app/git")
public class GitVersionController extends BaseController {

    @Autowired
    private GitVersionService gitVersionService;

    @Operation(summary = "获取对象版本历史", description = "获取页面/接口/流程等对象的Git提交历史列表，不含内容")
    @GetMapping("/history")
    @WrapUpResponseBody
    public List<GitObjectVersion> getHistory(
            GitObjectVersion query,
            @Parameter(description = "最大返回数量，默认50") @RequestParam(defaultValue = "50") int maxCount,
            HttpServletRequest request) throws Exception {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(query.getTopUnit(), query.getApplicationId(), user.getUserCode());
        return gitVersionService.getObjectHistory(query, maxCount);
    }

    @Operation(summary = "获取指定版本内容", description = "获取对象在指定Git提交版本的完整内容")
    @GetMapping("/content")
    @WrapUpResponseBody
    public GitObjectVersion getContent(
            GitObjectVersion query,
            HttpServletRequest request) throws Exception {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(query.getTopUnit(), query.getApplicationId(), user.getUserCode());
        return gitVersionService.getObjectContentAtVersion(query);
    }

    @Operation(summary = "对比两个版本差异", description = "获取对象在两个Git提交版本之间的unified diff格式差异")
    @GetMapping("/diff")
    @WrapUpResponseBody
    public String getDiff(
            GitObjectVersion query,
            @Parameter(description = "旧版本commit SHA", required = true) @RequestParam String commitId1,
            @Parameter(description = "新版本commit SHA", required = true) @RequestParam String commitId2,
            HttpServletRequest request) throws Exception {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(query.getTopUnit(), query.getApplicationId(), user.getUserCode());
        return gitVersionService.diffObjectVersions(query, commitId1, commitId2);
    }

    @Operation(summary = "回滚到指定版本", description = "将对象回滚到指定Git提交版本（前进式回滚，创建新提交）")
    @PostMapping("/rollback")
    @WrapUpResponseBody
    public GitObjectVersion rollback(
            @RequestBody GitObjectVersion query,
            HttpServletRequest request) throws Exception {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(query.getTopUnit(), query.getApplicationId(), user.getUserCode());
        query.setCreator(user.getUserCode());
        GitObjectVersion result = gitVersionService.rollbackObjectToVersion(query);
        OperationLogCenter.log(OperationLog.create()
            .module("gitVersion").method("rollback")
            .user(user.getUserCode())
            .topUnit(query.getTopUnit())
            .application(query.getApplicationId())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("回滚版本：" + query.getObjectType() + "(" + query.getObjectId() + ")"));
        return result;
    }

    @Operation(summary = "手动提交当前版本", description = "将对象当前内容提交到Git（手动保存版本）")
    @PostMapping("/commit")
    @WrapUpResponseBody
    public GitObjectVersion commit(
            @RequestBody GitObjectVersion query,
            HttpServletRequest request) throws Exception {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(query.getTopUnit(), query.getApplicationId(), user.getUserCode());
        query.setCreator(user.getUserCode());
        GitObjectVersion result = gitVersionService.commitObjectVersion(query);
        OperationLogCenter.log(OperationLog.create()
            .module("gitVersion").method("commit")
            .user(user.getUserCode())
            .topUnit(query.getTopUnit())
            .application(query.getApplicationId())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("手动提交版本：" + query.getObjectType() + "(" + query.getObjectId() + ")"));
        return result;
    }
}
