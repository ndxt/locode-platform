package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.im.service.ImMessageManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Tag(name = "即时通讯消息管理", description = "提供即时通讯的REST API，发送消息管理管理")
@Controller
@RequestMapping("/im/message")
public class ImMessageController extends BaseController {

    @Autowired
    private ImMessageManager imMessageManager;

    @Autowired
    private ImGroupManager imGroupManager;
    // ===== 消息管理接口 =====

    @Operation(summary = "发送私聊消息")
    @PostMapping("/chat")
    @WrapUpResponseBody
    @CertificateFilter
    public ImMessage sendChatMessage(@RequestBody JSONObject requestBody, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        String receiver = requestBody.getString("receiver");
        String content = requestBody.getString("content");
        String contentType = requestBody.getString("contentType");

        return imMessageManager.sendChatMessage(currentUser, receiver, content, contentType);
    }

    @Operation(summary = "发送群聊消息")
    @PostMapping("/group")
    @WrapUpResponseBody
    @CertificateFilter
    public List<ImMessage> sendGroupMessage(@RequestBody JSONObject requestBody, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        String groupId = requestBody.getString("groupId");
        String content = requestBody.getString("content");
        String contentType = requestBody.getString("contentType");

        return imMessageManager.sendGroupMessage(currentUser, groupId, content, contentType);
    }

    @Operation(summary = "获取私聊消息列表")
    @GetMapping("/chat")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<Object> listChatMessages(@RequestParam String otherUser, PageDesc pageDesc, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        JSONArray messages = imMessageManager.listChatMessages(currentUser, otherUser, pageDesc);
        return PageQueryResult.createJSONArrayResult(messages, pageDesc);
    }

    @Operation(summary = "获取群聊消息列表")
    @GetMapping("/group/{groupId}")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<ImMessage> listGroupMessages(@PathVariable String groupId, PageDesc pageDesc, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);

        // 验证是否是群成员
        if (!imGroupManager.isGroupMember(groupId, currentUser)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "您不是群成员，无法查看群消息");
        }

        List<ImMessage> messages = imMessageManager.listGroupMessages(groupId, pageDesc);
        return PageQueryResult.createResult(messages, pageDesc);
    }

    @Operation(summary = "标记私聊消息为已读")
    @PostMapping("/chat/read")
    @WrapUpResponseBody
    @CertificateFilter
    public void markChatMessagesAsRead(@RequestBody JSONObject requestBody, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        String sender = requestBody.getString("sender");

        imMessageManager.markChatMessagesAsRead(currentUser, sender);
    }

    @Operation(summary = "标记群聊消息为已读")
    @PostMapping("/group/{groupId}/read")
    @WrapUpResponseBody
    @CertificateFilter
    public void markGroupMessagesAsRead(@PathVariable String groupId, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);

        imMessageManager.markGroupMessagesAsRead(groupId, currentUser);
    }

    @Operation(summary = "获取未读消息统计")
    @GetMapping("/unread/count")
    @WrapUpResponseBody
    @CertificateFilter
    public Map<String, Object> getUnreadCount(@RequestParam(required = false) String sender,
                                              @RequestParam(required = false) String groupId,
                                              HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        Map<String, Object> result = new HashMap<>();

        if (StringUtils.isNotBlank(sender)) {
            // 获取与指定用户的未读消息数量
            int count = imMessageManager.countUnreadMessages(currentUser, sender);
            result.put("chatUnreadCount", count);
        }

        if (StringUtils.isNotBlank(groupId)) {
            // 获取指定群的未读消息数量
            int count = imMessageManager.countUnreadGroupMessages(groupId, currentUser);
            result.put("groupUnreadCount", count);
        }

        if (StringUtils.isBlank(sender) && StringUtils.isBlank(groupId)) {
            // 获取全部未读消息数量
            List<ImMessage> unreadMessages = imMessageManager.listUnreadMessages(currentUser);
            result.put("totalUnreadCount", unreadMessages.size());
        }

        return result;
    }

    @Operation(summary = "获取最后一条消息")
    @GetMapping("/last")
    @WrapUpResponseBody
    @CertificateFilter
    public Map<String, Object> getLastMessage(@RequestParam(required = false) String otherUser,
                                              @RequestParam(required = false) String groupId,
                                              HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        Map<String, Object> result = new HashMap<>();

        if (StringUtils.isNotBlank(otherUser)) {
            Object lastMessage = imMessageManager.getLastMessage(currentUser, otherUser);
            result.put("lastChatMessage", lastMessage);
        }

        if (StringUtils.isNotBlank(groupId)) {
            Object lastMessage = imMessageManager.getLastGroupMessage(groupId);
            result.put("lastGroupMessage", lastMessage);
        }

        return result;
    }
}
