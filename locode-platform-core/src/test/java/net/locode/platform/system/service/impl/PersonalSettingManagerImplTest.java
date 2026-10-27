package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.UserAppSetUpDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class PersonalSettingManagerImplTest {
    private final ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
    private final UserAppSetUpDao settings = Mockito.mock(UserAppSetUpDao.class);

    private PersonalSettingManagerImpl manager() {
        PersonalSettingManagerImpl manager = new PersonalSettingManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "userAppSetUpDao", settings);
        return manager;
    }

    @Test
    void savesPlatformTenantPreferenceWithoutBusinessApplication() {
        JSONObject preference = JSONObject.of("topUnit", "tenant-2");
        manager().saveUserAppSetUp("user-1", ConstValueRepo.LOCODE_APPLICATION_ID, preference);
        Mockito.verifyNoInteractions(applications);
        Mockito.verify(settings).saveUserAppSetUp("user-1", "locode", preference);
    }

    @Test
    void stillRejectsMissingBusinessApplication() {
        Assertions.assertThrows(ObjectException.class,
                () -> manager().saveUserAppSetUp("user-1", "missing-app", new JSONObject()));
        Mockito.verifyNoInteractions(settings);
    }

    @Test
    void savesExistingBusinessApplicationPreferenceForCurrentUser() {
        Mockito.when(applications.getObjectById("business-app")).thenReturn(new ApplicationInfo());
        JSONObject preference = JSONObject.of("theme", "dark");
        manager().saveUserAppSetUp("user-2", "business-app", preference);
        Mockito.verify(settings).saveUserAppSetUp("user-2", "business-app", preference);
    }
}
