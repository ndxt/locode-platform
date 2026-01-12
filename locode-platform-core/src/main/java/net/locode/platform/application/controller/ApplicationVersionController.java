package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationVersionManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "应用版本管理", description = "维护应用的版本，和git关联")
@Controller
@RequestMapping("/app/version")
public class ApplicationVersionController extends BaseController {

    @Autowired
    private ApplicationVersionManager applicationVersionManager;

    @Autowired
    private ApplicationManager applicationManager;

    //TODO: 相关接口
    // 1. 版本管理
    // 2. 新建版本
    // 3. 版本列表
    // 4. 版本删除
    // 5. 恢复版本
    // 6. 版本对比
    // 7. git同步
    // 8. 导出版本 ： 导出向导
    // 9. 导入版本 ： 导入向导

    /**
     * 1. 从开发环境（草稿）创建版本
     * 将应用的所有开发数据导出为JSON文件并提交到Git本地仓库
     */
    @Operation(summary = "从草稿创建版本", description = "将应用的所有开发数据导出为JSON文件并提交到Git本地仓库")
    @PostMapping("/draft")
    @WrapUpResponseBody
    public ResponseData createVersionFromDraft(
            @Parameter(description = "版本信息") @RequestBody ApplicationVersion appVersion,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(appVersion.getApplicationId());
        if (null == applicationInfo) {
            return ResponseData.makeErrorMessage("应用信息不存在");
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), appVersion.getApplicationId(), currentUser.getUserCode());
        JSONObject result = applicationVersionManager.createVersionFromDraft(appVersion);
        return ResponseData.makeResponseData(result);
    }

}
