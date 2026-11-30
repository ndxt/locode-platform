package net.locode.platform.specialty.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONException;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.specialty.service.SpecialtyAccessPolicy;
import net.locode.platform.specialty.service.SpecialtyManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;

import java.io.IOException;

@Controller
@Tag(name = "领域中心", description = "全局知识浏览、候选维护与发行")
@RequestMapping("/specialty")
public class SpecialtyController extends BaseController {
    private static final int MAX_INPUT_BYTES = 1024 * 1024;

    @Autowired
    private SpecialtyManager specialtyManager;
    @Autowired
    private SpecialtyAccessPolicy accessPolicy;

    @GetMapping("/capabilities")
    @Operation(summary = "读取当前身份可用的领域知识操作")
    @WrapUpResponseBody
    public JSONObject getCapabilities(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        return specialtyManager.execute("capabilities", new JSONObject(), accessPolicy.resolve(request));
    }

    @PostMapping(value = "/{action:(?!capabilities$)[a-z_]+}", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(summary = "按当前平台会话或具名委托读取、维护领域知识")
    @WrapUpResponseBody
    public JSONObject execute(@PathVariable String action, HttpServletRequest request,
                              HttpServletResponse response) throws IOException {
        response.setHeader("Cache-Control", "no-store");
        byte[] input = request.getInputStream().readNBytes(MAX_INPUT_BYTES + 1);
        if (input.length > MAX_INPUT_BYTES) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.specialty.request.size"));
        }
        JSONObject body;
        try {
            body = JSON.parseObject(input);
        } catch (JSONException e) {
            body = null;
        }
        if (body == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.specialty.request.object"));
        }
        return specialtyManager.execute(action, body, accessPolicy.resolve(request));
    }
}
