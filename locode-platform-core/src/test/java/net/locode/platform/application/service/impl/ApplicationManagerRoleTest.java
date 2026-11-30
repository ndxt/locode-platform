package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class ApplicationManagerRoleTest {
    private final ApplicationManagerImpl manager = new ApplicationManagerImpl();
    private final ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
    private final UserUnitDao users = Mockito.mock(UserUnitDao.class);
    private final WorkGroupDao groups = Mockito.mock(WorkGroupDao.class);

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void administratorReplacementDemotesOldManagersToMembersAndRefreshesEveryChangedUser(boolean existingMember) {
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId("app");
        app.setTopUnit("tenant");
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "workGroupDao", groups);
        ReflectionTestUtils.setField(manager, "userUnitDao", users);
        Mockito.when(users.hasActiveTenantMembership("tenant", "new")).thenReturn(true);
        Mockito.when(applications.getApplicationForUpdate("app")).thenReturn(app);
        WorkGroup oldManager = member("old", "manager");
        WorkGroup anotherManager = member("another", "manager");
        WorkGroup newManager = existingMember ? member("new", "member") : null;
        Mockito.when(groups.listGroupMembersForUpdate("app")).thenReturn(existingMember
                ? List.of(oldManager, anotherManager, newManager) : List.of(oldManager, anotherManager));
        UserInfo administrator = new UserInfo();
        administrator.setUserCode("admin");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertTrue(manager.changeApplicationManager("app", "new", administrator));
            Assertions.assertEquals("member", oldManager.getRoleCode());
            Assertions.assertEquals("member", anotherManager.getRoleCode());
            Mockito.verify(groups).updateObject(oldManager);
            Mockito.verify(groups).updateObject(anotherManager);
            if (existingMember) {
                Assertions.assertEquals("manager", newManager.getRoleCode());
                Mockito.verify(groups).updateObject(newManager);
            } else {
                ArgumentCaptor<WorkGroup> created = ArgumentCaptor.forClass(WorkGroup.class);
                Mockito.verify(groups).saveNewObject(created.capture());
                Assertions.assertEquals("manager", created.getValue().getRoleCode());
                Assertions.assertEquals("new", created.getValue().getUserCode());
                Assertions.assertEquals("tenant", created.getValue().getTopUnit());
            }
            for (String user : List.of("old", "another", "new")) {
                security.verify(() -> SecurityMetadata.evictUserPowerInfoAfterCommit(user));
            }
        }
    }

    @Test
    void unchangedManagerDoesNotPartiallyDemoteOtherManagersOrInvalidateCaches() {
        ApplicationInfo app = new ApplicationInfo();
        app.setTopUnit("tenant");
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "workGroupDao", groups);
        ReflectionTestUtils.setField(manager, "userUnitDao", users);
        Mockito.when(users.hasActiveTenantMembership("tenant", "new")).thenReturn(true);
        Mockito.when(applications.getApplicationForUpdate("app")).thenReturn(app);
        WorkGroup oldManager = member("old", "manager");
        Mockito.when(groups.listGroupMembersForUpdate("app"))
                .thenReturn(List.of(oldManager, member("new", "manager")));
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertFalse(manager.changeApplicationManager("app", "new", administrator()));
            Assertions.assertEquals("manager", oldManager.getRoleCode());
            Mockito.verify(groups, Mockito.never()).updateObject(Mockito.any());
            security.verify(() -> SecurityMetadata.evictUserPowerInfoAfterCommit(Mockito.anyString()), Mockito.never());
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void replacementRejectsInactiveUsersOrConflictingMembershipTenantsBeforeChangingManagers(boolean foreignTenant) {
        ApplicationInfo app = new ApplicationInfo();
        app.setTopUnit("tenant");
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "workGroupDao", groups);
        ReflectionTestUtils.setField(manager, "userUnitDao", users);
        Mockito.when(applications.getApplicationForUpdate("app")).thenReturn(app);
        Mockito.when(users.hasActiveTenantMembership("tenant", "new")).thenReturn(foreignTenant);
        WorkGroup oldManager = member("old", "manager");
        if (foreignTenant) {
            WorkGroup target = member("new", "member");
            target.setTopUnit("foreign");
            Mockito.when(groups.listGroupMembersForUpdate("app")).thenReturn(List.of(oldManager, target));
        }
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.changeApplicationManager("app", "new", administrator()));
            Assertions.assertEquals("manager", oldManager.getRoleCode());
            Mockito.verify(groups, Mockito.never()).updateObject(Mockito.any());
            Mockito.verify(groups, Mockito.never()).saveNewObject(Mockito.any());
            security.verify(() -> SecurityMetadata.evictUserPowerInfoAfterCommit(Mockito.anyString()), Mockito.never());
        }
    }

    private UserInfo administrator() {
        UserInfo administrator = new UserInfo();
        administrator.setUserCode("admin");
        return administrator;
    }

    private WorkGroup member(String userCode, String role) {
        WorkGroup member = new WorkGroup();
        member.setGroupId("app");
        member.setTopUnit("tenant");
        member.setUserCode(userCode);
        member.setRoleCode(role);
        return member;
    }
}
