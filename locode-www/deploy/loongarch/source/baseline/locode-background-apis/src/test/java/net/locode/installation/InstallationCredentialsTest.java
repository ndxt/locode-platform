package net.locode.installation;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;

import static org.junit.jupiter.api.Assertions.*;

class InstallationCredentialsTest {
    @TempDir Path temporary;

    @Test
    void generatedPasswordsRemainPrivateAndStableAcrossRetry() throws Exception {
        OfflineInstallationProperties properties = properties();
        Path file = temporary.resolve("credentials.json");
        var first = InstallationCredentials.loadOrCreate(file, "test-baseline", properties);
        byte[] original = Files.readAllBytes(file);
        var retry = InstallationCredentials.loadOrCreate(file, "test-baseline", properties);
        assertEquals(first.get("installationId"), retry.get("installationId"));
        assertEquals(first.get("platformPassword"), retry.get("platformPassword"));
        assertNotEquals(first.get("platformPassword"), first.get("tenantPassword"));
        assertArrayEquals(original, Files.readAllBytes(file));
        assertFalse(first.toString().contains(first.get("platformPassword")));
        if (Files.getFileStore(file).supportsFileAttributeView("posix")) {
            assertEquals(PosixFilePermissions.fromString("rw-------"), Files.getPosixFilePermissions(file));
        }
    }

    @Test
    void mismatchedInstallationsNeverReplacePrivateCredentials() throws Exception {
        Path file = temporary.resolve("credentials.json");
        InstallationCredentials.loadOrCreate(file, "test-baseline", properties());
        byte[] original = Files.readAllBytes(file);
        assertThrows(IllegalStateException.class, () -> InstallationCredentials.loadOrCreate(file, "other-baseline", properties()));
        var otherTenant = properties();
        otherTenant.setTenantCode("another");
        assertThrows(IllegalStateException.class, () -> InstallationCredentials.loadOrCreate(file, "test-baseline", otherTenant));
        assertArrayEquals(original, Files.readAllBytes(file));
    }

    @Test
    void quotasMustBeExplicitAndInvalidTenantCodesAreRejected() {
        var properties = new OfflineInstallationProperties();
        properties.setCredentialsFile(temporary.resolve("credentials.json").toString());
        assertThrows(IllegalArgumentException.class, properties::validate);
        properties = properties();
        properties.validate();
        properties.setTenantCode("system");
        assertThrows(IllegalArgumentException.class, properties::validate);
    }

    static OfflineInstallationProperties properties() {
        var properties = new OfflineInstallationProperties();
        properties.setCredentialsFile("/run/locode-bootstrap/credentials.json");
        properties.setTenantUseLimitDays(3650);
        properties.setTenantUserNumberLimit(1000L);
        properties.setTenantUnitNumberLimit(100L);
        properties.setTenantAppNumberLimit(100L);
        properties.setTenantServiceNumberLimit(100L);
        properties.setTenantFileSpaceLimit(107374182400L);
        properties.setTenantDataSpaceLimit(107374182400L);
        return properties;
    }
}
