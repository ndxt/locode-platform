package net.locode.platform.page.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.service.PageMetaManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

@Controller
@RequestMapping("/page/meta")
@Tag(name = "应用运行页面目录")
public class PageMetaController extends BaseController {
    @Autowired
    private PageMetaManager pageMetaManager;

    @GetMapping("/entries")
    @WrapUpResponseBody
    @CertificateFilter
    @Operation(summary = "获取当前应用的已发布页面摘要，供业务助手发现页面")
    public JSONObject listEntries(@RequestParam String applicationId,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int pageNo,
            @RequestParam(defaultValue = "50") int pageSize,
            HttpServletRequest request, HttpServletResponse response) {
        SessionDataUtils.assertGetSessionUserCode(request);
        response.setHeader("Cache-Control", "private, no-store");
        return pageMetaManager.listEntries(applicationId, keyword, pageNo, pageSize);
    }

    @GetMapping("/entries/{pageId}")
    @WrapUpResponseBody
    @CertificateFilter
    @Operation(summary = "获取已发布页面的用途、参数契约和发布摘要")
    public JSONObject getEntry(@PathVariable String pageId, @RequestParam String applicationId,
            HttpServletRequest request, HttpServletResponse response) {
        SessionDataUtils.assertGetSessionUserCode(request);
        response.setHeader("Cache-Control", "private, no-store");
        return pageMetaManager.getEntry(applicationId, pageId);
    }
}
