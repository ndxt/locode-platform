package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.im.constant.ImBotConstants;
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
            logger.warn("未认证的 WebSocket 连接，拒绝处理消息");
            return;
        }
        String sender = principal.getName();
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(receiver)) {
            logger.warn("发送者或接收者为空: sender={}, receiver={}", sender, receiver);
            sendError(sender, "发送者或接收者为空");
            return;
        }
        message.setSender(sender);
        message.setReceiver(receiver);

        // 机器人消息路由：发给 __im_bot__ 的消息触发 Agent
        if (ImBotConstants.BOT_USER_CODE.equals(receiver)) {
            // Phase 1：agent 服务尚未就绪，先记录日志，不进正常消息持久化路径
            logger.info("收到机器人消息 [sender={}, content={}]，AI 助手尚未就绪", sender, message.getContent());
            // 提示用户机器人尚未就绪（避免消息静默丢失）
            ImMessage reply = new ImMessage();
            reply.setSender(ImBotConstants.BOT_USER_CODE);
            reply.setContent(I18nSupport.getMessage("error.611.im_bot_not_ready"));
            simpMessagingTemplate.convertAndSendToUser(sender, "/queue/messages", reply);
            return;
        }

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
            logger.warn("未认证的 WebSocket 连接，拒绝处理消息");
            return;
        }
        String sender = principal.getName();
        if (StringUtils.isBlank(sender) || StringUtils.isBlank(groupId)) {
            logger.warn("发送者或群组ID为空: sender={}, groupId={}", sender, groupId);
            sendError(sender, "发送者或群组ID为空");
            return;
        }
        // 验证发送者是否是群成员
        if (!imGroupManager.isGroupMember(groupId, sender)) {
            logger.warn("用户不是群成员，无法发送消息: user={}, groupId={}", sender, groupId);
            sendError(sender, "您不是该群成员，无法发送消息");
            return;
        }
        message.setGroupId(groupId);
        message.setSender(sender);
        // TODO 第二阶段（群聊助手）：检测消息 content 含 @机器人 标记时，触发群聊 Agent
        // Phase 1 暂不处理群聊机器人路由
        imMessageSender.sendGroupMessage(message);
    }

    /**
     * 处理消息已读状态
     * 客户端发送到 /chat/read
     */
    @MessageMapping("/read")
    public void handleReadMessage(@Payload JSONObject readInfo, Principal principal) {
        if (principal == null) {
            logger.warn("未认证的 WebSocket 连接，拒绝处理消息");
            return;
        }
        String reader = principal.getName();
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
            logger.warn("未认证的 WebSocket 连接，拒绝处理消息");
            return null;
        }
        String userCode = principal.getName();
        ImMessage onlineMessage = new ImMessage();
        onlineMessage.setMsgType("O");
        onlineMessage.setSender(userCode);
        onlineMessage.setContent("用户上线");
        onlineMessage.setSendTime(new java.util.Date());
        logger.info("用户上线: {}", userCode);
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
            logger.warn("未认证的 WebSocket 连接，拒绝处理消息");
            return null;
        }
        String userCode = principal.getName();
        ImMessage offlineMessage = new ImMessage();
        offlineMessage.setMsgType("F");
        offlineMessage.setSender(userCode);
        offlineMessage.setContent("用户下线");
        offlineMessage.setSendTime(new java.util.Date());
        logger.info("用户下线: {}", userCode);
        return offlineMessage;
    }
}
