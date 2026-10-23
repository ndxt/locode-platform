package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.I18nSupport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContext;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Locale;

class OntologyWarningGuidanceTest {
    private MessageSource previousMessageSource;
    private LocaleContext previousLocaleContext;

    @BeforeEach
    void loadActualLocalizedMessages() {
        previousMessageSource = (MessageSource) ReflectionTestUtils.getField(I18nSupport.class, "messageSource");
        previousLocaleContext = LocaleContextHolder.getLocaleContext();
        ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/messages");
        messages.setDefaultEncoding("UTF-8");
        messages.setFallbackToSystemLocale(false);
        new I18nSupport().setMessageSource(messages);
    }

    @AfterEach
    void restoreLocalizedMessageContext() {
        new I18nSupport().setMessageSource(previousMessageSource);
        LocaleContextHolder.setLocaleContext(previousLocaleContext);
    }

    private JSONObject model() {
        return JSONObject.parseObject("""
                {"$schema":"locode.business-ontology/v1","ontologyId":"guidance","displayName":"Guidance",
                 "scope":{"topUnit":"tenant","applicationId":"app","moduleId":"module"},
                 "version":{"number":1,"state":"draft","baseVersion":0},
                 "objects":[{"id":"record","displayName":"Record"},{"id":"request","displayName":"Request"}],
                 "policies":[{"id":"canWrite","object":"request"}],
                 "actions":[{"id":"record.create","displayName":"Create record","kind":"command","target":"record",
                             "security":{"policy":"canWrite"}}]}
                """);
    }

    @ParameterizedTest
    @ValueSource(strings = {"zh-CN", "en"})
    void crossObjectWarningNamesBothObjectsAndExplainsThatLegitimateAssociationsCanRemain(String language) {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        JSONObject model = model();
        model.getJSONArray("policies").getJSONObject(0).put("displayName", "Can write");
        String before = model.toJSONString();
        List<OntologyDiagnostic> diagnostics = new CrossArtifactValidator().validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        OntologyDiagnostic diagnostic = diagnostics.get(0);
        Assertions.assertEquals("ONT-SEM-109", diagnostic.getCode());
        Assertions.assertEquals("warning", diagnostic.getSeverity());
        Assertions.assertEquals("actions.record.create.security.policy", diagnostic.getPath());
        Assertions.assertTrue(diagnostic.getMessage().contains("Record (record)"));
        Assertions.assertTrue(diagnostic.getMessage().contains("Can write (canWrite)"));
        Assertions.assertTrue(diagnostic.getMessage().contains("Request (request)"));
        if ("en".equals(language)) {
            Assertions.assertTrue(diagnostic.getMessage().contains("Keep this cross-object association"));
            Assertions.assertTrue(diagnostic.getMessage().contains("which object is used for permission checks"));
            Assertions.assertTrue(diagnostic.getMessage().contains("grants no access or execution permission"));
        } else {
            Assertions.assertTrue(diagnostic.getMessage().contains("可保留该跨对象关联"));
            Assertions.assertTrue(diagnostic.getMessage().contains("权限依据哪个对象检查"));
            Assertions.assertTrue(diagnostic.getMessage().contains("模型声明不授予访问或执行权限"));
        }
        Assertions.assertEquals(before, model.toJSONString());
    }

    @ParameterizedTest
    @ValueSource(strings = {"zh-CN", "en"})
    void absentDisplayNamesUseStableIdsWithoutNullOrEmptyNameLabels(String language) {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        JSONObject model = model();
        model.getJSONArray("objects").getJSONObject(0).remove("displayName");
        model.getJSONArray("objects").getJSONObject(1).put("displayName", " \t ");
        model.getJSONArray("policies").getJSONObject(0).remove("displayName");
        String message = new CrossArtifactValidator().validate(model).get(0).getMessage();
        Assertions.assertTrue(message.contains("record"));
        Assertions.assertTrue(message.contains("request"));
        Assertions.assertTrue(message.contains("canWrite"));
        Assertions.assertFalse(message.contains("null"));
        Assertions.assertFalse(message.contains("("));
    }

    @Test
    void sameDisplayNamesStillDistinguishStableObjectIdsAndMatchingObjectsStayQuiet() {
        LocaleContextHolder.setLocale(Locale.ENGLISH);
        JSONObject model = model();
        model.getJSONArray("objects").getJSONObject(0).put("displayName", "Item");
        model.getJSONArray("objects").getJSONObject(1).put("displayName", "Item");
        String message = new CrossArtifactValidator().validate(model).get(0).getMessage();
        Assertions.assertTrue(message.contains("Item (record)"));
        Assertions.assertTrue(message.contains("Item (request)"));
        model.getJSONArray("policies").getJSONObject(0).put("object", "record");
        Assertions.assertTrue(new CrossArtifactValidator().validate(model).isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"zh-CN", "en"})
    void pendingAssociationWarningDoesNotClaimTheActionIsUnimplementedAndPreservesEvidence(String language) {
        LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
        JSONObject model = model();
        model.getJSONArray("actions").getJSONObject(0).put("implementation", JSONObject.of(
                "kind", "gateway-node", "gatewayFileId", "existing-file", "nodeId", "existing-node"));
        String before = model.toJSONString();
        List<OntologyDiagnostic> diagnostics = new DefinitionSchemaValidator().validate(model);
        Assertions.assertEquals(1, diagnostics.size());
        OntologyDiagnostic diagnostic = diagnostics.get(0);
        Assertions.assertEquals("ONT-IMPL-407", diagnostic.getCode());
        Assertions.assertEquals("warning", diagnostic.getSeverity());
        Assertions.assertEquals("$.actions[0].implementation", diagnostic.getPath());
        Assertions.assertEquals(3, diagnostic.getSource().getJSONArray("details").size());
        if ("en".equals(language)) {
            Assertions.assertTrue(diagnostic.getMessage().startsWith("Implementation association needs verification"));
            Assertions.assertTrue(diagnostic.getMessage().contains("does not mean the action is unimplemented"));
            Assertions.assertTrue(diagnostic.getMessage().contains("Original metadata is preserved"));
        } else {
            Assertions.assertTrue(diagnostic.getMessage().startsWith("实现关联待核实"));
            Assertions.assertTrue(diagnostic.getMessage().contains("不代表动作尚未实现"));
            Assertions.assertTrue(diagnostic.getMessage().contains("原始内容已保留"));
        }
        Assertions.assertEquals(before, model.toJSONString());
    }

    @Test
    void requirementsWithoutImplementationAssociationsDoNotTriggerPendingImplementationWarnings() {
        JSONObject model = model();
        model.put("functions", JSONArray.of(JSONObject.of("id", "summary", "displayName", "Summary")));
        String before = model.toJSONString();
        Assertions.assertTrue(new DefinitionSchemaValidator().validate(model).isEmpty());
        Assertions.assertTrue(new ImplementationValidator().validate(model).isEmpty());
        Assertions.assertEquals(before, model.toJSONString());
    }
}
