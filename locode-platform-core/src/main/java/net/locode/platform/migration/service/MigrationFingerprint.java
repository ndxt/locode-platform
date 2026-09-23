package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONWriter;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

public final class MigrationFingerprint {
    private MigrationFingerprint() { }

    public static String of(Object value) {
        try {
            byte[] bytes = JSON.toJSONString(value, JSONWriter.Feature.MapSortField,
                    JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
