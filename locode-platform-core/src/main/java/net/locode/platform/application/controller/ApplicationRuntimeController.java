package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.TreeNode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserAuthManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "应用运行", description = "已认证或匿名用户可访问的应用运行信息")
@Controller
@RequestMapping("/app/runtime")
public class ApplicationRuntimeController extends BaseController {
    @Autowired private UserAuthManager userAuthManager;

    @Operation(summary = "读取应用运行菜单", description = "登录用户沿用角色授权；匿名用户仅获得匿名角色模块授权及纯目录祖先")
    @GetMapping("/{applicationId}/menus")
    @WrapUpResponseBody
    public JSONArray runtimeMenus(@PathVariable String applicationId, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.getSessionUser(request);
        return TreeNode.toJSONArray(user == null ? userAuthManager.listAnonymousOptModules(applicationId)
                : userAuthManager.listUserOptModules(user.getUserCode(), applicationId));
    }
}
