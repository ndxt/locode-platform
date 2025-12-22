package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImGroupManager;
import net.locode.platform.im.service.ImMessageManager;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.UserInfo;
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
import java.util.List;

@Controller
public class ImWebSocketController {

    private static final Logger logger = LoggerFactory.getLogger(ImWebSocketController.class);

    @Autowired
    private SimpMessagingTemplate simpMessagingTemplate;

    @Autowired
    private ImMessageManager imMessageManager;

    @Autowired
    private ImGroupManager imGroupManager;

    @Autowired
    private UserInfoDao userInfoDao;

    /**
     * 处理私聊消息
     * 客户端发送消息到 /app/chat/{receiver}
     * 服务器将消息转发到 /user/{receiver}/queue/messages
     */
    @MessageMapping("/chat/{receiver}")
    public void handleChatMessage(@DestinationVariable String receiver,
                                 @Payload ImMessage message,
                                 SimpMessageHeaderAccessor headerAccessor,
                                 Principal principal) {
        try {
            // 从会话中获取发送者信息（实际项目中应该从认证信息中获取）
            String sender = principal != null ? principal.getName() : message.getSender();

            if (StringUtils.isBlank(sender) || StringUtils.isBlank(receiver)) {
                logger.warn("发送者或接收者为空: sender={}, receiver={}", sender, receiver);
                return;
            }

            // 保存消息到数据库
            ImMessage savedMessage = imMessageManager.sendChatMessage(sender, receiver,
                message.getContent(), message.getContentType());

            // 创建要发送的消息对象
            ImMessage responseMessage = new ImMessage();
            responseMessage.setMsgId(savedMessage.getMsgId());
            responseMessage.setMsgType("C");
            responseMessage.setSender(sender);
            responseMessage.setSenderName(savedMessage.getSenderName());
            responseMessage.setReceiver(receiver);
            responseMessage.setContent(savedMessage.getContent());
            responseMessage.setContentType(savedMessage.getContentType());
            responseMessage.setSendTime(savedMessage.getSendTime());

            // 发送消息给接收者
            simpMessagingTemplate.convertAndSendToUser(receiver, "/queue/messages", responseMessage);

            // 也发送给发送者（用于确认消息已发送）
            simpMessagingTemplate.convertAndSendToUser(sender, "/queue/messages", responseMessage);

            logger.info("私聊消息发送成功: {} -> {}", sender, receiver);

        } catch (Exception e) {
            logger.error("处理私聊消息失败", e);
            // 发送错误消息给发送者
            ImMessage errorMessage = new ImMessage();
            errorMessage.setMsgType("E");
            errorMessage.setContent("消息发送失败: " + e.getMessage());

            String sender = principal != null ? principal.getName() : message.getSender();
            if (StringUtils.isNotBlank(sender)) {
                simpMessagingTemplate.convertAndSendToUser(sender, "/queue/errors", errorMessage);
            }
        }
    }

    /**
     * 处理群聊消息
     * 客户端发送消息到 /app/group/{groupId}
     * 服务器将消息广播到 /topic/group/{groupId}
     */
    @MessageMapping("/group/{groupId}")
    public void handleGroupMessage(@DestinationVariable String groupId,
                                  @Payload ImMessage message,
                                  SimpMessageHeaderAccessor headerAccessor,
                                  Principal principal) {
        try {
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

            // 保存群聊消息到数据库
            List<ImMessage> savedMessages = imMessageManager.sendGroupMessage(sender, groupId,
                message.getContent(), message.getContentType());

            if (!savedMessages.isEmpty()) {
                ImMessage firstMessage = savedMessages.get(0);

                // 创建要广播的消息对象
                ImMessage responseMessage = new ImMessage();
                responseMessage.setMsgId(firstMessage.getMsgId());
                responseMessage.setMsgType("G");
                responseMessage.setGroupId(groupId);
                responseMessage.setSender(sender);
                responseMessage.setSenderName(firstMessage.getSenderName());
                responseMessage.setContent(firstMessage.getContent());
                responseMessage.setContentType(firstMessage.getContentType());
                responseMessage.setSendTime(firstMessage.getSendTime());

                // 广播消息到群组
                simpMessagingTemplate.convertAndSend("/topic/group/" + groupId, responseMessage);

                logger.info("群聊消息发送成功: {} -> group {}", sender, groupId);
            }

        } catch (Exception e) {
            logger.error("处理群聊消息失败", e);
            // 发送错误消息给发送者
            ImMessage errorMessage = new ImMessage();
            errorMessage.setMsgType("E");
            errorMessage.setContent("消息发送失败: " + e.getMessage());

            String sender = principal != null ? principal.getName() : message.getSender();
            if (StringUtils.isNotBlank(sender)) {
                simpMessagingTemplate.convertAndSendToUser(sender, "/queue/errors", errorMessage);
            }
        }
    }

    /**
     * 处理消息已读状态
     * 客户端发送到 /app/read
     */
    @MessageMapping("/read")
    public void handleReadMessage(@Payload JSONObject readInfo, Principal principal) {
        try {
            String reader = principal != null ? principal.getName() : readInfo.getString("reader");
            String msgType = readInfo.getString("msgType");

            if (StringUtils.isBlank(reader) || StringUtils.isBlank(msgType)) {
                return;
            }

            if ("chat".equals(msgType)) {
                String sender = readInfo.getString("sender");
                if (StringUtils.isNotBlank(sender)) {
                    imMessageManager.markChatMessagesAsRead(reader, sender);

                    // 通知发送者消息已读
                    ImMessage readNotification = new ImMessage();
                    readNotification.setMsgType("R");
                    readNotification.setReceiver(reader);
                    readNotification.setContent("已读");

                    simpMessagingTemplate.convertAndSendToUser(sender, "/queue/receipts", readNotification);
                }
            } else if ("group".equals(msgType)) {
                String groupId = readInfo.getString("groupId");
                if (StringUtils.isNotBlank(groupId)) {
                    imMessageManager.markGroupMessagesAsRead(groupId, reader);
                }
            }

            logger.info("标记消息已读: reader={}, msgType={}", reader, msgType);

        } catch (Exception e) {
            logger.error("处理消息已读状态失败", e);
        }
    }

    /**
     * 处理用户上线通知
     * 客户端发送到 /app/online
     */
    @MessageMapping("/online")
    @SendTo("/topic/online")
    public ImMessage handleUserOnline(@Payload ImMessage message, Principal principal) {
        String userCode = principal != null ? principal.getName() : message.getSender();

        if (StringUtils.isNotBlank(userCode)) {
            UserInfo user = userInfoDao.getUserByCode(userCode);
            if (user != null) {
                ImMessage onlineMessage = new ImMessage();
                onlineMessage.setMsgType("O");
                onlineMessage.setSender(userCode);
                onlineMessage.setSenderName(user.getUserName());
                onlineMessage.setContent("用户上线");
                onlineMessage.setSendTime(new java.util.Date());

                logger.info("用户上线: {}", userCode);
                return onlineMessage;
            }
        }
        return null;
    }

    /**
     * 处理用户下线通知
     * 客户端发送到 /app/offline
     */
    @MessageMapping("/offline")
    @SendTo("/topic/online")
    public ImMessage handleUserOffline(@Payload ImMessage message, Principal principal) {
        String userCode = principal != null ? principal.getName() : message.getSender();

        if (StringUtils.isNotBlank(userCode)) {
            UserInfo user = userInfoDao.getUserByCode(userCode);
            if (user != null) {
                ImMessage offlineMessage = new ImMessage();
                offlineMessage.setMsgType("F");
                offlineMessage.setSender(userCode);
                offlineMessage.setSenderName(user.getUserName());
                offlineMessage.setContent("用户下线");
                offlineMessage.setSendTime(new java.util.Date());

                logger.info("用户下线: {}", userCode);
                return offlineMessage;
            }
        }
        return null;
    }
}
