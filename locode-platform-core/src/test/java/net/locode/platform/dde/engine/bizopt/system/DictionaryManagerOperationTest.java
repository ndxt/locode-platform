package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Locale;

class DictionaryManagerOperationTest {
    @Test
    void defaultsToOneItemAndReturnsThePersistedValueWithContextScope() throws Exception {
        Fixture f = new Fixture();
        DataDictionary stored = new DataDictionary(); stored.setCatalogCode("catalog"); stored.setDataCode("one"); stored.setDataValue("Saved");
        Mockito.when(f.manager.createDataDictionary(Mockito.eq("app"), Mockito.eq("tenant"), Mockito.any())).thenReturn(stored);
        JSONObject data = JSONObject.of("applicationId", "another-app", "topUnit", "another-tenant",
                "catalogCode", "other", "dataCode", "other", "dataValue", "Requested");
        Assertions.assertEquals(ResponseData.RESULT_OK, f.run(JSONObject.of("optType", "create", "catalogCode", "catalog", "dataCode", "one", "data", data)).getCode());
        ArgumentCaptor<DataDictionary> created = ArgumentCaptor.forClass(DataDictionary.class);
        Mockito.verify(f.manager).createDataDictionary(Mockito.eq("app"), Mockito.eq("tenant"), created.capture());
        Assertions.assertEquals("catalog", created.getValue().getCatalogCode());
        Assertions.assertEquals("one", created.getValue().getDataCode());
        Assertions.assertEquals("Saved", ((JSONObject) f.model.getDataSet("write")).getString("dataValue"));
        Assertions.assertEquals("other", data.getString("catalogCode"));
    }

    @Test
    void allSixCombinationsDispatchToTheRightManagerWithoutNestedCatalogEntries() throws Exception {
        Fixture f = new Fixture();
        DataDictionary dictionary = new DataDictionary(); dictionary.setCatalogCode("catalog"); dictionary.setDataCode("one");
        DataCatalog catalog = new DataCatalog(); catalog.setCatalogCode("generated");
        Mockito.when(f.manager.createDataDictionary(Mockito.anyString(), Mockito.anyString(), Mockito.any())).thenReturn(dictionary);
        Mockito.when(f.manager.updateDataDictionary(Mockito.anyString(), Mockito.anyString(), Mockito.any(), Mockito.any())).thenReturn(dictionary);
        Mockito.when(f.manager.createDataCatalog(Mockito.any())).thenReturn(catalog);
        Mockito.when(f.manager.updateDataCatalog(Mockito.any(), Mockito.any())).thenReturn(catalog);
        Mockito.when(f.manager.deleteDataDictionary("app", "tenant", "catalog", "one")).thenReturn(1);
        Mockito.when(f.manager.deleteDataCatalog("tenant", "catalog")).thenReturn(1);
        for (String object : List.of("item", "catalog")) {
            for (String action : List.of("create", "update", "delete")) {
                JSONObject data = "delete".equals(action) ? null : JSONObject.of("dataValue", "Value", "parentCode", null,
                        "catalogName", "Name", "catalogDesc", null, "topUnit", "foreign", "dataDictionaries", "ignored");
                Assertions.assertEquals(ResponseData.RESULT_OK, f.run(JSONObject.of("optObject", object, "optType", action,
                        "catalogCode", "catalog", "dataCode", "one", "data", data)).getCode());
            }
        }
        Mockito.verify(f.manager).createDataDictionary(Mockito.eq("app"), Mockito.eq("tenant"), Mockito.any());
        Mockito.verify(f.manager).updateDataDictionary(Mockito.eq("app"), Mockito.eq("tenant"), Mockito.any(), Mockito.eq(new String[]{"parentCode", "dataValue"}));
        Mockito.verify(f.manager).deleteDataDictionary("app", "tenant", "catalog", "one");
        ArgumentCaptor<DataCatalog> created = ArgumentCaptor.forClass(DataCatalog.class);
        Mockito.verify(f.manager).createDataCatalog(created.capture());
        Assertions.assertNull(created.getValue().getDataDictionaries());
        Assertions.assertEquals("tenant", created.getValue().getTopUnit());
        Assertions.assertEquals("developer", created.getValue().getCreator());
        Mockito.verify(f.manager).updateDataCatalog(Mockito.any(), Mockito.eq(new String[]{"catalogName", "catalogDesc"}));
        Mockito.verify(f.manager).deleteDataCatalog("tenant", "catalog");
        Mockito.verify(f.manager, Mockito.never()).deleteDataDictionary(Mockito.anyString());
        Assertions.assertEquals(1, f.model.getDataSet("write"));
    }

    @Test
    void invalidParametersReturnErrorsBeforeCallingTheManagerInBothLanguages() throws Exception {
        Fixture f = new Fixture();
        for (Locale locale : List.of(Locale.CHINA, Locale.ENGLISH)) {
            Mockito.when(f.context.getLocale()).thenReturn(locale);
            for (JSONObject params : List.of(new JSONObject(),
                    JSONObject.of("optType", "merge"),
                    JSONObject.of("optType", "create", "optObject", "unknown"),
                    JSONObject.of("optType", "create", "dataCode", "one", "data", new JSONObject()),
                    JSONObject.of("optType", "update", "catalogCode", "catalog", "data", new JSONObject()),
                    JSONObject.of("optType", "create", "catalogCode", "catalog", "dataCode", "one"),
                    JSONObject.of("optType", "create", "catalogCode", "catalog", "dataCode", "one", "data", new JSONArray()))) {
                ResponseData result = f.run(params);
                Assertions.assertEquals(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, result.getCode());
            }
        }
        Mockito.when(f.context.fetchTopUnit()).thenReturn(null);
        Assertions.assertEquals(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                f.run(JSONObject.of("optType", "delete", "catalogCode", "catalog", "dataCode", "one")).getCode());
        Mockito.verifyNoInteractions(f.manager);
    }

    @Test
    void anItemWriteCannotSupplyItsOwnMissingApplicationContext() throws Exception {
        Fixture f = new Fixture();
        Mockito.when(f.api.getApplicationId()).thenReturn(null);
        JSONObject params = JSONObject.of("applicationId", "app", "optType", "delete",
                "catalogCode", "catalog", "dataCode", "one");
        Assertions.assertEquals(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, f.run(params).getCode());
        Mockito.when(f.context.getOptApiInfo()).thenReturn(null);
        ResponseData missingContext = f.run(params);
        Assertions.assertEquals(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, missingContext.getCode());
        Assertions.assertTrue(missingContext.getMessage().contains("applicationId"));
        Mockito.verifyNoInteractions(f.manager);
    }

    private static class Fixture {
        final DictionaryManager manager = Mockito.mock(DictionaryManager.class);
        final DictionaryManagerOperation operation = new DictionaryManagerOperation();
        final DataOptContext context = Mockito.mock(DataOptContext.class);
        final IOptApiInfo api = Mockito.mock(IOptApiInfo.class);
        final BizModel model = new BizModel();

        Fixture() {
            ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
            messages.setBasenames("i18n/messages", "i18n/dde"); messages.setDefaultEncoding("UTF-8");
            ReflectionTestUtils.setField(operation, "dictionaryManager", manager);
            ReflectionTestUtils.setField(operation, "messageSource", messages);
            Mockito.when(context.fetchTopUnit()).thenReturn("tenant");
            Mockito.when(context.getOptApiInfo()).thenReturn(api);
            Mockito.when(api.getApplicationId()).thenReturn("app");
            Mockito.when(context.getCurrentUserCode()).thenReturn("developer");
            Mockito.when(context.getLocale()).thenReturn(Locale.CHINA);
        }

        ResponseData run(JSONObject params) throws Exception {
            return operation.runOpt(model, new OptNode(JSONObject.of("id", "write", "type", "dictManager", "callParams", params)), context);
        }
    }
}
