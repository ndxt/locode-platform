package net.locode.platform.system.service.impl;

import net.locode.platform.framework.certification.SecurityMetadata;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;

class WorkGroupManagerRoleTest {
    @Test
    void managerHandoverPersistsTwoRolesAndInvalidatesBothUsersAfterCommit() {
        WorkGroupTestFixture fixture = new WorkGroupTestFixture();
        fixture.seed("app", "manager", "manager");
        fixture.seed("app", "member", "member");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class, Mockito.CALLS_REAL_METHODS)) {
            fixture.transaction.executeWithoutResult(status -> {
                fixture.manager.leaderHandOver(fixture.member("app", "member", "member"), fixture.user("manager"));
                security.verify(() -> SecurityMetadata.evictUserPowerInfo("manager"), Mockito.never());
                security.verify(() -> SecurityMetadata.evictUserPowerInfo("member"), Mockito.never());
            });
            Assertions.assertEquals("member", fixture.groups.getMember("app", "manager").getRoleCode());
            Assertions.assertEquals("manager", fixture.groups.getMember("app", "member").getRoleCode());
            security.verify(() -> SecurityMetadata.evictUserPowerInfo("manager"));
            security.verify(() -> SecurityMetadata.evictUserPowerInfo("member"));
        }
    }

    @Test
    void rolledBackInvitationDoesNotInvalidatePermissionsOrPersistAMember() {
        WorkGroupTestFixture fixture = new WorkGroupTestFixture();
        fixture.seed("app", "manager", "manager");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class, Mockito.CALLS_REAL_METHODS)) {
            fixture.transaction.executeWithoutResult(status -> {
                fixture.manager.createGroupMember(fixture.member("app", "target", "member"), fixture.user("manager"));
                status.setRollbackOnly();
            });
            Assertions.assertNull(fixture.groups.getMember("app", "target"));
            security.verify(() -> SecurityMetadata.evictUserPowerInfo("target"), Mockito.never());
        }
    }
}
