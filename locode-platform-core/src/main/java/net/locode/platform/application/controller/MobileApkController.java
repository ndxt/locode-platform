package net.locode.platform.application.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.MobileApkInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.MobileApkManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 * 移动端APP维护接口，对应来版本的AppInfoController
 */
@Tag(name = "移动端APP安装包维护", description = "移动端APP安装包维护")
@Controller
@RequestMapping("/app/apk")
public class MobileApkController extends BaseController {

    @Autowired
    private MobileApkManager mobileApkManager;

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
     * 1. 获取移动端APP安装包列表
     */
    @Operation(summary = "获取安装包列表", description = "根据应用ID获取移动端APP安装包列表")
    @GetMapping("/list/{applicationId}")
    @WrapUpResponseBody
    public PageQueryResult<MobileApkInfo> listByApplicationId(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkDeveloperPermission(applicationId, currentUser);
        List<MobileApkInfo> apkList = mobileApkManager.listByApplicationId(applicationId, pageDesc);
        return PageQueryResult.createResult(apkList, pageDesc);
    }

    /**
     * 2. 新建一个版本
     */
    @Operation(summary = "新建安装包版本", description = "创建一个新的移动端APP安装包版本")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "apkInfo.topUnit", projectId = "apkInfo.applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public MobileApkInfo createApkInfo(
            @Parameter(description = "安装包信息") @RequestBody MobileApkInfo apkInfo,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        apkInfo.setCreator(currentUser.getUserCode());
        return mobileApkManager.createApkInfo(apkInfo);
    }

    /**
     * 3. 删除一个版本
     */
    @Operation(summary = "删除安装包版本", description = "删除指定的移动端APP安装包版本")
    @DeleteMapping("/{apkId}")
    @WrapUpResponseBody
    public ResponseData deleteApkInfo(
            @Parameter(description = "安装包ID", required = true) @PathVariable String apkId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        MobileApkInfo apkInfo = mobileApkManager.getApkInfoById(apkId);
        if (apkInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.apk_not_found"));
        }
        checkDeveloperPermission(apkInfo.getApplicationId(), currentUser);
        mobileApkManager.deleteApkInfo(apkId);
        return ResponseData.makeSuccessResponse();
    }
}
