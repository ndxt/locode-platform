package net.locode.platform.im.controller;

import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.im.po.ImMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import java.security.Principal;

@Component
public class WebSocketEventListener {

    private static final Logger logger = LoggerFactory.getLogger(WebSocketEventListener.class);

    @Autowired
    private SimpMessagingTemplate simpMessagingTemplate;

    @EventListener
    public void handleWebSocketDisconnectListener(SessionDisconnectEvent event) {
        StompHeaderAccessor accessor = StompHeaderAccessor.wrap(event.getMessage());
        Principal principal = accessor.getUser();
        if (principal == null) {
            return;
        }
        String userCode = principal.getName();
        ImMessage offlineMessage = new ImMessage();
        offlineMessage.setMsgType("F");
        offlineMessage.setSender(userCode);
        offlineMessage.setContent("用户下线");
        offlineMessage.setSendTime(DatetimeOpt.currentUtilDate());
        simpMessagingTemplate.convertAndSend("/topic/online", offlineMessage);
        //logger.debug("IM WebSocket 用户断线下线广播: {}", userCode);
    }
}
