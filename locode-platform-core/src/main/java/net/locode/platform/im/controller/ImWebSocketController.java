package net.locode.platform.im.controller;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.im.po.ImMessage;
import net.locode.platform.im.service.ImMessageSender;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.stereotype.Controller;

import java.security.Principal;

@Controller
@MessageMapping("/chat")
public class ImWebSocketController {

    private static final Logger logger = LoggerFactory.getLogger(ImWebSocketController.class);

    @Autowired
    private ImMessageSender imMessageSender;

    /**
     * 处理私聊消息
     * 客户端发送消息到 /chat/send/{receiver}
     * 服务器将消息转发到 /user/{receiver}/queue/messages
     */
    @MessageMapping("/send/{receiver}")
    public void handleChatMessage(@DestinationVariable String receiver,
                                 @Payload ImMessage message,
                                 Principal principal) {
        if (principal == null || StringUtils.isBlank(principal.getName())) {
            logger.error("IM WebSocket 私聊消息未认证，拒绝处理: receiver={}, msgType={}, contentType={}, contentLength={}",
                receiver, msgType(message), contentType(message), contentLength(message));
            return;
        }
        message.setSender(principal.getName());
        message.setReceiver(receiver);
        message.setGroupId(null);
        imMessageSender.sendChatMessage(message);
    }

    /**
     * 处理群聊消息
     * 客户端发送消息到 /chat/group/{groupId}
     * 服务端按群类型读取真实成员并投递到各成员的用户队列
     */
    @MessageMapping("/group/{groupId}")
    public void handleGroupMessage(@DestinationVariable String groupId,
                                  @Payload ImMessage message,
                                  Principal principal) {
        if (principal == null || StringUtils.isBlank(principal.getName())) {
            logger.error("IM WebSocket 群聊消息未认证，拒绝处理: groupId={}, msgType={}, contentType={}, contentLength={}",
                groupId, msgType(message), contentType(message), contentLength(message));
            return;
        }
        message.setGroupId(groupId);
        message.setSender(principal.getName());
        message.setReceiver(null);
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
