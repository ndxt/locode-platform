package net.locode.platform.template.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class TemplateImportTargetsTest {
    @Test
    void selectedTenantAndExistingProjectAuthorityControlTargetList() {
        ApplicationTemplateManagerImpl manager = new ApplicationTemplateManagerImpl();
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        ReflectionTestUtils.setField(manager, "applications", applications);
        UserInfo user = new UserInfo();
        user.setUserCode("developer");
        Mockito.when(applications.listObjectsByProperties(Map.of("topUnit", "selected", "appStatus", "T")))
                .thenReturn(List.of(app("allowed", "selected"), app("admin-only", "selected"), app("foreign", "elsewhere")));

        Assertions.assertThrows(ObjectException.class, () -> manager.importTargets("selected", null));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isApplicationDeveloper("selected", "allowed", "developer")).thenReturn(true);
            Assertions.assertEquals(List.of(JSONObject.of("applicationId", "allowed", "applicationName", "allowed")),
                    manager.importTargets("selected", user));
            security.verify(() -> SecurityMetadata.assertTenantUser("selected", "developer"));

            security.when(() -> SecurityMetadata.isTenantAdmin("selected", "developer")).thenReturn(true);
            Assertions.assertEquals(List.of(JSONObject.of("applicationId", "admin-only", "applicationName", "admin-only"),
                    JSONObject.of("applicationId", "allowed", "applicationName", "allowed")),
                    manager.importTargets("selected", user));
        }
    }

    private static ApplicationInfo app(String id, String tenant) {
        ApplicationInfo info = new ApplicationInfo();
        info.setApplicationId(id);
        info.setAppName(id);
        info.setTopUnit(tenant);
        info.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV");
        info.setProjectRevision(1L);
        return info;
    }
}
