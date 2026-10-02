package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dto.GitConfigUpdateRequest;
import net.locode.platform.application.dto.GitConfigView;
import net.locode.platform.application.dto.GitConnectionTestResult;
import net.locode.platform.application.service.GitConfigManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Tag(name = "项目Git版本管理", description = "HTTP Token配置与只读连接诊断")
@Controller
@RequestMapping("/app/git")
public class GitVersionController extends BaseController {
    @Autowired
    private GitConfigManager gitConfigManager;

    @Operation(summary = "读取项目Git配置", description = "只返回公开配置与凭据状态")
    @GetMapping("/{applicationId}/config")
    @WrapUpResponseBody
    public GitConfigView getConfig(@PathVariable String applicationId, HttpServletRequest request) {
        return gitConfigManager.getGitConfig(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "保存项目Git配置", description = "独立配置修订校验及明确的凭据保留、替换或删除")
    @PutMapping("/{applicationId}/config")
    @WrapUpResponseBody
    public GitConfigView updateConfig(@PathVariable String applicationId, @RequestBody JSONObject body,
                                     HttpServletRequest request) {
        return gitConfigManager.updateGitConfig(applicationId, GitConfigUpdateRequest.fromJson(body),
                SessionDataUtils.assertGetSessionUser(request));
    }

    @Operation(summary = "测试项目Git读取连接", description = "ls-remote只读验证，不创建提交或标签，不验证写入权限")
    @PostMapping("/{applicationId}/connection-tests")
    @WrapUpResponseBody
    public GitConnectionTestResult testConnection(@PathVariable String applicationId,
            @RequestBody(required = false) JSONObject unexpectedBody, HttpServletRequest request) {
        if (unexpectedBody != null) throw GitConfigValidator.error("invalid_request");
        return gitConfigManager.testGitConnection(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }
}
