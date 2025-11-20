package net.locode.platform.system.controller;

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
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserSettingManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 * 用户针对 某个应用的设置信息，保存在服务端
 */

@Tag(name = "应用设置接口", description = "用户可以在服务端存储针对这应用的设置信息，设置信息有一个json保存内容由客户端定义")
@Controller
@RequestMapping("/user/setting")
public class UserSettingController extends BaseController {


    @Autowired
    private UserSettingManager userSettingManager;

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
    @RequestMapping(value = "/{applicationId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public JSONObject currentAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String applicationId,
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userSettingManager.getUserAppSetUp(userInfo.getUserCode(), applicationId);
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
    @RequestMapping(value = "/{applicationId}", method = RequestMethod.POST)
    @WrapUpResponseBody
    public void updateAppSetting(
        @Parameter(description = "应用ID，标识具体的应用系统", required = true, example = "app001")
        @PathVariable String applicationId,
        @Parameter(description = "用户设置信息，JSON格式的配置数据", required = true,
            content = @Content(mediaType = "application/json",
                examples = @ExampleObject(value = "{\"theme\":\"light\",\"language\":\"en-US\",\"notifications\":false,\"pageSize\":20}")))
        @RequestBody JSONObject userSetUp,
        HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        userSettingManager.saveUserAppSetUp(userInfo.getUserCode(), applicationId, userSetUp);
    }


    //-----------------------------绑定相关接口------------------------------------------------------------------

    @Operation(summary = "绑定设备|客户端", description = "将用户与指定设备进行绑定，支持PC、手机等设备类型")
    @PostMapping(value = "/bindClient")
    @WrapUpResponseBody
    @CertificateFilter
    public void bindClient(
            @Parameter(description = "设备类型，如PC、CP(手机)等", required = true, example = "PC")
            @RequestParam String deviceType,
            @Parameter(description = "设备ID或设备串号", required = true, example = "device001")
            @RequestParam String deviceId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        userSettingManager.bindClient(userInfo.getUserCode(), deviceType, deviceId);
    }

    @Operation(summary = "解绑设备|客户端", description = "解除用户与指定设备的绑定关系")
    @PostMapping(value = "/unbindClient")
    @WrapUpResponseBody
    @CertificateFilter
    public void unbindClient(
            @Parameter(description = "设备类型，如PC、CP(手机)等", required = true, example = "PC")
            @RequestParam String deviceType,
            @Parameter(description = "设备ID或设备串号", required = true, example = "device001")
            @RequestParam String deviceId,
            HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        userSettingManager.unbindClient(userInfo.getUserCode(), deviceType, deviceId);
    }


    @Operation(summary = "获取用户绑定信息", description = "获取当前用户的所有绑定信息，包括设备和第三方账号")
    @GetMapping(value = "/bindInfos")
    @WrapUpResponseBody
    @CertificateFilter
    public List<UserBindInfo> getUserBindInfos(HttpServletRequest request) {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        return userSettingManager.getUserBindInfos(userInfo.getUserCode());
    }
}
