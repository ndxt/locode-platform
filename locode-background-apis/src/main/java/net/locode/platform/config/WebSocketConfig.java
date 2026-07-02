package net.locode.platform.config;

import org.springframework.beans.factory.annotation.Autowired;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import java.security.Principal;
import java.util.Set;

@Component
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private static final Logger logger = LoggerFactory.getLogger(WebSocketConfig.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private WebSocketUserHandshakeHandler webSocketUserHandshakeHandler;

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        config.enableSimpleBroker("/topic", "/queue");
        config.setApplicationDestinationPrefixes("/im");
        config.setUserDestinationPrefix("/user/");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(
                    message, StompHeaderAccessor.class);
                if (accessor == null || accessor.getCommand() == null) {
                    return message;
                }
                StompCommand command = accessor.getCommand();
                if (command == StompCommand.SEND
                        || command == StompCommand.SUBSCRIBE
                        || command == StompCommand.CONNECT
                        || command == StompCommand.DISCONNECT) {
                    Principal user = accessor.getUser();
                    logger.error("IM WebSocket 入站帧: command={}, destination={}, user={}, sessionId={}, payloadLength={}",
                        command, accessor.getDestination(), user == null ? null : user.getName(),
                        accessor.getSessionId(), payloadLength(message.getPayload()));
                }
                return message;
            }
        });
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        Set<String> allowedOrigins = applicationProperties.getWebsocket().getAllowedOrigins();
        registry.addEndpoint("/ws")
                .setAllowedOriginPatterns(allowedOrigins.toArray(new String[0]))
                .setHandshakeHandler(webSocketUserHandshakeHandler)
                .withSockJS();
    }

    private int payloadLength(Object payload) {
        if (payload instanceof byte[] bytes) {
            return bytes.length;
        }
        return payload == null ? 0 : String.valueOf(payload).length();
    }
}
