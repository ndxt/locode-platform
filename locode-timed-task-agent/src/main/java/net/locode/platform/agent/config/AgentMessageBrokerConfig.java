package net.locode.platform.agent.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.AbstractMessageBrokerConfiguration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.web.socket.messaging.DefaultSimpUserRegistry;

/**
 * Supplies the broker dependencies used by the shared IM notification sender.
 * The worker does not expose a STOMP endpoint; delivery to offline devices remains
 * the responsibility of the shared sender.
 */
@Configuration
public class AgentMessageBrokerConfig extends AbstractMessageBrokerConfiguration {

    @Override
    protected void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic", "/queue");
        registry.setApplicationDestinationPrefixes("/im");
        registry.setUserDestinationPrefix("/user/");
    }

    @Override
    protected SimpUserRegistry createLocalUserRegistry(Integer order) {
        DefaultSimpUserRegistry registry = new DefaultSimpUserRegistry();
        if (order != null) {
            registry.setOrder(order);
        }
        return registry;
    }
}
