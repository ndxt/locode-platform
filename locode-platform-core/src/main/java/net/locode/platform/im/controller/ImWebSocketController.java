package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.im.service.ImMessageSender;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

import java.security.Principal;

@Controller
@MessageMapping("/chat")
public class ImWebSocketController {

    private static final Logger logger = LoggerFactory.getLogger(ImWebSocketController.class);

    @Autowired
    private ImMessageSender imMessageSender;

    @Autowired
    private ImGroupManager imGroupManager;

    @Autowired
    private SimpMessagingTemplate simpMessagingTemplate;

    private void sendError(String userCode, String errorMsg) {
        ImMessage err = new ImMessage();
        err.setMsgType("E");
        err.setContent(errorMsg);
        simpMessagingTemplate.convertAndSendToUser(userCode, "/queue/errors", err);
    }

    /**
     * 处理私聊消息
     * 客户端发送消息到 /chat/send/{receiver}
     * 服务器将消息转发到 /user/{receiver}/queue/messages
     */
    @MessageMapping("/send/{receiver}")
    public void handleChatMessage(@DestinationVariable String receiver,
                                 @Payload ImMessage message,
                                 SimpMessageHeaderAccessor headerAccessor,
                                 Principal principal) {
        if (principal == null) {
            logger.error("IM WebSocket 私聊消息未认证，拒绝处理: receiver={}, msgType={}, contentType={}, contentLength={}",
                receiver, msgType(message), contentType(message), contentLength(message));
            return;
        }
        String sender = principal.getName();
        /*logger.debug("IM WebSocket 收到私聊消息: sender={}, receiver={}, msgType={}, contentType={}, contentLength={}",
            sender, receiver, msgType(message), contentType(message), contentLength(message));*/
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(receiver)) {
            logger.error("IM WebSocket 私聊消息发送者或接收者为空: sender={}, receiver={}", sender, receiver);
            sendError(sender, "发送者或接收者为空");
            return;
        }
        message.setSender(sender);
        message.setReceiver(receiver);
        imMessageSender.sendChatMessage(message);
    }

    /**
     * 处理群聊消息
     * 客户端发送消息到 /chat/group/{groupId}
     * 服务器将消息广播到 /topic/group/{groupId}
     */
    @MessageMapping("/group/{groupId}")
    public void handleGroupMessage(@DestinationVariable String groupId,
                                  @Payload ImMessage message,
                                  SimpMessageHeaderAccessor headerAccessor,
                                  Principal principal) {
        if (principal == null) {
            logger.error("IM WebSocket 群聊消息未认证，拒绝处理: groupId={}, msgType={}, contentType={}, contentLength={}",
                groupId, msgType(message), contentType(message), contentLength(message));
            return;
        }
        String sender = principal.getName();
        /*logger.debug("IM WebSocket 收到群聊消息: sender={}, groupId={}, msgType={}, contentType={}, contentLength={}",
            sender, groupId, msgType(message), contentType(message), contentLength(message));*/
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(groupId)) {
            logger.error("IM WebSocket 群聊消息发送者或群组ID为空: sender={}, groupId={}", sender, groupId);
            sendError(sender, "发送者或群组ID为空");
            return;
        }
        // 验证发送者是否是群成员
        if (!imGroupManager.isGroupMember(groupId, sender)) {
            logger.error("IM WebSocket 用户不是群成员，无法发送消息: user={}, groupId={}", sender, groupId);
            sendError(sender, "您不是该群成员，无法发送消息");
            return;
        }
        message.setGroupId(groupId);
        message.setSender(sender);
        imMessageSender.sendGroupMessage(message);
    }

    /**
     * 处理消息已读状态
     * 客户端发送到 /chat/read
     */
    @MessageMapping("/read")
    public void handleReadMessage(@Payload JSONObject readInfo, Principal principal) {
        if (principal == null) {
            logger.error("IM WebSocket 已读消息未认证，拒绝处理: sender={}, groupId={}",
                readString(readInfo, "sender"), readString(readInfo, "groupId"));
            return;
        }
        String reader = principal.getName();
        /*logger.debug("IM WebSocket 收到已读消息: reader={}, sender={}, groupId={}",
            reader, readString(readInfo, "sender"), readString(readInfo, "groupId"));*/
        ImMessage readNotification = new ImMessage();
        readNotification.setSender(readInfo.getString("sender"));
        readNotification.setReceiver(reader);
        readNotification.setGroupId(readInfo.getString("groupId"));
        imMessageSender.handleReadMessage(readNotification);
    }

    /**
     * 处理用户上线通知
     * 客户端发送到 /chat/online
     */
    @MessageMapping("/online")
    @SendTo("/topic/online")
    public ImMessage handleUserOnline(@Payload ImMessage message, Principal principal) {
        if (principal == null) {
            logger.error("IM WebSocket 上线消息未认证，拒绝处理");
            return null;
        }
        String userCode = principal.getName();
        ImMessage onlineMessage = new ImMessage();
        onlineMessage.setMsgType("O");
        onlineMessage.setSender(userCode);
        onlineMessage.setContent("用户上线");
        onlineMessage.setSendTime(new java.util.Date());
        //logger.debug("IM WebSocket 用户上线: {}", userCode);
        return onlineMessage;
    }

    /**
     * 处理用户下线通知
     * 客户端发送到 /chat/offline
     */
    @MessageMapping("/offline")
    @SendTo("/topic/online")
    public ImMessage handleUserOffline(@Payload ImMessage message, Principal principal) {
        if (principal == null) {
            logger.error("IM WebSocket 下线消息未认证，拒绝处理");
            return null;
        }
        String userCode = principal.getName();
        ImMessage offlineMessage = new ImMessage();
        offlineMessage.setMsgType("F");
        offlineMessage.setSender(userCode);
        offlineMessage.setContent("用户下线");
        offlineMessage.setSendTime(new java.util.Date());
        //logger.debug("IM WebSocket 用户下线: {}", userCode);
        return offlineMessage;
    }

    private String msgType(ImMessage message) {
        return message == null ? null : message.getMsgType();
    }

    private String contentType(ImMessage message) {
        return message == null ? null : message.getContentType();
    }

    private int contentLength(ImMessage message) {
        return message == null || message.getContent() == null ? 0 : message.getContent().length();
    }

    private String readString(JSONObject json, String key) {
        return json == null ? null : json.getString(key);
    }
}
