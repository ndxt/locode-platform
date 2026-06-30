package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.TenantMemberApplyDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.TenantMemberApply;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.TenantManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class OrganizeManagerImplTest {

    @Mock
    private UnitInfoDao unitInfoDao;

    @Mock
    private UserUnitDao userUnitDao;

    @Mock
    private UserInfoDao userInfoDao;

    @Mock
    private TenantMemberApplyDao tenantMemberApplyDao;

    @Mock
    private TenantManager tenantManager;

    private OrganizeManagerImpl organizeManager;

    @BeforeEach
    void setUp() {
        organizeManager = new OrganizeManagerImpl();
        ReflectionTestUtils.setField(organizeManager, "unitInfoDao", unitInfoDao);
        ReflectionTestUtils.setField(organizeManager, "userUnitDao", userUnitDao);
        ReflectionTestUtils.setField(organizeManager, "userInfoDao", userInfoDao);
        ReflectionTestUtils.setField(organizeManager, "tenantMemberApplyDao", tenantMemberApplyDao);
        ReflectionTestUtils.setField(organizeManager, "tenantManager", tenantManager);
    }

    @Test
    void systemTenantAdminInviteCreatesAcceptedApplyAndUserUnit() {
        TenantMemberApply apply = inviteApply();
        UserInfo currentUser = currentUser("sys-admin");

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryCache> cache = mockStatic(CodeRepositoryCache.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "invitee")).thenReturn(false);
            security.when(() -> SecurityMetadata.isTenantAdmin(
                ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, "sys-admin")).thenReturn(true);

            organizeManager.inviteUserJoinTenant(apply, currentUser);

            ArgumentCaptor<TenantMemberApply> applyCaptor =
                ArgumentCaptor.forClass(TenantMemberApply.class);
            verify(tenantMemberApplyDao).mergeObject(applyCaptor.capture());
            TenantMemberApply savedApply = applyCaptor.getValue();
            assertEquals("invitee", savedApply.getUserCode());
            assertEquals("tenant-a", savedApply.getTopUnit());
            assertEquals("sys-admin", savedApply.getInviterUserCode());
            assertEquals("T", savedApply.getApplyType());
            assertEquals("C", savedApply.getApplyState());
            assertNotNull(savedApply.getApplyTime());

            ArgumentCaptor<UserUnit> userUnitCaptor = ArgumentCaptor.forClass(UserUnit.class);
            verify(userUnitDao).saveNewObject(userUnitCaptor.capture());
            UserUnit savedUserUnit = userUnitCaptor.getValue();
            assertNotNull(savedUserUnit.getUserUnitId());
            assertEquals("tenant-a", savedUserUnit.getTopUnit());
            assertEquals("unit-a", savedUserUnit.getUnitCode());
            assertEquals("invitee", savedUserUnit.getUserCode());
            assertEquals("ST1", savedUserUnit.getUserStation());
            assertEquals("RT1", savedUserUnit.getUserRank());
            assertEquals("sys-admin", savedUserUnit.getLastUpdator());
            assertNotNull(savedUserUnit.getLastUpdateTime());

            cache.verify(() -> CodeRepositoryCache.evictCache("UserInfo", "tenant-a"));
            cache.verify(() -> CodeRepositoryCache.evictCache("UserUnit", "tenant-a"));
            security.verify(() -> SecurityMetadata.evictUserPowerInfo("invitee"));
            security.verify(() -> SecurityMetadata.assertOrganizeAdmin("tenant-a", "sys-admin"),
                never());
        }
    }

    @Test
    void regularOrganizeAdminInviteStillCreatesPendingInviteOnly() {
        TenantMemberApply apply = inviteApply();
        UserInfo currentUser = currentUser("org-admin");

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "invitee")).thenReturn(false);
            security.when(() -> SecurityMetadata.isTenantAdmin(
                ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, "org-admin")).thenReturn(false);
            security.when(() -> SecurityMetadata.assertOrganizeAdmin("tenant-a", "org-admin"))
                .thenAnswer(invocation -> null);

            organizeManager.inviteUserJoinTenant(apply, currentUser);

            ArgumentCaptor<TenantMemberApply> applyCaptor =
                ArgumentCaptor.forClass(TenantMemberApply.class);
            verify(tenantMemberApplyDao).mergeObject(applyCaptor.capture());
            TenantMemberApply savedApply = applyCaptor.getValue();
            assertEquals("org-admin", savedApply.getInviterUserCode());
            assertEquals("T", savedApply.getApplyType());
            assertEquals("A", savedApply.getApplyState());
            assertNotNull(savedApply.getApplyTime());

            verify(userUnitDao, never()).saveNewObject(org.mockito.ArgumentMatchers.any());
            security.verify(() -> SecurityMetadata.assertOrganizeAdmin("tenant-a", "org-admin"));
        }
    }

    @Test
    void inviteRejectsUserWithoutSystemOrOrganizeAdminPower() {
        TenantMemberApply apply = inviteApply();
        UserInfo currentUser = currentUser("regular-user");

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "invitee")).thenReturn(false);
            security.when(() -> SecurityMetadata.isTenantAdmin(
                ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, "regular-user")).thenReturn(false);
            security.when(() -> SecurityMetadata.assertOrganizeAdmin("tenant-a", "regular-user"))
                .thenThrow(new ObjectException(ResponseData.ERROR_FORBIDDEN, "no permission"));

            assertThrows(
                ObjectException.class,
                () -> organizeManager.inviteUserJoinTenant(apply, currentUser));

            verify(tenantMemberApplyDao, never()).mergeObject(org.mockito.ArgumentMatchers.any());
            verify(userUnitDao, never()).saveNewObject(org.mockito.ArgumentMatchers.any());
            verify(tenantManager, never()).assertCanCreateResource("tenant-a", "U");
        }
    }

    @Test
    void inviteRejectsUserAlreadyInTenant() {
        TenantMemberApply apply = inviteApply();
        UserInfo currentUser = currentUser("sys-admin");

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantUser("tenant-a", "invitee")).thenReturn(true);

            assertThrows(
                ObjectException.class,
                () -> organizeManager.inviteUserJoinTenant(apply, currentUser));

            verify(tenantMemberApplyDao, never()).mergeObject(org.mockito.ArgumentMatchers.any());
            verify(userUnitDao, never()).saveNewObject(org.mockito.ArgumentMatchers.any());
            verify(tenantManager, never()).assertCanCreateResource("tenant-a", "U");
        }
    }

    private static TenantMemberApply inviteApply() {
        TenantMemberApply apply = new TenantMemberApply();
        apply.setTopUnit("tenant-a");
        apply.setUserCode("invitee");
        apply.setUnitCode("unit-a");
        apply.setUserStation("ST1");
        apply.setUserRank("RT1");
        apply.setPostRank("PR1");
        return apply;
    }

    private static UserInfo currentUser(String userCode) {
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode(userCode);
        return userInfo;
    }
}
