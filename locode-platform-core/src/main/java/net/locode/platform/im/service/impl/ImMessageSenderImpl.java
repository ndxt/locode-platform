package net.locode.platform.im.service.impl;

import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImMessageManager;
import net.locode.platform.im.service.ImMessageSender;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service("imMessageSender")
@Transactional
public class ImMessageSenderImpl implements ImMessageSender, MessageSender {

    private static final Logger logger = LoggerFactory.getLogger(ImMessageSenderImpl.class);

    @Autowired
    private SimpMessagingTemplate simpMessagingTemplate;

    @Autowired
    private ImMessageManager imMessageManager;

    @Autowired
    private SimpUserRegistry simpUserRegistry;

    @Autowired
    private OfflineMessagePusher offlineMessagePusher;


    private void sendErrorFeedbackMessage(ImMessage message, Exception error) {
        ImMessage errorMessage = new ImMessage();
        errorMessage.setMsgType("E");
        errorMessage.setContent("消息发送失败: " + error.getMessage());
        if (StringUtils.isNotBlank(message.getSender())) {
            simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/errors", errorMessage);
        }
    }

    private void sendOrPushUserMessage(String receiver, ImMessage message){
        if(simpUserRegistry.getUser(receiver) == null) {
            NoticeMessage noticeMessage = message.toNoticeMessage();
            offlineMessagePusher.sendMessage(message.getSender(), receiver, noticeMessage);
        } else {
            simpMessagingTemplate.convertAndSendToUser(receiver, "/queue/messages", message);
        }
    }

    @Override
    public void sendChatMessage(ImMessage message) {
        try {
            // 保存消息到数据库
            imMessageManager.sendChatMessage(message);
            // 发送消息给接收者
            sendOrPushUserMessage(message.getReceiver(), message);
            // 也发送给发送者（用于确认消息已发送）
            simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/messages", message);
            // 发送确认回执到 /queue/receipts，前端根据 clientMsgId 清除 pending 状态
            ImMessage receipt = new ImMessage();
            receipt.setMsgType("R");
            receipt.setMsgId(message.getMsgId());
            receipt.setSender(message.getSender());
            receipt.setReceiver(message.getReceiver());
            receipt.setExtraParams(message.getExtraParams());
            simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/receipts", receipt);
            logger.info("私聊消息发送成功: {} -> {}", message.getSender(), message.getReceiver());
        } catch (Exception e) {
            logger.error("处理私聊消息失败", e);
            // 发送错误消息给发送者
            sendErrorFeedbackMessage(message, e);
        }
    }

    /**
     * 处理群聊消息
     * 客户端发送消息到 /app/group/{groupId}
     * 服务器将消息广播到 /topic/group/{groupId}
     */
    @Override
    public void sendGroupMessage(ImMessage message) {
        try {
            // 保存群聊消息到数据库
            List<ImMessage> savedMessages = imMessageManager.sendGroupMessage(message);
            for(ImMessage savedMessage : savedMessages) {
                sendOrPushUserMessage(savedMessage.getReceiver(), savedMessage);
            }
            // 广播消息到群组
            // simpMessagingTemplate.convertAndSend("/topic/group/" + groupId, message);
            // 发送确认回执到 /queue/receipts，前端根据 clientMsgId 清除 pending 状态
            ImMessage receipt = new ImMessage();
            receipt.setMsgType("R");
            receipt.setMsgId(message.getMsgId());
            receipt.setSender(message.getSender());
            receipt.setGroupId(message.getGroupId());
            receipt.setExtraParams(message.getExtraParams());
            simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/receipts", receipt);
            logger.info("群聊消息发送成功: {} -> group {}", message.getSender(), message.getGroupId());
        } catch (Exception e) {
            logger.error("处理群聊消息失败", e);
            // 发送错误消息给发送者
            sendErrorFeedbackMessage(message, e);
        }
    }

    /**
     * 处理消息已读状态
     * 客户端发送到 /app/read
     */
    @Override
    public void handleReadMessage(ImMessage message) {
        try {
            if (StringUtils.isNotBlank(message.getGroupId())) {
                imMessageManager.markGroupMessagesAsRead(message.getGroupId(), message.getReceiver());
            } else {
                imMessageManager.markChatMessagesAsRead(message.getReceiver(), message.getSender());
                if(simpUserRegistry.getUser(message.getSender()) != null) {
                    // 通知发送者消息已读
                    message.setMsgType("R");
                    message.setContent("已读");
                    simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/receipts", message);
                }
            }
            logger.info("标记消息已读: reader={}, msgId={}",  message.getReceiver(), message.getMsgId());
        } catch (Exception e) {
            logger.error("处理消息已读状态失败", e);
        }
    }

    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        if(simpUserRegistry.getUser(receiver) == null) {
            offlineMessagePusher.sendMessage(sender, receiver, message);
        } else {
            ImMessage imMessage = ImMessage.fromNoticeMessage(message);
            imMessage.setSender(sender);
            imMessage.setReceiver(receiver);
            simpMessagingTemplate.convertAndSendToUser(receiver, "/queue/messages", imMessage);
        }

        return null;
    }
}
