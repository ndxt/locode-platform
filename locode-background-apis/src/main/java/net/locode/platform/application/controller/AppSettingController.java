package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSONArray;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

/**
 * @author codefan@sina.com
 * 用户针对 某个应用的设置信息，保存在服务端
 */

@Tag(name = "应用设置接口", description = "用户可以在服务端存储针对这应用的设置信息，设置信息有一个json保存内容由客户端定义")
@Controller
@RequestMapping("/app/setting")
public class AppSettingController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

    @Operation(summary = "获取当前用户应用设置信息", description = "获取当前用户应用设置信息")
    @RequestMapping(value = "/{appId}", method = RequestMethod.GET)
    @WrapUpResponseBody
    public JSONArray currentAppSetting(@PathVariable String appId, HttpServletRequest request) {

        return null;
    }
}
