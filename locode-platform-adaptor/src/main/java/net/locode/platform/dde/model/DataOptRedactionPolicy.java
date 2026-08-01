package net.locode.platform.dde.model;

import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/** 日志/调试输出使用的字段级遮蔽策略。 */
@Data
public class DataOptRedactionPolicy implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private boolean enabled = true;
    private String replacement = "***";
    private Set<String> sensitiveFieldNames = defaultSensitiveFieldNames();

    public boolean isSensitiveField(String fieldName) {
        if (!enabled || fieldName == null) {
            return false;
        }
        String normalized = fieldName.toLowerCase(Locale.ROOT);
        for (String sensitive : sensitiveFieldNames) {
            if (normalized.equals(sensitive) || normalized.contains(sensitive)) {
                return true;
            }
        }
        return false;
    }

    public void addSensitiveFieldName(String fieldName) {
        if (fieldName != null && !fieldName.isBlank()) {
            if (sensitiveFieldNames == null) {
                sensitiveFieldNames = defaultSensitiveFieldNames();
            }
            String normalized = fieldName.toLowerCase(Locale.ROOT);
            sensitiveFieldNames.add(normalized);
            int separator = Math.max(normalized.lastIndexOf('.'), normalized.lastIndexOf('/'));
            if (separator >= 0 && separator + 1 < normalized.length()) {
                // The redactor visits one map key at a time; retaining the leaf also
                // makes dotted descriptor paths effective for nested maps.
                sensitiveFieldNames.add(normalized.substring(separator + 1));
            }
        }
    }

    public DataOptRedactionPolicy copy() {
        DataOptRedactionPolicy copy = new DataOptRedactionPolicy();
        copy.enabled = enabled;
        copy.replacement = replacement;
        copy.sensitiveFieldNames = sensitiveFieldNames == null
            ? defaultSensitiveFieldNames() : new LinkedHashSet<>(sensitiveFieldNames);
        return copy;
    }

    public static Set<String> defaultSensitiveFieldNames() {
        return new LinkedHashSet<>(Set.of(
            "password", "passwd", "pwd", "secret", "token", "authorization",
            "cookie", "apikey", "accesskey", "privatekey", "idcard", "bankcard",
            "phone", "mobile", "email"
        ));
    }
}
