package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.framework.certification.GroupRole;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class GroupControllerFileLibraryTest {
    private final FileLibraryManager libraries = Mockito.mock(FileLibraryManager.class);
    private final WorkGroupManager groups = Mockito.mock(WorkGroupManager.class);
    private final GroupController controller = new GroupController();
    private final HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
    private FileLibraryInfo library;
    private UserInfo actor;
    private WorkGroup member;

    @Test
    void libraryOwnershipOrTenantAdministrationAloneDoesNotGrantMemberMaintenance() {
        library.setOwnUser(actor.getUserCode());
        Mockito.when(libraries.checkWebManageLibraryPower(actor, library)).thenReturn(true);
        Mockito.when(groups.getMember("approval-library", "reviewer")).thenReturn(member);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            security.when(() -> SecurityMetadata.isTenantAdmin("tenant-a", "owner")).thenReturn(true);
            Assertions.assertThrows(ObjectException.class, () -> controller.createGroupMember(member, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.updateGroupMember(member, request));
            Assertions.assertThrows(ObjectException.class, () -> controller.deleteGroupMember("approval-library", "reviewer", request));
            Mockito.verify(groups, Mockito.never()).createGroupMember(Mockito.any());
            Mockito.verify(groups, Mockito.never()).updateGroupMember(Mockito.any());
            Mockito.verify(groups, Mockito.never()).deleteGroupMember(Mockito.anyString(), Mockito.anyString());
        }
    }

    @BeforeEach
    void setup() {
        ReflectionTestUtils.setField(controller, "fileLibraryManager", libraries);
        ReflectionTestUtils.setField(controller, "workGroupManager", groups);
        library = new FileLibraryInfo();
        library.setLibraryId("approval-library");
        library.setTopUnit("tenant-a");
        actor = new UserInfo();
        actor.setUserCode("owner");
        member = new WorkGroup();
        member.setGroupId("approval-library");
        member.setTopUnit("tenant-a");
        member.setUserCode("reviewer");
        member.setRoleCode("projectMember");
        Mockito.when(libraries.getFileLibraryInfoById("approval-library")).thenReturn(library);
        Mockito.when(libraries.isStandaloneFileLibrary(library)).thenReturn(true);
    }

    @Test
    void existingGroupManagerCanMaintainOnlyOrdinaryTenantMembers() {
        Mockito.when(libraries.checkWebManageLibraryPower(actor, library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            security.when(() -> SecurityMetadata.getUserGroupRole("tenant-a", "owner", "approval-library"))
                    .thenReturn(GroupRole.of("manager", null));
            Assertions.assertSame(member, controller.createGroupMember(member, request));
            controller.updateGroupMember(member, request);
            Mockito.verify(groups).createGroupMember(member);
            Mockito.verify(groups).updateGroupMember(member);
            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "reviewer"), Mockito.times(2));
            security.verify(() -> SecurityMetadata.getUserGroupRole("tenant-a", "owner", "approval-library"), Mockito.times(2));
        }
    }

    @Test
    void ordinaryLibraryMemberCannotGrant() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            security.when(() -> SecurityMetadata.getUserGroupRole("tenant-a", "owner", "approval-library"))
                    .thenReturn(GroupRole.of("developer", null));
            Assertions.assertThrows(ObjectException.class, () -> controller.createGroupMember(member, request));
            Mockito.verifyNoInteractions(groups);
        }
    }

    @Test
    void forgedTenantCannotUseLibraryAuthority() {
        Mockito.when(libraries.checkWebManageLibraryPower(actor, library)).thenReturn(true);
        member.setTopUnit("tenant-b");
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            Assertions.assertThrows(ObjectException.class, () -> controller.createGroupMember(member, request));
            Mockito.verifyNoInteractions(groups);
        }
    }

    @Test
    void standaloneLibraryCannotGrantDeveloperOrAuthorityParameters() {
        Mockito.when(libraries.checkWebManageLibraryPower(actor, library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            security.when(() -> SecurityMetadata.getUserGroupRole("tenant-a", "owner", "approval-library"))
                    .thenReturn(GroupRole.of("manager", null));
            member.setRoleCode("developer");
            Assertions.assertThrows(ObjectException.class, () -> controller.createGroupMember(member, request));
            member.setRoleCode("projectMember");
            member.setAuthParams("all");
            Assertions.assertThrows(ObjectException.class, () -> controller.updateGroupMember(member, request));
            Mockito.verifyNoInteractions(groups);
        }
    }

    @Test
    void targetUserAndExistingMembershipMustBelongToSameTenant() {
        Mockito.when(libraries.checkWebManageLibraryPower(actor, library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            security.when(() -> SecurityMetadata.getUserGroupRole("tenant-a", "owner", "approval-library"))
                    .thenReturn(GroupRole.of("manager", null));
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "reviewer"))
                    .thenThrow(new ObjectException(403, "test-foreign-user"));
            Assertions.assertThrows(ObjectException.class, () -> controller.createGroupMember(member, request));
            security.when(() -> SecurityMetadata.assertTenantUser("tenant-a", "reviewer")).thenAnswer(invocation -> null);
            WorkGroup foreign = new WorkGroup();
            foreign.setTopUnit("tenant-b");
            Mockito.when(groups.getMember("approval-library", "reviewer")).thenReturn(foreign);
            Assertions.assertThrows(ObjectException.class, () -> controller.updateGroupMember(member, request));
            Mockito.verify(groups, Mockito.never()).createGroupMember(Mockito.any());
            Mockito.verify(groups, Mockito.never()).updateGroupMember(Mockito.any());
        }
    }

    @Test
    void missingAndApplicationGroupsDoNotReceiveLibraryOwnerBypass() {
        Mockito.when(libraries.isStandaloneFileLibrary(library)).thenReturn(false);
        Mockito.when(libraries.checkWebManageLibraryPower(actor, library)).thenReturn(true);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            Assertions.assertThrows(ObjectException.class, () -> controller.createGroupMember(member, request));
            Mockito.when(libraries.getFileLibraryInfoById("approval-library")).thenReturn(null);
            Assertions.assertThrows(ObjectException.class, () -> controller.createGroupMember(member, request));
            Mockito.verifyNoInteractions(groups);
        }
    }

    @Test
    void existingApplicationDeveloperGroupBehaviorIsPreserved() {
        Mockito.when(libraries.isStandaloneFileLibrary(library)).thenReturn(false);
        member.setRoleCode("developer");
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            security.when(() -> SecurityMetadata.getUserGroupRole("tenant-a", "owner", "approval-library"))
                    .thenReturn(GroupRole.of("developer", null));
            controller.createGroupMember(member, request);
            Mockito.verify(groups).createGroupMember(member);
        }
    }

    @Test
    void standaloneLibraryCannotUseProjectLeaderHandoverToGrantDeveloperOrManager() {
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.getSessionUser(request)).thenReturn(actor);
            security.when(() -> SecurityMetadata.getUserGroupRoleCode("tenant-a", "owner", "approval-library")).thenReturn("manager");
            member.setTopUnit("forged-tenant");
            Assertions.assertThrows(ObjectException.class, () -> controller.leaderHandOver(member, request));
            Mockito.verifyNoInteractions(groups);
        }
    }

}
