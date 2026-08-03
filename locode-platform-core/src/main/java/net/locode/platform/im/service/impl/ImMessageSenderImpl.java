package net.locode.platform.im.service.impl;

import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImMessageManager;
import net.locode.platform.im.service.ImMessageSender;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.user.SimpSession;
import org.springframework.messaging.simp.user.SimpSubscription;
import org.springframework.messaging.simp.user.SimpUser;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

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
        SimpUser receiverUser = simpUserRegistry.getUser(receiver);
        /*logger.debug("IM WebSocket 准备投递用户消息: msgId={}, msgType={}, sender={}, receiver={}, "
                + "receiverOnline={}, receiverSessions={}, receiverSubscriptions={}, onlineUsers={}",
            message.getMsgId(), message.getMsgType(), message.getSender(), receiver,
            receiverUser != null, sessionCount(receiverUser), subscriptionDestinations(receiverUser),
            onlineUserDetails());*/
        if(receiverUser == null) {
            NoticeMessage noticeMessage = message.toNoticeMessage();
            /*logger.debug("IM WebSocket 接收者不在线，转离线推送: msgId={}, sender={}, receiver={}, contentType={}",
                message.getMsgId(), message.getSender(), receiver, message.getContentType());*/
            offlineMessagePusher.sendMessage(message.getSender(), receiver, noticeMessage);
        } else {
            simpMessagingTemplate.convertAndSendToUser(receiver, "/queue/messages", message);
            /*logger.debug("IM WebSocket 已发送到用户队列: msgId={}, receiver={}, destination=/user/{}/queue/messages",
                message.getMsgId(), receiver, receiver);*/
        }
    }

    @Override
    public void sendChatMessage(ImMessage message) {
        try {
            /*logger.debug("IM WebSocket 开始处理私聊消息: sender={}, receiver={}, msgType={}, contentType={}, "
                    + "contentLength={}, onlineUsers={}",
                message.getSender(), message.getReceiver(), message.getMsgType(), message.getContentType(),
                contentLength(message), onlineUserDetails());*/
            // 保存消息到数据库
            ImMessage savedMessage = imMessageManager.sendChatMessage(message);
            /*logger.debug("IM WebSocket 私聊消息已保存: msgId={}, sender={}, receiver={}, msgState={}, "
                    + "contentType={}, sendTime={}, senderName={}",
                savedMessage.getMsgId(), savedMessage.getSender(), savedMessage.getReceiver(),
                savedMessage.getMsgState(), savedMessage.getContentType(), savedMessage.getSendTime(),
                savedMessage.getSenderName());*/
            // 发送消息给接收者
            sendOrPushUserMessage(savedMessage.getReceiver(), savedMessage);
            // 也发送给发送者（用于确认消息已发送）
            simpMessagingTemplate.convertAndSendToUser(savedMessage.getSender(), "/queue/messages", savedMessage);
           /* logger.debug("IM WebSocket 已回推发送者确认: msgId={}, sender={}, destination=/user/{}/queue/messages",
                savedMessage.getMsgId(), savedMessage.getSender(), savedMessage.getSender());*/
            // 发送确认回执到 /queue/receipts，前端根据 clientMsgId 清除 pending 状态
            ImMessage receipt = new ImMessage();
            receipt.setMsgType("R");
            receipt.setMsgId(savedMessage.getMsgId());
            receipt.setSender(savedMessage.getSender());
            receipt.setReceiver(savedMessage.getReceiver());
            receipt.setExtraParams(savedMessage.getExtraParams());
            simpMessagingTemplate.convertAndSendToUser(savedMessage.getSender(), "/queue/receipts", receipt);
            /*logger.debug("IM WebSocket 已发送私聊确认回执: msgId={}, sender={}, receiver={}, destination=/user/{}/queue/receipts",
                savedMessage.getMsgId(), savedMessage.getSender(), savedMessage.getReceiver(), savedMessage.getSender());
            logger.debug("IM WebSocket 私聊消息处理完成: msgId={}, {} -> {}",
                savedMessage.getMsgId(), savedMessage.getSender(), savedMessage.getReceiver());*/
        } catch (Exception e) {
            logger.error("IM WebSocket 处理私聊消息失败: sender={}, receiver={}, msgType={}, contentType={}, contentLength={}",
                message.getSender(), message.getReceiver(), message.getMsgType(), message.getContentType(),
                contentLength(message), e);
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
            /*logger.debug("IM WebSocket 开始处理群聊消息: sender={}, groupId={}, msgType={}, contentType={}, "
                    + "contentLength={}, onlineUsers={}",
                message.getSender(), message.getGroupId(), message.getMsgType(), message.getContentType(),
                contentLength(message), onlineUserDetails());*/
            // 保存群聊消息到数据库
            List<ImMessage> savedMessages = imMessageManager.sendGroupMessage(message);
            /*logger.debug("IM WebSocket 群聊消息已保存: groupId={}, sender={}, savedCount={}, msgIds={}",
                message.getGroupId(), message.getSender(), savedMessages.size(),
                savedMessages.stream().map(ImMessage::getMsgId).collect(Collectors.toList()));*/
            for(ImMessage savedMessage : savedMessages) {
                sendOrPushUserMessage(savedMessage.getReceiver(), savedMessage);
            }
            // 广播消息到群组
            // simpMessagingTemplate.convertAndSend("/topic/group/" + groupId, message);
            // 发送确认回执到 /queue/receipts，前端根据 clientMsgId 清除 pending 状态
            ImMessage senderMessage = savedMessages.stream()
                .filter(savedMessage -> Strings.CS.equals(savedMessage.getReceiver(), message.getSender()))
                .findFirst()
                .orElse(message);
            ImMessage receipt = new ImMessage();
            receipt.setMsgType("R");
            receipt.setMsgId(senderMessage.getMsgId());
            receipt.setSender(message.getSender());
            receipt.setGroupId(message.getGroupId());
            receipt.setExtraParams(message.getExtraParams());
            simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/receipts", receipt);
            /*logger.debug("IM WebSocket 已发送群聊确认回执: msgId={}, sender={}, groupId={}, destination=/user/{}/queue/receipts",
                senderMessage.getMsgId(), message.getSender(), message.getGroupId(), message.getSender());
            logger.debug("IM WebSocket 群聊消息处理完成: sender={}, groupId={}, savedCount={}",
                message.getSender(), message.getGroupId(), savedMessages.size());*/
        } catch (Exception e) {
            logger.error("IM WebSocket 处理群聊消息失败: sender={}, groupId={}, msgType={}, contentType={}, contentLength={}",
                message.getSender(), message.getGroupId(), message.getMsgType(), message.getContentType(),
                contentLength(message), e);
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
            /*logger.debug("IM WebSocket 开始处理已读消息: reader={}, sender={}, groupId={}, msgId={}, senderOnline={}, "
                    + "onlineUsers={}",
                message.getReceiver(), message.getSender(), message.getGroupId(), message.getMsgId(),
                simpUserRegistry.getUser(message.getSender()) != null, onlineUserDetails());*/
            if (StringUtils.isNotBlank(message.getGroupId())) {
                /*int beforeUnread = imMessageManager.countUnreadGroupMessages(
                    message.getGroupId(), message.getReceiver());*/
                imMessageManager.markGroupMessagesAsRead(message.getGroupId(), message.getReceiver());
                /*int afterUnread = imMessageManager.countUnreadGroupMessages(
                    message.getGroupId(), message.getReceiver());*/
                /*logger.debug("IM WebSocket 群聊已读批量标记完成: reader={}, groupId={}, unreadBefore={}, unreadAfter={}",
                    message.getReceiver(), message.getGroupId(), beforeUnread, afterUnread);*/
            } else {
                /*int beforeUnread = imMessageManager.countUnreadMessages(
                    message.getReceiver(), message.getSender());*/
                imMessageManager.markChatMessagesAsRead(message.getReceiver(), message.getSender());
                /*int afterUnread = imMessageManager.countUnreadMessages(
                    message.getReceiver(), message.getSender());*/
                /*logger.debug("IM WebSocket 私聊已读批量标记完成: reader={}, sender={}, unreadBefore={}, unreadAfter={}",
                    message.getReceiver(), message.getSender(), beforeUnread, afterUnread);*/
                if(simpUserRegistry.getUser(message.getSender()) != null) {
                    // 通知发送者消息已读
                    message.setMsgType("R");
                    message.setContent("已读");
                    simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/receipts", message);
                    /*logger.debug("IM WebSocket 已发送已读回执: reader={}, sender={}, destination=/user/{}/queue/receipts",
                        message.getReceiver(), message.getSender(), message.getSender());*/
                } /*else {
                    logger.debug("IM WebSocket 已读回执未发送，原发送者不在线: reader={}, sender={}",
                        message.getReceiver(), message.getSender());
                }*/
            }
           /* logger.debug("IM WebSocket 已读处理完成: reader={}, sender={}, groupId={}, msgId={}，说明: msgId 为空表示按会话批量已读",
                message.getReceiver(), message.getSender(), message.getGroupId(), message.getMsgId());*/
        } catch (Exception e) {
            logger.error("IM WebSocket 处理消息已读状态失败: reader={}, sender={}, groupId={}, msgId={}",
                message.getReceiver(), message.getSender(), message.getGroupId(), message.getMsgId(), e);
        }
    }

    @Override
    public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
        SimpUser receiverUser = simpUserRegistry.getUser(receiver);
        /*logger.debug("IM WebSocket 发送系统通知消息: sender={}, receiver={}, receiverOnline={}, "
                + "receiverSessions={}, receiverSubscriptions={}, onlineUsers={}",
            sender, receiver, receiverUser != null, sessionCount(receiverUser),
            subscriptionDestinations(receiverUser), onlineUserDetails());*/
        if(receiverUser == null) {
            offlineMessagePusher.sendMessage(sender, receiver, message);
        } else {
            ImMessage imMessage = ImMessage.fromNoticeMessage(message);
            imMessage.setSender(sender);
            imMessage.setReceiver(receiver);
            simpMessagingTemplate.convertAndSendToUser(receiver, "/queue/messages", imMessage);
            /*logger.debug("IM WebSocket 系统通知已发送到用户队列: msgId={}, receiver={}, destination=/user/{}/queue/messages",
                imMessage.getMsgId(), receiver, receiver);*/
        }

        return null;
    }

    private int contentLength(ImMessage message) {
        return message == null || message.getContent() == null ? 0 : message.getContent().length();
    }

    private int sessionCount(SimpUser user) {
        return user == null ? 0 : user.getSessions().size();
    }

    private List<String> subscriptionDestinations(SimpUser user) {
        if (user == null) {
            return List.of();
        }
        return user.getSessions().stream()
            .map(SimpSession::getSubscriptions)
            .flatMap(Collection::stream)
            .map(SimpSubscription::getDestination)
            .collect(Collectors.toList());
    }

    private Set<String> onlineUserDetails() {
        return simpUserRegistry.getUsers().stream()
            .map(user -> user.getName() + "{sessions=" + user.getSessions().stream()
                .map(session -> session.getId() + ":" + session.getSubscriptions().stream()
                    .map(SimpSubscription::getDestination)
                    .toList())
                .toList() + "}")
            .collect(Collectors.toSet());
    }
}
