package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Field;
import java.util.List;
import java.util.Locale;
import java.util.Map;

class SystemOperationRegistrationTest {
    private static final Map<String, String> SYSTEM_OPERATIONS = Map.ofEntries(
            Map.entry("unitFilter", "unitFilterOperation"),
            Map.entry("userFilter", "userFilterOperation"),
            Map.entry("userManager", "userManagerOperation"),
            Map.entry("unitManager", "unitManagerOperation"),
            Map.entry("userRoleM", "userRoleManagerOperation"),
            Map.entry("userUnitM", "userUnitManagerOperation"),
            Map.entry("userRoleQ", "userRoleQueryOperation"),
            Map.entry("userUnitQ", "userUnitQueryOperation"),
            Map.entry("dictionary", "dictionaryOperation"),
            Map.entry("dictManager", "dictionaryManagerOperation"),
            Map.entry("notice", "notificationOperation"),
            Map.entry("logWrite", "logWriteOperation"),
            Map.entry("logQuery", "logQueryOperation"),
            Map.entry("serialNumber", "serialNumberOperation"),
            Map.entry("sessionData", "sessionDataOperation"),
            Map.entry("workCalendar", "workCalendarOperation"));

    @Test
    void registersTheExistingSystemBeansWithoutTheRetiredMigrationOperation() {
        try (AnnotationConfigApplicationContext context = context()) {
            BizOptFlowImpl engine = context.getBean(BizOptFlowImpl.class);
            Map<?, ?> operations = (Map<?, ?>) ReflectionTestUtils.getField(engine, "allOperations");
            Assertions.assertNotNull(operations);
            SYSTEM_OPERATIONS.forEach((key, bean) ->
                    Assertions.assertSame(context.getBean(bean), operations.get(key), key));
            Assertions.assertEquals(SYSTEM_OPERATIONS.size() + 1, operations.size());
            Assertions.assertTrue(operations.containsKey("start"));
            Assertions.assertFalse(operations.containsKey("basicDataMigration"));
        }
    }

    @Test
    void existingMigrationNodesUseTheEnginesMissingComponentErrorInBothLanguages() {
        try (AnnotationConfigApplicationContext context = context()) {
            BizOptFlowImpl engine = context.getBean(BizOptFlowImpl.class);
            MessageSource messages = context.getBean(MessageSource.class);
            OptApiInfo api = new OptApiInfo();
            api.setOptApiId("retired-system-operation-test");
            api.setOptName("Retired system operation");
            api.setTopUnit("test-tenant");
            api.setExitWhenError(true);
            api.setLogLevel(1);
            api.setDataOptDescJson(JSONObject.of("nodes", JSONArray.of(
                    JSONObject.of("id", "start", "type", "start", "callParams", new JSONObject()),
                    JSONObject.of("id", "retired", "type", "basicDataMigration", "callParams", new JSONObject())),
                    "edges", JSONArray.of(JSONObject.of("id", "next", "sourceNodeId", "start",
                            "targetNodeId", "retired", "stepOrder", "1", "edgeType", "T"))));

            for (Locale locale : List.of(Locale.CHINA, Locale.ENGLISH)) {
                ObjectException failure = Assertions.assertThrows(ObjectException.class,
                        () -> engine.run(api, new DataOptContext(locale)));
                Assertions.assertEquals(ObjectException.FUNCTION_NOT_SUPPORT, failure.getExceptionCode());
                Assertions.assertEquals(messages.getMessage("dde.613.component_not_found",
                        new Object[]{"basicDataMigration"}, locale), failure.getMessage());
            }
            SYSTEM_OPERATIONS.values().forEach(bean -> Mockito.verifyNoInteractions(context.getBean(bean)));
        }
    }

    private AnnotationConfigApplicationContext context() {
        AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext();
        ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        messages.setFallbackToSystemLocale(false);
        BizOptFlowImpl engine = new BizOptFlowImpl();
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        context.getBeanFactory().registerSingleton("messageSource", messages);
        context.getBeanFactory().registerSingleton("bizOptFlow", engine);
        context.register(ASystemOperationRegister.class);
        for (Field field : ASystemOperationRegister.class.getDeclaredFields()) {
            if (BizOperation.class.isAssignableFrom(field.getType())) {
                context.getBeanFactory().registerSingleton(field.getName(), Mockito.mock(field.getType()));
            }
        }
        context.refresh();
        return context;
    }
}
