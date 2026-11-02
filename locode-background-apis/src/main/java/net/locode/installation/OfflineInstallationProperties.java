package net.locode.installation;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Explicit, first-install-only input. No password may be supplied through process arguments. */
@Data
@ConfigurationProperties("locode.bootstrap")
public class OfflineInstallationProperties {
    private String database = "mysql";
    private String credentialsFile;
    private String platformLogin = "admin";
    private String tenantLogin = "jituo-admin";
    private String tenantCode = "jituo";
    private String tenantName = "济拓";
    private Integer tenantUseLimitDays;
    private Long tenantUserNumberLimit;
    private Long tenantUnitNumberLimit;
    private Long tenantAppNumberLimit;
    private Long tenantServiceNumberLimit;
    private Long tenantFileSpaceLimit;
    private Long tenantDataSpaceLimit;

    void validate() {
        if (!java.util.Set.of("mysql", "vastbase").contains(database)) {
            throw new IllegalArgumentException("Bootstrap database must be mysql or vastbase");
        }
        if (credentialsFile == null || credentialsFile.isBlank()) {
            throw new IllegalArgumentException("locode.bootstrap.credentials-file is required");
        }
        if (!validLogin(platformLogin) || !validLogin(tenantLogin) || platformLogin.equalsIgnoreCase(tenantLogin)) {
            throw new IllegalArgumentException("Bootstrap login names must be distinct, ASCII letters/digits/dot/underscore/hyphen, 3-64 characters");
        }
        if (tenantCode == null || !tenantCode.matches("[A-Za-z][A-Za-z0-9_-]{1,15}") || "system".equalsIgnoreCase(tenantCode)) {
            throw new IllegalArgumentException("Bootstrap tenant code must be distinct from system and 2-16 ASCII characters");
        }
        if (tenantName == null || tenantName.isBlank() || tenantName.length() > 64) {
            throw new IllegalArgumentException("Bootstrap tenant name must contain 1-64 characters");
        }
        if (tenantUseLimitDays == null || tenantUseLimitDays < 1 || tenantUseLimitDays > 36500
                || !positive(tenantUserNumberLimit) || !positive(tenantUnitNumberLimit)
                || !positive(tenantAppNumberLimit) || !positive(tenantServiceNumberLimit)
                || !positive(tenantFileSpaceLimit) || !positive(tenantDataSpaceLimit)) {
            throw new IllegalArgumentException("All bootstrap tenant quotas and use-limit-days must be explicitly configured and positive");
        }
    }

    private boolean positive(Long value) { return value != null && value > 0; }
    private boolean validLogin(String value) { return value != null && value.matches("[A-Za-z][A-Za-z0-9._-]{2,63}"); }
}
