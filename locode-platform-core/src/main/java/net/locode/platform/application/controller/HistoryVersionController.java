package net.locode.platform.application.controller;

import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.HistoryVersion;
import net.locode.platform.application.service.HistoryManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "历史版本", description = "页面、接口、流程的历史版本，类似于git")
@Controller
@RequestMapping("/app/history")
public class HistoryVersionController extends BaseController {

    @Autowired
    private HistoryManager historyManager;

    @Operation(summary = "保存历史版本", description = "创建新的历史版本记录")
    @PostMapping("/")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "historyVersion.topUnit", projectId = "historyVersion.applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public void saveHistoryVersion(
            @Parameter(description = "历史版本信息", required = true)
            @RequestBody HistoryVersion historyVersion,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        historyVersion.setCreator(currentUser.getUserCode());
        historyManager.saveHistoryVersion(historyVersion);
    }

    @Operation(summary = "更新历史版本", description = "更新历史版本的标签、备注等信息")
    @PutMapping("/")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "historyVersion.topUnit", projectId = "historyVersion.applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public void updateHistoryVersion(
            @Parameter(description = "历史版本信息", required = true)
            @RequestBody HistoryVersion historyVersion) {
        historyManager.updateHistoryVersion(historyVersion);
    }

    @Operation(summary = "删除历史版本", description = "根据版本ID删除历史版本")
    @DeleteMapping("/{versionId}")
    @WrapUpResponseBody
    public void deleteHistoryVersion(
            @Parameter(description = "版本ID", required = true, example = "version123")
            @PathVariable String versionId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        HistoryVersion historyVersion = historyManager.getHistoryVersion(versionId);
        SecurityMetadata.assertAdminOrDeveloper(historyVersion.getTopUnit(),
                historyVersion.getApplicationId(), currentUser.getUserCode());
        historyManager.deleteHistoryVersion(versionId);
    }

    @Operation(summary = "获取历史版本详情", description = "根据版本ID获取历史版本详细信息")
    @GetMapping("/{versionId}")
    @WrapUpResponseBody
    public HistoryVersion getHistoryVersion(
            @Parameter(description = "版本ID", required = true, example = "version123")
            @PathVariable String versionId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        HistoryVersion historyVersion = historyManager.getHistoryVersion(versionId);
        SecurityMetadata.assertAdminOrDeveloper(historyVersion.getTopUnit(),
                historyVersion.getApplicationId(), currentUser.getUserCode());
        return historyVersion;
    }

    @Operation(summary = "查询历史版本列表", description = "根据关联ID查询历史版本列表，支持分页")
    @GetMapping("/list/{relationId}")
    @WrapUpResponseBody
    public PageQueryResult<HistoryVersion> listHistoryVersions(
            @Parameter(description = "关联ID，如页面ID、流程ID等", required = true, example = "page123")
            @PathVariable String relationId,
            PageDesc pageDesc, HttpServletRequest request) {
        List<HistoryVersion> versions = historyManager.listHistoryVersions(relationId, pageDesc);
        if(versions != null && !versions.isEmpty()){ // 判断用户是否有权限
            HistoryVersion historyVersion = versions.get(0);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            SecurityMetadata.assertAdminOrDeveloper(historyVersion.getTopUnit(),
                    historyVersion.getApplicationId(), currentUser.getUserCode());
        }
        return PageQueryResult.createResult(versions, pageDesc);
    }
}
