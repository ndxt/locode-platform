package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.WorkGroup;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;

class WorkGroupAccessTest {
    private WorkGroupTestFixture fixture;

    @BeforeEach
    void setup() {
        fixture = new WorkGroupTestFixture();
    }

    @ParameterizedTest
    @CsvSource({"app,manager", "app,member", "library,manager", "library,member", "workgroup,manager", "workgroup,member"})
    void membersAndManagersCanViewAndInviteOnlyOrdinaryMembers(String groupId, String actorRole) {
        fixture.seed(groupId, "member", actorRole);
        fixture.seed(groupId, "manager", "manager");
        WorkGroup target = fixture.member(groupId, "target", "member");
        fixture.transaction.executeWithoutResult(status -> {
            Assertions.assertEquals(2, fixture.manager.listAccessibleMembers(groupId, fixture.user("member"), new PageDesc()).size());
            fixture.manager.createGroupMember(target, fixture.user("member"));
        });
        Assertions.assertEquals("member", fixture.groups.getMember(groupId, "target").getRoleCode());
        Assertions.assertNotNull(fixture.groups.getMember(groupId, "target").getCreateTime());
        Assertions.assertEquals("member", fixture.groups.getMember(groupId, "target").getCreator());
    }

    @ParameterizedTest
    @ValueSource(strings = {"app", "library", "workgroup"})
    void repeatedInvitationDoesNotDowngradeAnExistingManager(String groupId) {
        fixture.seed(groupId, "member", "member");
        fixture.seed(groupId, "manager", "manager");
        WorkGroup existing = fixture.transaction.execute(status -> fixture.manager.createGroupMember(
                fixture.member(groupId, "manager", null), fixture.user("member")));
        Assertions.assertEquals("manager", existing.getRoleCode());
        Assertions.assertEquals("manager", fixture.groups.getMember(groupId, "manager").getRoleCode());
    }

    @ParameterizedTest
    @CsvSource({"app,manager", "app,developer", "app,projectMember", "library,manager", "workgroup,manager"})
    void invitationCannotGrantManagementOrRetiredRoles(String groupId, String role) {
        fixture.seed(groupId, "manager", "manager");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(
                fixture.member(groupId, "target", role), fixture.user("manager")));
        Assertions.assertNull(fixture.groups.getMember(groupId, "target"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"app", "library", "workgroup"})
    void memberCannotRemovePeopleChangeRolesOrHandover(String groupId) {
        fixture.seed(groupId, "member", "member");
        fixture.seed(groupId, "manager", "manager");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.deleteGroupMember(groupId, "manager", fixture.user("member")));
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.updateGroupMember(
                fixture.member(groupId, "member", "manager"), fixture.user("member")));
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.leaderHandOver(
                fixture.member(groupId, "manager", "member"), fixture.user("member")));
        Assertions.assertEquals("manager", fixture.groups.getMember(groupId, "manager").getRoleCode());
    }

    @ParameterizedTest
    @ValueSource(strings = {"app", "library", "workgroup"})
    void onlyManagerCanChangeRolesAndRemoveWhileLastManagerIsProtected(String groupId) {
        fixture.seed(groupId, "member", "member");
        fixture.seed(groupId, "manager", "manager");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.deleteGroupMember(groupId, "manager", fixture.user("manager")));
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.updateGroupMember(
                fixture.member(groupId, "manager", "member"), fixture.user("manager")));
        fixture.transaction.executeWithoutResult(status -> fixture.manager.updateGroupMember(
                fixture.member(groupId, "member", "manager"), fixture.user("manager")));
        fixture.transaction.executeWithoutResult(status -> fixture.manager.deleteGroupMember(groupId, "manager", fixture.user("member")));
        Assertions.assertNull(fixture.groups.getMember(groupId, "manager"));
        Assertions.assertEquals("manager", fixture.groups.getMember(groupId, "member").getRoleCode());
    }

    @ParameterizedTest
    @ValueSource(strings = {"app", "library", "workgroup"})
    void handoverRequiresAnExistingActiveMemberAndSelfHandoverDoesNothing(String groupId) {
        fixture.seed(groupId, "manager", "manager");
        fixture.seed(groupId, "member", "member");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.leaderHandOver(
                fixture.member(groupId, "target", "member"), fixture.user("manager")));
        fixture.transaction.executeWithoutResult(status -> fixture.manager.leaderHandOver(
                fixture.member(groupId, "manager", "member"), fixture.user("manager")));
        Assertions.assertEquals("manager", fixture.groups.getMember(groupId, "manager").getRoleCode());
        fixture.transaction.executeWithoutResult(status -> fixture.manager.leaderHandOver(
                fixture.member(groupId, "member", "member"), fixture.user("manager")));
        Assertions.assertEquals("member", fixture.groups.getMember(groupId, "manager").getRoleCode());
        Assertions.assertEquals("manager", fixture.groups.getMember(groupId, "member").getRoleCode());
    }

    @ParameterizedTest
    @ValueSource(strings = {"app", "library", "workgroup"})
    void serverOwnershipRejectsForgedRequestAndMembershipTenantsAndDeletedLibraries(String groupId) {
        fixture.seed(groupId, "manager", "manager");
        WorkGroup forged = fixture.member(groupId, "target", "member");
        forged.setTopUnit("foreign");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(forged, fixture.user("manager")));
        fixture.jdbc.update("update F_WORK_GROUP set TOP_UNIT='foreign' where GROUP_ID=?", groupId);
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.listAccessibleMembers(groupId, fixture.user("manager"), new PageDesc()));
        fixture.jdbc.update("update F_WORK_GROUP set TOP_UNIT='tenant' where GROUP_ID=?", groupId);
        if (!"app".equals(groupId)) {
            fixture.jdbc.update("update F_FILE_LIBRARY_INFO set IS_DELETED=true where LIBRARY_ID=?", groupId);
            Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(
                    fixture.member(groupId, "target", "member"), fixture.user("manager")));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"app", "library", "workgroup"})
    void nonMembersAndTenantAdministratorsCannotBypassGroupMembership(String groupId) {
        fixture.seed("tenant", "target", "tenantOwner");
        fixture.seed(groupId, "manager", "manager");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.listAccessibleMembers(groupId, fixture.user("target"), new PageDesc()));
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(
                fixture.member(groupId, "member", "member"), fixture.user("target")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"app", "library", "workgroup"})
    void invitationsRejectDisabledUsersDisabledInstitutionsAndForeignUsers(String groupId) {
        fixture.seed(groupId, "manager", "manager");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(
                fixture.member(groupId, "outsider", "member"), fixture.user("manager")));
        fixture.jdbc.update("update F_USER_INFO set USER_STATUS='F' where USER_CODE='target'");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(
                fixture.member(groupId, "target", "member"), fixture.user("manager")));
        fixture.jdbc.update("update F_USER_INFO set USER_STATUS='T' where USER_CODE='target'");
        fixture.jdbc.update("update F_UNIT_INFO set UNIT_STATUS='F'");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(
                fixture.member(groupId, "target", "member"), fixture.user("manager")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"library", "workgroup"})
    void fileGroupsRejectAdditionalAuthorityParameters(String groupId) {
        fixture.seed(groupId, "manager", "manager");
        WorkGroup grant = fixture.member(groupId, "target", "member");
        grant.setAuthParams("all");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(grant, fixture.user("manager")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"developer", "projectMember", "unknown"})
    void retiredOrUnknownCurrentRolesCannotAccessOrReceiveRoleChanges(String role) {
        fixture.seed("app", "member", role);
        fixture.seed("app", "manager", "manager");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.listAccessibleMembers("app", fixture.user("member"), new PageDesc()));
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.updateGroupMember(
                fixture.member("app", "member", "member"), fixture.user("manager")));
    }

    @Test
    void tenantMemberCannotInviteOrGrantTenantAdministration() {
        TenantInfo tenant = new TenantInfo();
        tenant.setTopUnit("tenant");
        Mockito.when(fixture.tenants.getObjectById("tenant")).thenReturn(tenant);
        fixture.seed("tenant", "member", "tenantMember");
        fixture.seed("tenant", "manager", "tenantAdmin");
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.createGroupMember(
                fixture.member("tenant", "target", "tenantAdmin"), fixture.user("member")));
        fixture.transaction.executeWithoutResult(status -> fixture.manager.createGroupMember(
                fixture.member("tenant", "target", "orgAdmin"), fixture.user("manager")));
        Assertions.assertEquals("orgAdmin", fixture.groups.getMember("tenant", "target").getRoleCode());
    }

    @Test
    void existingGroupWithoutManagerIsNotAutomaticallyRepaired() {
        fixture.seed("app", "member", "member");
        fixture.transaction.executeWithoutResult(status -> fixture.manager.createGroupMember(
                fixture.member("app", "target", "member"), fixture.user("member")));
        Assertions.assertTrue(fixture.groups.listMemberByRole("app", "manager").isEmpty());
        Assertions.assertThrows(ObjectException.class, () -> fixture.manager.updateGroupMember(
                fixture.member("app", "member", "manager"), fixture.user("member")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"P", "U", "I"})
    void nativeLibrariesAndOrphanApplicationLibrariesCannotUseSyntheticWorkgroups(String type) {
        String id = "unsupported-" + type;
        fixture.jdbc.update("insert into F_FILE_LIBRARY_INFO values(?,'tenant',?,false)", id, type);
        fixture.seed(id, "manager", "manager");
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.manager.listAccessibleMembers(id, fixture.user("manager"), new PageDesc()));
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.manager.createGroupMember(fixture.member(id, "target", "member"), fixture.user("manager")));
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.manager.updateGroupMember(fixture.member(id, "manager", "member"), fixture.user("manager")));
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.manager.deleteGroupMember(id, "manager", fixture.user("manager")));
        Assertions.assertThrows(ObjectException.class,
                () -> fixture.manager.leaderHandOver(fixture.member(id, "target", "member"), fixture.user("manager")));
        Assertions.assertEquals("manager", fixture.groups.getMember(id, "manager").getRoleCode());
        Assertions.assertNull(fixture.groups.getMember(id, "target"));
    }
}
