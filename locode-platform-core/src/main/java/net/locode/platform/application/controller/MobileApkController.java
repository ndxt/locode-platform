package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.MobileApkInfo;
import net.locode.platform.application.service.MobileApkManager;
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

    /**
     * 1. 获取移动端APP安装包列表
     */
    @Operation(summary = "获取安装包列表", description = "根据应用ID获取移动端APP安装包列表")
    @GetMapping("/list/{topUnit}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listByApplicationId(
            @Parameter(description = "租户ID", required = true) @PathVariable String topUnit,
            @Parameter(description = "Apk类别", required = true) String apkType,
            PageDesc pageDesc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(topUnit, currentUser.getUserCode());
        JSONArray apkList = mobileApkManager.listMobileApkByTopUnit(topUnit, apkType, pageDesc);
        return PageQueryResult.createResult(apkList, pageDesc);
    }

    /**
     * 2. 新建一个版本
     */
    @Operation(summary = "新建安装包版本", description = "创建一个新的移动端APP安装包版本")
    @PostMapping
    @WrapUpResponseBody
    public MobileApkInfo createApkInfo(
            @Parameter(description = "安装包信息") @RequestBody MobileApkInfo apkInfo,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(apkInfo.getTopUnit(),
                apkInfo.getApplicationId(), currentUser.getUserCode());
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.apk_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(apkInfo.getTopUnit(),
                apkInfo.getApplicationId(), currentUser.getUserCode());
        mobileApkManager.deleteApkInfo(apkId);
        return ResponseData.makeSuccessResponse();
    }
}
