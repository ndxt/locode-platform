package net.locode.platform.im.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        // 启用简单消息代理，并设置消息代理前缀
        // 客户端订阅地址的前缀信息，也就是客户端接收服务端消息的前缀信息
        config.enableSimpleBroker("/topic", "/queue");
        
        // 配置一个或多个前缀，通过这些前缀过滤出需要被注解方法处理的消息
        // 客户端发送过来的消息，需要以这个前缀开头，才会被@MessageMapping注解方法处理
        config.setApplicationDestinationPrefixes("/app");
        
        // 点对点使用的订阅前缀（客户端订阅路径上会体现出来），不设置的话，默认也是/user/
        config.setUserDestinationPrefix("/user/");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        // 注册一个STOMP的endpoint，并指定使用SockJS协议
        // 客户端和服务端进行连接的地址
        registry.addEndpoint("/im-websocket")
                .setAllowedOriginPatterns("*")  // 允许跨域
                .withSockJS();  // 支持sockjs客户端
        
        // 注册一个原生WebSocket端点
        registry.addEndpoint("/im-websocket")
                .setAllowedOriginPatterns("*");  // 允许跨域
    }
}