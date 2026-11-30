package net.locode.platform.im.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.im.po.ImGroup;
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

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service("imMessageSender")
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
        ImMessage feedback = new ImMessage();
        feedback.setMsgType("E");
        feedback.setGroupId(message.getGroupId());
        if (StringUtils.isBlank(message.getGroupId())) {
            feedback.setReceiver(message.getReceiver());
        }
        feedback.setExtraParams(message.getExtraParams());
        feedback.setContent(error instanceof ObjectException
                ? I18nSupport.getMessage("error.611.im_send_failed_detail", error.getMessage())
                : I18nSupport.getMessage("error.611.im_send_failed"));
        simpMessagingTemplate.convertAndSendToUser(message.getSender(), "/queue/errors", feedback);
    }

    private void sendReceipt(ImMessage savedMessage) {
        ImMessage receipt = new ImMessage();
        receipt.setMsgType("R");
        receipt.setMsgId(savedMessage.getMsgId());
        receipt.setSender(savedMessage.getSender());
        receipt.setGroupId(savedMessage.getGroupId());
        if (StringUtils.isBlank(savedMessage.getGroupId())) {
            receipt.setReceiver(savedMessage.getReceiver());
        }
        receipt.setExtraParams(savedMessage.getExtraParams());
        try {
            simpMessagingTemplate.convertAndSendToUser(savedMessage.getSender(), "/queue/receipts", receipt);
        } catch (Exception e) {
            logger.warn("IM 消息确认回执投递失败: msgId={}, sender={}",
                    savedMessage.getMsgId(), savedMessage.getSender(), e);
        }
    }

    private void deliverSavedMessage(String receiver, ImMessage message, boolean pushWhenOffline) {
        try {
            if (!pushWhenOffline || simpUserRegistry.getUser(receiver) != null) {
                simpMessagingTemplate.convertAndSendToUser(receiver, "/queue/messages", message);
            } else {
                offlineMessagePusher.sendMessage(message.getSender(), receiver, message.toNoticeMessage());
            }
        } catch (Exception e) {
            logger.warn("IM 已保存消息实时投递失败: msgId={}, receiver={}", message.getMsgId(), receiver, e);
        }
    }

    @Override
    public ImGroup createGroup(ImGroup group, List<String> initialUserCodes) {
        ImMessageManager.GroupCreation created = imMessageManager.createGroup(group, initialUserCodes);
        for (ImMessage message : created.messages()) {
            deliverSavedMessage(message.getReceiver(), message, false);
        }
        return created.group();
    }

    @Override
    public void sendChatMessage(ImMessage message) {
        ImMessage savedMessage;
        try {
            savedMessage = imMessageManager.sendChatMessage(message);
        } catch (Exception e) {
            logger.error("IM WebSocket 处理私聊消息失败: sender={}, receiver={}",
                    message.getSender(), message.getReceiver(), e);
            sendErrorFeedbackMessage(message, e);
            return;
        }

        sendReceipt(savedMessage);
        deliverSavedMessage(savedMessage.getReceiver(), savedMessage, true);
        deliverSavedMessage(savedMessage.getSender(), savedMessage, false);
    }

    @Override
    public void sendGroupMessage(ImMessage message) {
        List<ImMessage> savedMessages;
        try {
            savedMessages = imMessageManager.sendGroupMessage(message);
        } catch (Exception e) {
            logger.error("IM WebSocket 处理群聊消息失败: sender={}, groupId={}",
                    message.getSender(), message.getGroupId(), e);
            sendErrorFeedbackMessage(message, e);
            return;
        }

        sendReceipt(message);
        for (ImMessage savedMessage : savedMessages) {
            deliverSavedMessage(savedMessage.getReceiver(), savedMessage,
                    !Strings.CS.equals(savedMessage.getReceiver(), savedMessage.getSender()));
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
