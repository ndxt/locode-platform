package net.locode.platform.template.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.template.service.ApplicationTemplateManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;

@Controller
@Tag(name = "应用模板", description = "应用模板申请、维护、浏览和导入")
@RequestMapping("/app/template")
public class ApplicationTemplateController extends BaseController {
    private static final Map<String, String> INLINE_TYPES = Map.ofEntries(
            Map.entry("md", "text/markdown; charset=UTF-8"), Map.entry("markdown", "text/markdown; charset=UTF-8"),
            Map.entry("txt", "text/plain; charset=UTF-8"), Map.entry("png", "image/png"), Map.entry("jpg", "image/jpeg"),
            Map.entry("jpeg", "image/jpeg"), Map.entry("gif", "image/gif"), Map.entry("webp", "image/webp"),
            Map.entry("avif", "image/avif"));

    @Autowired private ApplicationTemplateManager templates;

    @GetMapping("/access")
    @Operation(summary = "查看模板中心访问能力")
    @WrapUpResponseBody
    public JSONObject access(HttpServletRequest request) {
        return templates.access(SessionDataUtils.getSessionUser(request));
    }

    @GetMapping
    @Operation(summary = "浏览已审核通过的模板")
    @WrapUpResponseBody
    public JSONArray browse(@RequestParam(required = false) String tag) {
        return templates.browse(tag);
    }

    @GetMapping("/import-targets")
    @Operation(summary = "列出所选租户下可导入模板的项目")
    @WrapUpResponseBody
    public JSONArray importTargets(@RequestParam String topUnit, HttpServletRequest request) {
        return templates.importTargets(topUnit, SessionDataUtils.assertGetSessionUser(request));
    }

    @GetMapping("/manage")
    @Operation(summary = "列出待审和已处理模板")
    @WrapUpResponseBody
    public JSONArray manage(HttpServletRequest request) {
        return templates.listManagedTemplates(SessionDataUtils.assertGetSessionUser(request));
    }

    @GetMapping("/{templateId}")
    @Operation(summary = "查看模板信息")
    @WrapUpResponseBody
    public JSONObject detail(@PathVariable String templateId, HttpServletRequest request) {
        return templates.detail(templateId, SessionDataUtils.getSessionUser(request));
    }

    @GetMapping("/{templateId}/info/{*path}")
    @Operation(summary = "读取模板说明文件")
    public ResponseEntity<byte[]> info(@PathVariable String templateId, @PathVariable String path,
                                       HttpServletRequest request) {
        String relative = path.startsWith("/") ? path.substring(1) : path;
        if (relative.isEmpty()) relative = "readme.md";
        try {
            byte[] bytes = templates.readInfo(templateId, relative, SessionDataUtils.getSessionUser(request));
            String name = relative.substring(relative.lastIndexOf('/') + 1);
            int dot = name.lastIndexOf('.');
            String type = dot < 0 ? null : INLINE_TYPES.get(name.substring(dot + 1).toLowerCase(Locale.ROOT));
            if (type != null) return fileResponse(type).body(bytes);
            return fileResponse(MediaType.APPLICATION_OCTET_STREAM_VALUE).header(HttpHeaders.CONTENT_DISPOSITION,
                    ContentDisposition.attachment().filename(name, StandardCharsets.UTF_8).build().toString()).body(bytes);
        } catch (ObjectException unavailable) {
            return ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build();
        }
    }

    @GetMapping("/{templateId}/image")
    @Operation(summary = "读取模板示意图")
    public ResponseEntity<byte[]> cover(@PathVariable String templateId, HttpServletRequest request) {
        try {
            ApplicationTemplateManager.Cover image = templates.readCover(templateId, SessionDataUtils.getSessionUser(request));
            return fileResponse(image.contentType()).body(image.bytes());
        } catch (ObjectException | IOException unavailable) {
            return ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build();
        }
    }

    @GetMapping("/application/{applicationId}")
    @Operation(summary = "查看项目的模板申请或申请条件")
    @WrapUpResponseBody
    public JSONObject application(@PathVariable String applicationId, HttpServletRequest request) {
        return templates.application(applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/application/{applicationId}")
    @Operation(summary = "提交或再次提交模板申请")
    @WrapUpResponseBody
    public JSONObject apply(@PathVariable String applicationId, @RequestBody JSONObject input,
                            HttpServletRequest request) {
        return templates.apply(applicationId, input, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/{templateId}/review")
    @Operation(summary = "审核模板申请")
    @WrapUpResponseBody
    public JSONObject review(@PathVariable String templateId, @RequestBody JSONObject input, HttpServletRequest request) {
        return templates.review(templateId, input, SessionDataUtils.assertGetSessionUser(request));
    }

    @PutMapping("/{templateId}")
    @Operation(summary = "维护模板类别和标签")
    @WrapUpResponseBody
    public JSONObject update(@PathVariable String templateId, @RequestBody JSONObject input, HttpServletRequest request) {
        return templates.update(templateId, input, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/{templateId}/disable")
    @Operation(summary = "禁用模板")
    @WrapUpResponseBody
    public JSONObject disable(@PathVariable String templateId, HttpServletRequest request) {
        return templates.disable(templateId, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/{templateId}/sync")
    @Operation(summary = "同步模板代码和说明")
    @WrapUpResponseBody
    public JSONObject synchronize(@PathVariable String templateId, HttpServletRequest request) {
        return templates.synchronize(templateId, SessionDataUtils.assertGetSessionUser(request));
    }

    @GetMapping("/{templateId}/download")
    @Operation(summary = "下载用于试导入的模板发布 ZIP")
    public void download(@PathVariable String templateId, HttpServletRequest request,
                         HttpServletResponse response) throws IOException {
        byte[] bytes = templates.download(templateId, SessionDataUtils.assertGetSessionUser(request));
        UploadDownloadUtils.downloadZip(bytes, "template-" + templateId + ".zip", response);
    }

    @DeleteMapping("/{templateId}")
    @Operation(summary = "删除模板")
    @WrapUpResponseBody
    public void delete(@PathVariable String templateId, HttpServletRequest request) {
        templates.delete(templateId, SessionDataUtils.assertGetSessionUser(request));
    }

    @PostMapping("/{templateId}/imports/{applicationId}")
    @Operation(summary = "把所选模板作为项目导入来源")
    @WrapUpResponseBody
    public JSONObject prepareImport(@PathVariable String templateId, @PathVariable String applicationId,
                                    HttpServletRequest request) {
        return templates.prepareImport(templateId, applicationId, SessionDataUtils.assertGetSessionUser(request));
    }

    private static ResponseEntity.BodyBuilder fileResponse(String type) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType(type))
                .header("X-Content-Type-Options", "nosniff").header("Content-Security-Policy", "default-src 'none'; sandbox");
    }
}
