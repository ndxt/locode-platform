package net.locode.platform.dde.utils;

import net.locode.platform.dde.model.DataOptRedactionPolicy;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.Map;

class SensitiveDataRedactorTest {

    @Test
    void redactsSensitiveFieldsWithoutMutatingInput() {
        Map<String, Object> input = Map.of("user", "alice", "password", "secret-value");

        String safeJson = SensitiveDataRedactor.toSafeJson(input);

        Assertions.assertTrue(safeJson.contains("***"));
        Assertions.assertFalse(safeJson.contains("secret-value"));
        Assertions.assertEquals("secret-value", input.get("password"));
    }

    @Test
    void redactsSqlStringLiteralsAndKeepsParameterNamesOnly() {
        String safeSql = SensitiveDataRedactor.redactSql(
            "select * from users where email = 'alice@example.com' and state = 'A'");

        Assertions.assertFalse(safeSql.contains("alice@example.com"));
        Assertions.assertFalse(safeSql.contains("state = 'A'"));
        Assertions.assertTrue(safeSql.contains("'***'"));
        Assertions.assertEquals("[\"email\",\"password\"]",
            SensitiveDataRedactor.parameterNames(Map.of("email", "x", "password", "y")));
    }

    @Test
    void policyCanDisableRedactionForExplicitLocalDiagnostics() {
        DataOptRedactionPolicy policy = new DataOptRedactionPolicy();
        policy.setEnabled(false);

        @SuppressWarnings("unchecked")
        Map<String, Object> output = (Map<String, Object>) SensitiveDataRedactor.redact(
            Map.of("password", "secret-value"), policy);
        Assertions.assertEquals("secret-value", output.get("password"));
    }

    @Test
    void redactsBeanFieldsAndUrlQueryValues() {
        DataOptRedactionPolicy policy = new DataOptRedactionPolicy();
        policy.setReplacement("hidden");

        String safe = SensitiveDataRedactor.toSafeJson(
            new CredentialBean("alice@example.com", "secret-value"), policy);

        Assertions.assertFalse(safe.contains("alice@example.com"));
        Assertions.assertFalse(safe.contains("secret-value"));
        Assertions.assertEquals("https://example.test/path?token=***&page=***",
            SensitiveDataRedactor.redactUrl(
                "https://example.test/path?token=secret-value&page=2"));
    }

    @Test
    void descriptorStyleDottedPathMasksNestedLeaf() {
        DataOptRedactionPolicy policy = new DataOptRedactionPolicy();
        policy.addSensitiveFieldName("customer.displayName");

        String safe = SensitiveDataRedactor.toSafeJson(
            Map.of("customer", Map.of("displayName", "Confidential Alice", "city", "Nanjing")), policy);

        Assertions.assertFalse(safe.contains("Confidential Alice"));
        Assertions.assertTrue(safe.contains("Nanjing"));
    }

    @Test
    void redactsSensitiveAssignmentsInExceptionText() {
        String safe = SensitiveDataRedactor.redactText(
            "validation failed: password=secret-value, email=alice@example.com");

        Assertions.assertFalse(safe.contains("secret-value"));
        Assertions.assertFalse(safe.contains("alice@example.com"));
        Assertions.assertTrue(safe.contains("password=***"));
    }

    private record CredentialBean(String email, String password) {
    }
}
