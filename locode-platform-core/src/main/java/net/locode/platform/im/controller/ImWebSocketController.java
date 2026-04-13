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
import org.springframework.stereotype.Component;

import java.security.Principal;

@Component
@MessageMapping("/chat")
public class ImWebSocketController {

    private static final Logger logger = LoggerFactory.getLogger(ImWebSocketController.class);

    @Autowired
    private ImMessageSender imMessageSender;

    @Autowired
    private ImGroupManager imGroupManager;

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
        //判断用户是否在线 simpUserRegistry.getUser(receiver);
        // 从会话中获取发送者信息（实际项目中应该从认证信息中获取）
        String sender = principal != null ? principal.getName() : message.getSender();
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(receiver)) {
            logger.warn("发送者或接收者为空: sender={}, receiver={}", sender, receiver);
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
        String sender = principal != null ? principal.getName() : message.getSender();
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(groupId)) {
            logger.warn("发送者或群组ID为空: sender={}, groupId={}", sender, groupId);
            return;
        }
        // 验证发送者是否是群成员
        if (!imGroupManager.isGroupMember(groupId, sender)) {
            logger.warn("用户不是群成员，无法发送消息: user={}, groupId={}", sender, groupId);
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
        String reader = principal != null ? principal.getName() : readInfo.getString("reader");
        /*String msgType = readInfo.getString("msgType");
        if (StringUtils.isBlank(reader) || StringUtils.isBlank(msgType)) {
            return;
        }*/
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
        String userCode = principal != null ? principal.getName() : message.getSender();
        if (StringUtils.isNotBlank(userCode)) {
            ImMessage onlineMessage = new ImMessage();
            onlineMessage.setMsgType("O");
            onlineMessage.setSender(userCode);
            onlineMessage.setContent("用户上线");
            onlineMessage.setSendTime(new java.util.Date());
            logger.info("用户上线: {}", userCode);
            return onlineMessage;
        }
        return null;
    }

    /**
     * 处理用户下线通知
     * 客户端发送到 /chat/offline
     */
    @MessageMapping("/offline")
    @SendTo("/topic/online")
    public ImMessage handleUserOffline(@Payload ImMessage message, Principal principal) {
        String userCode = principal != null ? principal.getName() : message.getSender();
        if (StringUtils.isNotBlank(userCode)) {
            ImMessage offlineMessage = new ImMessage();
            offlineMessage.setMsgType("F");
            offlineMessage.setSender(userCode);
            offlineMessage.setContent("用户下线");
            offlineMessage.setSendTime(new java.util.Date());
            logger.info("用户下线: {}", userCode);
            return offlineMessage;
        }
        return null;
    }
}
