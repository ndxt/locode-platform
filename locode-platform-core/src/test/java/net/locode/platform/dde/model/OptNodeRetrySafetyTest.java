package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OptNodeRetrySafetyTest {

    @Test
    void retryIsOptIn() {
        OptNode node = new OptNode(JSONObject.of("id", "n1", "type", "write",
            "retryCount", 3));
        assertFalse(node.isRetrySafe());
    }

    @Test
    void retrySafeCanBeDeclaredByNodeDefinition() {
        OptNode node = new OptNode(JSONObject.of("id", "n1", "type", "query",
            "retryCount", 3, "retrySafe", true));
        assertTrue(node.isRetrySafe());
    }
}
