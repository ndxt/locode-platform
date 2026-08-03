package net.locode.platform.dde.utils;

import net.locode.platform.dde.model.DataOptContext;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.IntStream;

class DataSetDebugStringContractTest {

    @Test
    void capsLargeListDebugOutputAtTenKiB() {
        List<Map<String, Object>> rows = IntStream.range(0, 200)
            .mapToObj(index -> Map.<String, Object>of("id", index, "payload", "x".repeat(200)))
            .toList();

        String debugOutput = DataSetOptUtil.toDebugString(rows);

        // 调试采样受 10KiB 上限约束；字段级脱敏由 redactsSensitiveFieldsWithinBoundedDebugSample 验证。
        Assertions.assertTrue(debugOutput.length() <= 10 * 1024);
    }

    @Test
    void redactsSensitiveFieldsWithinBoundedDebugSample() {
        List<Map<String, Object>> rows = IntStream.range(0, 50)
            .mapToObj(index -> {
                Map<String, Object> row = new java.util.LinkedHashMap<>();
                row.put("id", index);
                row.put("password", "super-secret-" + index);
                row.put("name", "visible-" + index);
                return row;
            })
            .toList();

        String debugOutput = DataSetOptUtil.toDebugString(rows);

        Assertions.assertTrue(debugOutput.length() <= 10 * 1024, "调试采样应受 10KiB 上限约束");
        Assertions.assertFalse(debugOutput.contains("super-secret"), "敏感字段 password 不应出现在调试输出");
        Assertions.assertTrue(debugOutput.contains("***"), "敏感字段应被遮蔽");
        Assertions.assertTrue(debugOutput.contains("visible"), "非敏感字段应保留");
    }

    @Test
    void redactsContextAndModuleParametersInCoreDebugFormatter() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setStackData(ConstantValue.MODULE_CALL_TAG,
            Map.of("token", "module-secret", "name", "visible"));

        String debugOutput = DataSetOptUtil.contextToDebugString(context);

        Assertions.assertFalse(debugOutput.contains("module-secret"));
        Assertions.assertTrue(debugOutput.contains("***"));
        Assertions.assertTrue(debugOutput.contains("visible"));
    }

    @Test
    void treatsBinaryAndCharacterArraysAsSingleDatasetValues() {
        Assertions.assertEquals(1, DataSetOptUtil.fetchDataSize(new byte[]{1, 2, 3}));
        Assertions.assertEquals(1, DataSetOptUtil.fetchDataSize(new char[]{'a', 'b'}));
        Assertions.assertEquals(3, DataSetOptUtil.fetchDataSize(new String[]{"a", "b", "c"}));
    }
}
