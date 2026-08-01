package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.DatasetDescriptor;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class DatasetSchemaPropsSupportTest {

    @Test
    void readsDesignTimeDatasetDeclarationsFromSchemaPropsSideChannel() {
        JSONObject props = JSONObject.of(
            "dde", JSONObject.of(
                "datasets", JSONObject.of(
                    "orders", JSONObject.of(
                        "shape", "list",
                        "schema", JSONObject.of("orderId", "string"),
                        "sensitive", true,
                        "sensitivePaths", java.util.List.of("customer.email"),
                        "materializationHint", "memory"))));

        DatasetDescriptor descriptor = DatasetSchemaPropsSupport.readDeclaredDescriptors(props).get("orders");

        Assertions.assertNotNull(descriptor);
        Assertions.assertEquals(DatasetDescriptor.SHAPE_LIST, descriptor.getDeclaredShape());
        Assertions.assertEquals(DatasetDescriptor.MATERIALIZATION_MEMORY, descriptor.getMaterialization());
        Assertions.assertTrue(descriptor.getSensitive());
        Assertions.assertTrue(descriptor.hasSensitivePaths());
        Assertions.assertEquals("string", descriptor.getSchemaHint().getString("orderId"));
    }
}
