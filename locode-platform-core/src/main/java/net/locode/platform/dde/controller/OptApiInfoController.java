package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONArray;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.controller.ResourceBaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Set;

@Tag(name = "接口管理", description = "接口的新建、维护、发布、模版创建")
@Controller
@RequestMapping("/dde/info")
public class OptApiInfoController extends ResourceBaseController {

    @Autowired
    private OptApiInfoManager optApiInfoManager;

    @Operation(summary = "获取租户api接口树，用于全局角色定义")
    @GetMapping("/apiTree/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    public JSONArray listTopUntOptApiTrees(
            @Parameter(description = "租户ID", required = true) @PathVariable String topUnit) {
        return optApiInfoManager.listTopUntOptApiTrees(topUnit);
    }

    @Operation(summary = "新增API草稿", description = "创建新的API草稿")
    @PostMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "optApiDraft.topUnit", projectId = "optApiDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public OptApiDraft createOptApiDraft(
            @Parameter(description = "API草稿信息", required = true) @RequestBody OptApiDraft optApiDraft,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        optApiDraft.setCreator(currentUser.getUserCode());
        optApiDraft.setLastUpdator(currentUser.getUserCode());
        return optApiInfoManager.createOptApiDraft(optApiDraft);
    }

    @Operation(summary = "修改API草稿", description = "更新已有的API草稿")
    @PutMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "optApiDraft.topUnit", projectId = "optApiDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public OptApiDraft updateOptApiDraft(
            @Parameter(description = "API草稿信息", required = true) @RequestBody OptApiDraft optApiDraft,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        optApiDraft.setLastUpdator(currentUser.getUserCode());
        return optApiInfoManager.updateOptApiDraft(optApiDraft);
    }

    @Operation(summary = "发布API草稿", description = "将草稿发布为正式API")
    @PostMapping("/publish/{optApiId}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", projectId = "applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public OptApiInfo publishOptApiDraft(
            @Parameter(description = "API草稿ID", required = true) @PathVariable String optApiId,
            @Parameter(description = "租户ID", required = true) @RequestParam String topUnit,
            @Parameter(description = "应用ID", required = true) @RequestParam String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return optApiInfoManager.publishOptApiDraft(optApiId, currentUser.getUserCode());
    }

    @Operation(summary = "移动API到回收站", description = "将API草稿和已发布信息移动到回收站")
    @PostMapping("/recycle/{optApiId}")
    @WrapUpResponseBody
    public void moveOptApiToRecycleBin(
            @Parameter(description = "API ID", required = true) @PathVariable String optApiId,
            HttpServletRequest  request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(optApiId);
        SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                optApiDraft.getApplicationId(), currentUser.getUserCode());

        optApiInfoManager.moveToRecycleBin(optApiId);
    }

    @Operation(summary = "从回收站恢复API", description = "从回收站恢复API草稿和已发布信息")
    @PostMapping("/recover/{optApiId}")
    @WrapUpResponseBody
    public void recoverOptApiFromRecycleBin(
            @Parameter(description = "API ID", required = true) @PathVariable String optApiId,
            HttpServletRequest  request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(optApiId);
        SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                optApiDraft.getApplicationId(), currentUser.getUserCode());

        optApiInfoManager.recoverFromRecycleBin(optApiId);
    }

    @Operation(summary = "从回收站删除API", description = "永久删除回收站中的API")
    @DeleteMapping("/recycle/{optApiId}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", projectId = "applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public void deleteOptApiFromRecycleBin(
            @Parameter(description = "API ID", required = true) @PathVariable String optApiId,
            HttpServletRequest  request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(optApiId);
        SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                optApiDraft.getApplicationId(), currentUser.getUserCode());

        optApiInfoManager.deleteFromRecycleBin(optApiDraft.getApplicationId(), optApiId);
    }
}
