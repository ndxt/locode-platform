package net.locode.platform.im.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.im.dao.ImConversationDao;
import net.locode.platform.im.dao.ImGroupDao;
import net.locode.platform.im.dao.ImGroupMemberDao;
import net.locode.platform.im.po.ImGroup;
import net.locode.platform.im.po.ImGroupMember;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UnitInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InOrder;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class ImGroupManagerMembershipTest {
    private static final String GROUP = "group";
    private static final String TENANT = "tenant";
    private static final String OWNER = "owner";
    private static final String ADMIN = "manager";
    private static final String MEMBER = "member";
    private static final String INVITEE = "invitee";
    private static final String APP = "app";
    private static final String UNIT = "unit";

    private final ImGroupManagerImpl manager = new ImGroupManagerImpl();
    private final ImGroupDao groups = Mockito.mock(ImGroupDao.class);
    private final ImGroupMemberDao members = Mockito.mock(ImGroupMemberDao.class);
    private final ImConversationDao conversations = Mockito.mock(ImConversationDao.class);
    private final UserUnitDao userUnits = Mockito.mock(UserUnitDao.class);
    private final UnitInfoDao units = Mockito.mock(UnitInfoDao.class);
    private final ApplicationManager applications = Mockito.mock(ApplicationManager.class);

    @BeforeEach
    void wireManager() {
        ReflectionTestUtils.setField(manager, "imGroupDao", groups);
        ReflectionTestUtils.setField(manager, "imGroupMemberDao", members);
        ReflectionTestUtils.setField(manager, "imConversationDao", conversations);
        ReflectionTestUtils.setField(manager, "userUnitDao", userUnits);
        ReflectionTestUtils.setField(manager, "unitInfoDao", units);
        ReflectionTestUtils.setField(manager, "applicationManager", applications);
    }

    @Test
    void regularMemberCanInviteInTenantAndAliasCannotSetRole() {
        GroupMemberFixtures fixtures = ordinaryMembers();
        Mockito.when(members.isGroupMember(GROUP, MEMBER)).thenReturn(true);
        active(MEMBER);
        active(INVITEE);

        ImGroupMember invited = manager.addGroupMember(GROUP, INVITEE, MEMBER, "M");

        Assertions.assertEquals("U", invited.getRoleCode());
        Assertions.assertEquals("M", invited.getGroupAlias());
        Mockito.verify(members).addGroupMember(invited);
        Mockito.verify(conversations).createConversationIfAbsent(INVITEE, "G", GROUP,
                fixtures.group().getGroupName(), invited.getJoinTime());
    }

    @Test
    void rejectsInvitesFromNonMembersAndToInactiveOrExternalAccounts() {
        ordinaryMembers();
        active(MEMBER);
        Assertions.assertThrows(ObjectException.class,
                () -> manager.addGroupMember(GROUP, INVITEE, "unrelated", null));
        Mockito.when(members.isGroupMember(GROUP, MEMBER)).thenReturn(true);
        Assertions.assertThrows(ObjectException.class,
                () -> manager.addGroupMember(GROUP, INVITEE, MEMBER, null));
        Mockito.verify(members, Mockito.never()).addGroupMember(Mockito.any());
        Mockito.verifyNoInteractions(conversations);
    }

    @Test
    void batchKeepsAdministrativeGateAndReturnsOnlyAddedAccounts() {
        ordinaryMembers();
        active(ADMIN);
        active(INVITEE);
        Assertions.assertThrows(ObjectException.class,
                () -> manager.addGroupMembers(GROUP, List.of(INVITEE), MEMBER));

        List<ImGroupMember> result = manager.addGroupMembers(GROUP, List.of("outside", INVITEE), ADMIN);

        Assertions.assertEquals(1, result.size());
        ImGroupMember added = result.get(0);
        Assertions.assertEquals(INVITEE, added.getUserCode());
        Assertions.assertEquals("U", added.getRoleCode());
        Mockito.verify(members).addGroupMember(added);
        Mockito.verify(conversations).createConversationIfAbsent(INVITEE, "G", GROUP, "Team",
                added.getJoinTime());
    }

    @ParameterizedTest
    @ValueSource(strings = {OWNER, ADMIN})
    void ownerAndManagersCanRemoveOtherMembersAndManagers(String operator) {
        ordinaryMembers();
        ImGroupMember secondManager = member("manager-two", "M");
        Mockito.when(members.getGroupMember(GROUP, secondManager.getUserCode())).thenReturn(secondManager);

        manager.removeGroupMember(GROUP, MEMBER, operator);
        manager.removeGroupMember(GROUP, secondManager.getUserCode(), operator);

        Mockito.verify(members).removeGroupMember(GROUP, MEMBER);
        Mockito.verify(members).removeGroupMember(GROUP, secondManager.getUserCode());
    }

    @Test
    void protectsOwnerAndNonAdministrativeMemberCannotRemoveOthers() {
        ordinaryMembers();

        Assertions.assertThrows(ObjectException.class, () -> manager.removeGroupMember(GROUP, OWNER, ADMIN));
        Assertions.assertThrows(ObjectException.class, () -> manager.removeGroupMember(GROUP, MEMBER, MEMBER));
        Assertions.assertThrows(ObjectException.class, () -> manager.removeGroupMember(GROUP, ADMIN, MEMBER));
        Mockito.verify(members, Mockito.never()).removeGroupMember(Mockito.anyString(), Mockito.anyString());
    }

    @Test
    void roleChangesProtectOwnerAndOnlyOwnerCanRevokeManagerRole() {
        ordinaryMembers();

        Assertions.assertThrows(ObjectException.class,
                () -> manager.updateGroupMemberRole(GROUP, MEMBER, MEMBER, "M"));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.updateGroupMemberRole(GROUP, OWNER, ADMIN, "M"));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.updateGroupMemberRole(GROUP, MEMBER, OWNER, "O"));
        Assertions.assertEquals("M", manager.updateGroupMemberRole(GROUP, MEMBER, ADMIN, "M").getRoleCode());
        Assertions.assertThrows(ObjectException.class,
                () -> manager.updateGroupMemberRole(GROUP, MEMBER, ADMIN, "U"));
        Assertions.assertEquals("U", manager.updateGroupMemberRole(GROUP, MEMBER, OWNER, "U").getRoleCode());
        Mockito.verify(members, Mockito.times(2)).updateGroupMember(Mockito.any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"W", "U"})
    void builtInGroupMembershipCannotBeChangedThroughIm(String type) {
        ImGroup group = group(GROUP, type, TENANT);
        Mockito.when(groups.getGroupForUpdate(GROUP)).thenReturn(group);

        Assertions.assertThrows(ObjectException.class, () -> manager.addGroupMember(GROUP, INVITEE, MEMBER, null));
        Assertions.assertThrows(ObjectException.class, () -> manager.removeGroupMember(GROUP, MEMBER, ADMIN));
        Assertions.assertThrows(ObjectException.class, () -> manager.leaveGroup(GROUP, MEMBER));
        Assertions.assertThrows(ObjectException.class, () -> manager.updateGroupMemberRole(GROUP, MEMBER, ADMIN, "M"));
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteGroup(GROUP, OWNER));
        Mockito.verifyNoInteractions(members, conversations);
    }

    @Test
    void ownerCanLeaveAndOwnershipTransfersToAnEligibleExistingManager() {
        GroupMemberFixtures fixtures = ordinaryMembers();
        active(ADMIN);
        active(MEMBER);
        Mockito.when(members.listGroupMembers(GROUP)).thenReturn(List.of(
                fixtures.owner(), fixtures.member(), fixtures.admin()));

        manager.leaveGroup(GROUP, OWNER);

        Assertions.assertEquals("O", fixtures.admin().getRoleCode());
        Assertions.assertEquals(ADMIN, fixtures.group().getCreator());
        InOrder writes = Mockito.inOrder(members, groups);
        writes.verify(members).updateGroupMember(fixtures.admin());
        writes.verify(groups).updateGroup(fixtures.group());
        writes.verify(members).removeGroupMember(GROUP, OWNER);
    }

    @Test
    void ordinaryMemberCanLeaveWithoutTransferringOwnership() {
        ordinaryMembers();

        manager.leaveGroup(GROUP, MEMBER);

        Mockito.verify(members).removeGroupMember(GROUP, MEMBER);
        Mockito.verify(groups, Mockito.never()).updateGroup(Mockito.any());
        Mockito.verify(groups, Mockito.never()).deleteGroup(GROUP);
    }

    @Test
    void initialInstitutionOpenLocksRealUnitAndReusesExistingGroup() {
        configureApplication(true);
        UnitInfo unit = unit(TENANT);
        Mockito.when(units.getUnitByIdForUpdate(UNIT)).thenReturn(unit);
        Mockito.when(userUnits.lockDirectMembership(TENANT, MEMBER, UNIT)).thenReturn(true);
        ImGroup existing = group(UNIT, "U", TENANT);
        Mockito.when(groups.getGroupForUpdate(UNIT)).thenReturn(null, existing);

        ImGroup created = manager.openUnitGroup(APP, UNIT, MEMBER);
        ImGroup reopened = manager.openUnitGroup(APP, UNIT, MEMBER);

        Assertions.assertEquals(UNIT, created.getGroupId());
        Assertions.assertEquals(TENANT, created.getTopUnit());
        Assertions.assertEquals("U", created.getGroupType());
        Assertions.assertEquals(unit.getUnitName(), created.getGroupName());
        Assertions.assertNotNull(created.getGroupNotice());
        Assertions.assertSame(existing, reopened);
        InOrder lockOrder = Mockito.inOrder(units, userUnits, groups);
        lockOrder.verify(units).getUnitByIdForUpdate(UNIT);
        lockOrder.verify(userUnits).lockDirectMembership(TENANT, MEMBER, UNIT);
        lockOrder.verify(groups).getGroupForUpdate(UNIT);
        lockOrder.verify(groups).saveGroup(created);
        Mockito.verify(groups, Mockito.times(1)).saveGroup(Mockito.any());
        Mockito.verifyNoInteractions(members);
    }

    @Test
    void rejectsInstitutionOpenWithDisabledConfigurationOrMismatchedMembership() {
        configureApplication(false);
        Assertions.assertThrows(ObjectException.class, () -> manager.openUnitGroup(APP, UNIT, MEMBER));
        Mockito.verifyNoInteractions(units, userUnits, groups);

        configureApplication(true);
        Mockito.when(units.getUnitByIdForUpdate(UNIT)).thenReturn(unit("different-tenant"));
        Assertions.assertThrows(ObjectException.class, () -> manager.openUnitGroup(APP, UNIT, MEMBER));
        Mockito.when(units.getUnitByIdForUpdate(UNIT)).thenReturn(unit(TENANT));
        Assertions.assertThrows(ObjectException.class, () -> manager.openUnitGroup(APP, UNIT, MEMBER));
        Mockito.verifyNoInteractions(groups);
    }

    @Test
    void institutionCannotTakeOverAnExistingGroupWithTheSameId() {
        configureApplication(true);
        Mockito.when(units.getUnitByIdForUpdate(UNIT)).thenReturn(unit(TENANT));
        Mockito.when(userUnits.lockDirectMembership(TENANT, MEMBER, UNIT)).thenReturn(true);
        Mockito.when(groups.getGroupForUpdate(UNIT)).thenReturn(group(UNIT, "W", TENANT));

        Assertions.assertThrows(ObjectException.class, () -> manager.openUnitGroup(APP, UNIT, MEMBER));

        Mockito.verify(groups, Mockito.never()).saveGroup(Mockito.any());
        Mockito.verify(groups, Mockito.never()).updateGroup(Mockito.any());
    }

    private GroupMemberFixtures ordinaryMembers() {
        ImGroup ordinary = group(GROUP, "G", TENANT);
        Mockito.when(groups.getGroupForUpdate(GROUP)).thenReturn(ordinary);
        ImGroupMember owner = member(OWNER, "O");
        ImGroupMember admin = member(ADMIN, "M");
        ImGroupMember member = member(MEMBER, "U");
        Mockito.when(members.getGroupMember(GROUP, OWNER)).thenReturn(owner);
        Mockito.when(members.getGroupMember(GROUP, ADMIN)).thenReturn(admin);
        Mockito.when(members.getGroupMember(GROUP, MEMBER)).thenReturn(member);
        return new GroupMemberFixtures(ordinary, owner, admin, member);
    }

    private void active(String userCode) {
        Mockito.when(userUnits.hasActiveTenantMembership(TENANT, userCode)).thenReturn(true);
    }

    private void configureApplication(boolean enabled) {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(APP);
        application.setTopUnit(TENANT);
        application.setAppSetUp(JSONObject.of("im", JSONObject.of("unitAsImGroup", enabled)));
        Mockito.when(applications.getAppRunningInfoById(APP)).thenReturn(application);
    }

    private static ImGroup group(String id, String type, String tenant) {
        ImGroup group = new ImGroup();
        group.setGroupId(id);
        group.setGroupType(type);
        group.setTopUnit(tenant);
        group.setGroupName("Team");
        group.setCreator(OWNER);
        return group;
    }

    private static ImGroupMember member(String userCode, String roleCode) {
        ImGroupMember member = new ImGroupMember();
        member.setGroupId(GROUP);
        member.setUserCode(userCode);
        member.setRoleCode(roleCode);
        return member;
    }

    private static UnitInfo unit(String tenant) {
        UnitInfo unit = new UnitInfo();
        unit.setUnitCode(UNIT);
        unit.setTopUnit(tenant);
        unit.setUnitName("Development");
        unit.setUnitStatus("T");
        return unit;
    }

    private record GroupMemberFixtures(ImGroup group, ImGroupMember owner,
                                       ImGroupMember admin, ImGroupMember member) {
    }
}
