package net.locode.platform.dde.engine.bizopt;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.BizOptFlow;
import net.locode.platform.dde.engine.bizopt.file.AFileOperationRegister;
import net.locode.platform.dde.engine.bizopt.file.ChartImageOperation;
import net.locode.platform.dde.engine.bizopt.file.WriteCsvOperation;
import net.locode.platform.dde.engine.bizopt.file.WriteObjectFileOperation;
import net.locode.platform.dde.engine.bizopt.logic.ALogicOperationRegister;
import net.locode.platform.dde.engine.bizopt.logic.AssignmentOperation;
import net.locode.platform.dde.engine.bizopt.logic.DecipherOperation;
import net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation;
import net.locode.platform.dde.engine.bizopt.logic.EncryptOperation;
import net.locode.platform.dde.engine.bizopt.logic.ObjectCompareOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.support.ResourceBundleMessageSource;

import java.lang.reflect.Field;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

class OperationRegistrationTest {
    private static final Map<String, Class<? extends BizOperation>> OPERATIONS = Map.of(
        "assignment", AssignmentOperation.class,
        "compare", ObjectCompareOperation.class,
        "defineData", DefineDataOperation.class,
        "encrypt", EncryptOperation.class,
        "decipher", DecipherOperation.class,
        "chartImage", ChartImageOperation.class,
        "csvWrite", WriteCsvOperation.class,
        "objWrite", WriteObjectFileOperation.class
    );

    private final Map<String, BizOperation> registered = new HashMap<>();

    @Test
    void registersTheExistingSpringBeansForOperationsWithInjectedDependencies() {
        try (AnnotationConfigApplicationContext context = context()) {
            OPERATIONS.forEach((key, type) ->
                Assertions.assertSame(context.getBean(type), registered.get(key), key));
        }
    }

    @Test
    void registeredOperationsReturnTheirOriginalMissingDataErrorsInBothLanguages() throws Exception {
        try (AnnotationConfigApplicationContext context = context()) {
            MessageSource messages = context.getBean(MessageSource.class);
            for (String key : OPERATIONS.keySet()) {
                String chinese = missingDataError(key, Locale.CHINA, messages);
                String english = missingDataError(key, Locale.ENGLISH, messages);
                Assertions.assertNotEquals(chinese, english, key);
            }
        }
    }

    private String missingDataError(String key, Locale locale, MessageSource messages) throws Exception {
        JSONObject params = new JSONObject();
        BizModel model = new BizModel();
        if ("assignment".equals(key)) {
            model.putDataSet("payload", JSONObject.of("id", "existing"));
            params.put("targetData", JSONObject.of("__type__", "leftValue", "value", "payload.id"));
            params.put("data", JSONObject.of("__type__", "template", "value", "={'id': 1}"));
        }
        OptNode node = new OptNode(JSONObject.of("id", "missing_data", "type", key, "callParams", params));
        ResponseData response = registered.get(key).runOpt(model, node, new DataOptContext(locale));
        Assertions.assertNotEquals(ResponseData.RESULT_OK, response.getCode(), key);
        String messageKey = switch (key) {
            case "assignment", "chartImage", "csvWrite", "objWrite" -> "dde.604.data_source_not_found2";
            case "compare" -> "dde.705.bad_data_for_compare";
            case "defineData" -> "error.701.field_is_blank";
            default -> "dde.604.data_source_not_found";
        };
        Object[] arguments = switch (key) {
            case "assignment" -> new String[]{"payload，.id"};
            case "defineData" -> new String[]{"SetsName"};
            case "chartImage", "csvWrite", "objWrite" -> new String[]{"data"};
            default -> null;
        };
        Assertions.assertEquals(messages.getMessage(messageKey, arguments, locale), response.getMessage(), key);
        return response.getMessage();
    }

    private AnnotationConfigApplicationContext context() {
        AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext();
        ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
        messages.setBasenames("i18n/dde", "i18n/messages");
        messages.setDefaultEncoding("UTF-8");
        messages.setFallbackToSystemLocale(false);
        context.getBeanFactory().registerSingleton("messageSource", messages);
        BizOptFlow engine = Mockito.mock(BizOptFlow.class);
        Mockito.doAnswer(invocation -> {
            registered.put(invocation.getArgument(0), invocation.getArgument(1));
            return null;
        }).when(engine).registerOperation(Mockito.anyString(), Mockito.any(BizOperation.class));
        context.getBeanFactory().registerSingleton("bizOptFlow", engine);
        OPERATIONS.values().forEach(context::register);
        context.register(ALogicOperationRegister.class, AFileOperationRegister.class);
        for (Class<?> registrar : new Class<?>[]{ALogicOperationRegister.class, AFileOperationRegister.class}) {
            for (Field field : registrar.getDeclaredFields()) {
                if (BizOperation.class.isAssignableFrom(field.getType()) && !context.containsBean(field.getName())) {
                    context.getBeanFactory().registerSingleton(field.getName(), Mockito.mock(field.getType()));
                }
            }
        }
        context.refresh();
        return context;
    }
}
