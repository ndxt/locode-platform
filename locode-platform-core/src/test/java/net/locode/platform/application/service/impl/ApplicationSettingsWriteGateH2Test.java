package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.file.service.FileLibraryManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

class ApplicationSettingsWriteGateH2Test {
    @Test
    void settingsChangeCountsOnceAndNoChangeDoesNotCountWhileVersionScopeJoinsBothCounters() {
        var environment = new ProjectWriteGateManagerH2Test.Environment();
        ApplicationManager manager = manager(environment);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ApplicationInfo patch = patch(3L, "Changed");
            manager.updateApplicationInfo(patch, "7", environment.user); environment.assertCounters(4, 7);
            Assertions.assertEquals(4L, patch.getProjectRevision());
            Assertions.assertEquals("Changed", environment.applications.getObjectById("app").getAppName());
            manager.updateApplicationInfo(patch(4L, "Changed"), "7", environment.user); environment.assertCounters(4, 7);
            environment.transaction.executeWithoutResult(status -> environment.gate.execute("app", "7", environment.user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
                manager.updateApplicationInfo(patch(4L, "Version change"), "7", environment.user);
                environment.jdbc.update("insert into TEST_DESIGN values ('second','body')"); environment.gate.markChanged("app"); return null;
            }));
            environment.assertCounters(5, 8); Assertions.assertEquals("Version change", environment.applications.getObjectById("app").getAppName());
        }
    }

    @Test
    void staleGenerationRevisionAndOuterFailureLeaveSettingsAndCountersUnchanged() {
        var environment = new ProjectWriteGateManagerH2Test.Environment();
        ApplicationManager manager = manager(environment);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String generation : new String[]{null, "6", "07"})
                Assertions.assertThrows(ObjectException.class, () -> manager.updateApplicationInfo(patch(3L, "rejected"), generation, environment.user));
            Assertions.assertThrows(ObjectException.class, () -> manager.updateApplicationInfo(patch(2L, "rejected"), "7", environment.user));
            Assertions.assertThrows(IllegalStateException.class, () -> environment.transaction.execute(status -> {
                manager.updateApplicationFrontendConfig("app", JSONObject.of("useCss", true), 3L, "7", environment.user);
                throw new IllegalStateException("Synthetic failure after the configuration update");
            }));
        }
        environment.assertCounters(3, 7); Assertions.assertNull(environment.applications.getObjectById("app").getAppName());
        Assertions.assertNull(environment.applications.getObjectById("app").getAppSetUp());
    }

    @Test
    void localeDropdownValuesSaveAsStringsAndInvalidTypesDoNotChangeStoredSettings() {
        var environment = new ProjectWriteGateManagerH2Test.Environment();
        ApplicationManager manager = manager(environment);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            long revision = 3L;
            for (String locale : new String[]{"zh_CN", "zh_TW", "en_US"}) {
                manager.updateApplicationFrontendConfig("app", JSONObject.of("i18n", locale), revision, "7", environment.user);
                revision++;
                Assertions.assertEquals(locale, environment.applications.getObjectById("app").getAppSetUp().get("i18n"));
                environment.assertCounters(revision, 7);
            }
            for (Object invalid : new Object[]{true, false, 1, "de_DE", "zh-CN", ""}) {
                Assertions.assertThrows(ObjectException.class, () -> manager.updateApplicationFrontendConfig("app", JSONObject.of("i18n", invalid), 6L, "7", environment.user));
                Assertions.assertEquals("en_US", environment.applications.getObjectById("app").getAppSetUp().get("i18n"));
                environment.assertCounters(6, 7);
            }
        }
    }

    private static ApplicationInfo patch(long revision, String name) {
        ApplicationInfo patch = new ApplicationInfo(); patch.setApplicationId("app"); patch.setProjectRevision(revision); patch.setAppName(name); return patch;
    }
    private static ApplicationManager manager(ProjectWriteGateManagerH2Test.Environment environment) {
        ApplicationManagerImpl implementation = new ApplicationManagerImpl();
        ReflectionTestUtils.setField(implementation, "fileLibraryManager", Mockito.mock(FileLibraryManager.class));
        ReflectionTestUtils.setField(implementation, "applicationInfoDao", environment.applications);
        ReflectionTestUtils.setField(implementation, "runtimePageValidator", new ApplicationRuntimePageValidator());
        ReflectionTestUtils.setField(implementation, "projectWriteGateManager", environment.gate);
        ProxyFactory factory = new ProxyFactory(implementation); factory.setInterfaces(ApplicationManager.class);
        factory.addAdvice(new TransactionInterceptor(environment.transactions, new AnnotationTransactionAttributeSource())); return (ApplicationManager) factory.getProxy();
    }
}
