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
    void capsLargeListDebugOutputWithoutClaimingSensitiveFieldRedaction() {
        List<Map<String, Object>> rows = IntStream.range(0, 200)
            .mapToObj(index -> Map.<String, Object>of("id", index, "payload", "x".repeat(200)))
            .toList();

        String debugOutput = DataSetOptUtil.toDebugString(rows);

        // The current contract limits debug samples to 10 KiB; field-level redaction is
        // intentionally not asserted here because it is a later phase-1 prerequisite.
        Assertions.assertTrue(debugOutput.length() <= 10 * 1024);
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
