package net.locode.platform.im.controller;

import org.junit.jupiter.api.Test;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.stereotype.Controller;

import static org.junit.jupiter.api.Assertions.assertTrue;

class ImWebSocketControllerTest {

    @Test
    void shouldBeSpringControllerForStompMessageMappingDetection() {
        assertTrue(
            AnnotatedElementUtils.hasAnnotation(ImWebSocketController.class, Controller.class),
            "Spring STOMP only detects @MessageMapping handlers on @Controller beans"
        );
        assertTrue(
            AnnotatedElementUtils.hasAnnotation(ImWebSocketController.class, MessageMapping.class),
            "IM WebSocket controller should keep its class-level /chat message mapping"
        );
    }
}
