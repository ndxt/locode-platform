package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.UserAppManager;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

import java.util.Set;

/**
 * @author codefan@sina.com
 * 用户针对 某个应用的设置信息，保存在服务端
 */

@Tag(name = "应用设置接口", description = "用户可以在服务端存储针对这应用的设置信息，设置信息有一个json保存内容由客户端定义")
@Controller
@RequestMapping("/app/user")
public class UserAppController extends BaseController {


    @Autowired
    private UserAppManager userAppManager;

    @Operation(
        summary = "获取当前用户应用设置信息", 
        description = "根据应用ID获取当前登录用户在该应用下的个人设置信息，设置信息以JSON格式存储"
    )
    @ApiResponses(value = {
        @ApiResponse(responseCode = "200", description = "成功获取用户设置信息",
            content = @Content(mediaType = "application/json", 
                schema = @Schema(implementation = JSONObject.class),
                examples = @ExampleObject(value = "{\"theme\":\"dark\",\"language\":\"zh-CN\",\"notifications\":true}"))),
        @ApiResponse(responseCode = "404", description = "应用不存在"),
        @ApiResponse(responseCode = "403", description = "用户无权限访问该应用")
    })
    @RequestMapping(value = "/setting/{appId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public JSONObject currentAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String appId, 
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userAppManager.getUserAppSetUp(userInfo.getUserCode(), appId);
    }

    @Operation(
        summary = "设置当前用户应用设置信息", 
        description = "保存或更新当前登录用户在指定应用下的个人设置信息，设置信息会覆盖原有数据"
    )
    @ApiResponses(value = {
        @ApiResponse(responseCode = "200", description = "设置保存成功"),
        @ApiResponse(responseCode = "400", description = "请求参数错误"),
        @ApiResponse(responseCode = "403", description = "用户无权限操作该应用设置"),
        @ApiResponse(responseCode = "404", description = "应用不存在")
    })
    @RequestMapping(value = "/setting/{appId}", method = RequestMethod.POST)
    @WrapUpResponseBody
    public void updateAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String appId, 
        @Parameter(description = "用户设置信息，JSON格式的配置数据", required = true,
            content = @Content(mediaType = "application/json",
                examples = @ExampleObject(value = "{\"theme\":\"light\",\"language\":\"en-US\",\"notifications\":false,\"pageSize\":20}")))
        @RequestBody JSONObject userSetUp, 
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        userAppManager.saveUserAppSetUp(userInfo.getUserCode(), appId, userSetUp);
    }

    @Operation(
        summary = "获取当前用户应用接口权限", 
        description = "根据用户角色获取在指定应用下有权限访问的API接口ID集合，用于前端权限控制"
    )
    @ApiResponses(value = {
        @ApiResponse(responseCode = "200", description = "成功获取用户接口权限列表",
            content = @Content(mediaType = "application/json", 
                schema = @Schema(implementation = Set.class),
                examples = @ExampleObject(value = "[\"api001\",\"api002\",\"api003\"]"))),
        @ApiResponse(responseCode = "403", description = "用户无权限访问该应用"),
        @ApiResponse(responseCode = "404", description = "应用不存在或未配置租户信息")
    })
    @RequestMapping(value = "/power/{appId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public Set<String> currentUserOptPowers(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String appId, 
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userAppManager.getUserOptPowers(userInfo.getUserCode(), appId);
    }
}
