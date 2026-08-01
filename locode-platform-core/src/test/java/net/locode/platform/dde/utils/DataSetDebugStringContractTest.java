package net.locode.platform.dde.utils;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;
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
}
