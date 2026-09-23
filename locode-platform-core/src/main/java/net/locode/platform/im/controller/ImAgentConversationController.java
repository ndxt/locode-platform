package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.im.service.ImAgentConversationManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Tag(name = "应用助手会话", description = "本人助手会话持久化，不保存业务能力目录")
@Controller
@RequestMapping("/im/agent/conversations")
public class ImAgentConversationController extends BaseController {
    @Autowired private ImAgentConversationManager conversationManager;

    @Operation(summary = "列出当前用户应用会话")
    @GetMapping @WrapUpResponseBody @CertificateFilter
    public JSONArray list(@RequestParam String applicationId,
        @RequestParam(required = false) Integer limit, @RequestParam(required = false) Long beforeTime,
        @RequestParam(required = false) String beforeId, HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
        String owner = SessionDataUtils.assertGetSessionUserCode(request);
        return conversationManager.listPage(applicationId, owner, limit == null ? 21 : limit, beforeTime, beforeId);
    }

    @Operation(summary = "读取本人会话")
    @GetMapping("/{sessionId}") @WrapUpResponseBody @CertificateFilter
    public JSONObject get(@PathVariable String sessionId, HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
        return conversationManager.get(sessionId, SessionDataUtils.assertGetSessionUserCode(request));
    }

    @Operation(summary = "按版本保存本人会话")
    @PutMapping("/{sessionId}") @WrapUpResponseBody @CertificateFilter
    public JSONObject save(@PathVariable String sessionId, @RequestBody JSONObject body, HttpServletRequest request) {
        return conversationManager.save(sessionId, body.getString("applicationId"), body.getString("revision"),
            body.getJSONObject("state"), SessionDataUtils.assertGetSessionUserCode(request));
    }

    @Operation(summary = "按版本删除本人会话")
    @DeleteMapping("/{sessionId}") @WrapUpResponseBody @CertificateFilter
    public void delete(@PathVariable String sessionId, @RequestParam String revision, HttpServletRequest request) {
        conversationManager.delete(sessionId, revision, SessionDataUtils.assertGetSessionUserCode(request));
    }
}
