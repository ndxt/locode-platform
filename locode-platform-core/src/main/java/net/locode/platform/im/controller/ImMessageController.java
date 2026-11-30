package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.po.MsgPushDevice;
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

    // 注册消息推送接口
    @Operation(summary = "注册用户接收推送信息的设备")
    @PostMapping("/registerDevice")
    @WrapUpResponseBody
    @CertificateFilter
    public MsgPushDevice registerUserDevice(@RequestBody MsgPushDevice device, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        device.setUserCode(currentUser);
        imMessageManager.registerUserDevice(device);
        return device;
    }

    // ===== 消息管理接口 =====
    @Operation(summary = "获取私聊消息列表")
    @GetMapping("/chat")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<Object> listChatMessages(@RequestParam String otherUser, PageDesc pageDesc, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        JSONArray messages = imMessageManager.listChatMessages(currentUser, otherUser, pageDesc);
        return PageQueryResult.createJSONArrayResult(messages, pageDesc);
    }

    @Operation(summary = "添加私聊会话")
    @PostMapping("/chat/conversation")
    @WrapUpResponseBody
    @CertificateFilter
    public void openPrivateConversation(@RequestBody JSONObject body, HttpServletRequest request) {
        String currentUser = SessionDataUtils.assertGetSessionUserCode(request);
        imMessageManager.openPrivateConversation(currentUser, body.get("otherUser") instanceof String otherUser ? otherUser : null);
    }

    @Operation(summary = "获取群聊消息列表")
    @GetMapping("/group/{groupId}")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<ImMessage> listGroupMessages(@PathVariable String groupId, PageDesc pageDesc, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);

        // 验证是否是群成员
        if (!imGroupManager.isGroupMember(groupId, currentUser)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.im_not_member_view_message"));
        }

        List<ImMessage> messages = imMessageManager.listGroupMessages(groupId, currentUser, pageDesc);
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
            int count = imMessageManager.countUnreadMessages(currentUser, sender);
            result.put("chatUnreadCount", count);
        }

        if (StringUtils.isNotBlank(groupId)) {
            int count = imMessageManager.countUnreadGroupMessages(groupId, currentUser);
            result.put("groupUnreadCount", count);
        }

        if (StringUtils.isBlank(sender) && StringUtils.isBlank(groupId)) {
            int count = imMessageManager.countAllUnreadMessages(currentUser);
            result.put("totalUnreadCount", count);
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
            if (!imGroupManager.isGroupMember(groupId, currentUser)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.im_not_member_view_message"));
            }
            Object lastMessage = imMessageManager.getLastGroupMessage(groupId, currentUser);
            result.put("lastGroupMessage", lastMessage);
        }
        return result;
    }

    @Operation(summary = "获取会话列表（私聊+群聊，按最后消息时间倒序）")
    @GetMapping("/conversations")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<Object> listConversations(PageDesc pageDesc, HttpServletRequest request) {
        String currentUser = SessionDataUtils.getSessionUserCode(request);
        JSONArray conversations = imMessageManager.listConversations(currentUser, pageDesc);
        return PageQueryResult.createJSONArrayResult(conversations, pageDesc);
    }
}
